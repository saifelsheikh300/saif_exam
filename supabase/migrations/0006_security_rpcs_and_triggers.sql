-- ============================================================================
-- Saif Exam — Migration 0006: Security RPCs, Triggers & Authoritative Grading
-- ============================================================================

-- 1. Auto-compute lecture exam readiness from user_preferences
CREATE OR REPLACE FUNCTION public.compute_lecture_readiness()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_req_exp BOOLEAN := true;
  v_req_asg BOOLEAN := true;
  v_req_rev BOOLEAN := false;
BEGIN
  SELECT require_explanation, require_assignment, require_revision
    INTO v_req_exp, v_req_asg, v_req_rev
  FROM public.user_preferences
  WHERE owner_id = NEW.owner_id;

  v_req_exp := COALESCE(v_req_exp, true);
  v_req_asg := COALESCE(v_req_asg, true);
  v_req_rev := COALESCE(v_req_rev, false);

  NEW.is_exam_ready := (
    (NOT v_req_exp OR NEW.explanation_done)
    AND (NOT v_req_asg OR NEW.assignment_done)
    AND (NOT v_req_rev OR NEW.revision_done)
  );

  IF NEW.is_exam_ready AND NEW.study_status IN ('not_started', 'in_progress', 'explained', 'assignment_completed', 'reviewed') THEN
    NEW.study_status := 'ready_for_exam';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_lectures_readiness ON public.lectures;
CREATE TRIGGER trg_lectures_readiness
  BEFORE INSERT OR UPDATE OF explanation_done, assignment_done, revision_done
  ON public.lectures
  FOR EACH ROW EXECUTE FUNCTION public.compute_lecture_readiness();

-- 2. Log lecture status transitions into study_progress (history preservation)
CREATE OR REPLACE FUNCTION public.log_lecture_progress()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' OR (OLD.study_status IS DISTINCT FROM NEW.study_status) THEN
    INSERT INTO public.study_progress (owner_id, lecture_id, previous_status, new_status, change_reason)
    VALUES (
      NEW.owner_id,
      NEW.id,
      CASE WHEN TG_OP = 'UPDATE' THEN OLD.study_status ELSE NULL END,
      NEW.study_status,
      CASE WHEN TG_OP = 'INSERT' THEN 'lecture_created' ELSE 'status_updated' END
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_lectures_progress_log ON public.lectures;
CREATE TRIGGER trg_lectures_progress_log
  AFTER INSERT OR UPDATE OF study_status
  ON public.lectures
  FOR EACH ROW EXECUTE FUNCTION public.log_lecture_progress();

-- 3. Recalculate exam totals when exam_questions change
CREATE OR REPLACE FUNCTION public.recalc_exam_totals(p_exam_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.exams e
  SET
    total_marks = COALESCE((SELECT SUM(eq.marks) FROM public.exam_questions eq WHERE eq.exam_id = p_exam_id), 0),
    question_count = COALESCE((SELECT COUNT(*) FROM public.exam_questions eq WHERE eq.exam_id = p_exam_id), 0),
    updated_at = now()
  WHERE e.id = p_exam_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_recalc_exam_totals_fn()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.recalc_exam_totals(COALESCE(NEW.exam_id, OLD.exam_id));
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_exam_questions_totals ON public.exam_questions;
CREATE TRIGGER trg_exam_questions_totals
  AFTER INSERT OR UPDATE OR DELETE ON public.exam_questions
  FOR EACH ROW EXECUTE FUNCTION public.trg_recalc_exam_totals_fn();

-- 4. Start or resume an exam attempt with SERVER-AUTHORITATIVE timer
CREATE OR REPLACE FUNCTION public.start_exam_attempt(p_exam_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_exam public.exams%ROWTYPE;
  v_attempt public.exam_attempts%ROWTYPE;
  v_next_num INT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;

  SELECT * INTO v_exam FROM public.exams WHERE id = p_exam_id AND owner_id = v_uid;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'EXAM_NOT_FOUND';
  END IF;

  -- Check existing active attempt (resume instead of duplicating!)
  SELECT * INTO v_attempt
  FROM public.exam_attempts
  WHERE exam_id = p_exam_id AND owner_id = v_uid AND status = 'in_progress'
  ORDER BY attempt_number DESC
  LIMIT 1;

  IF FOUND THEN
    -- If expired, mark expired & fall through to return it cleanly
    IF now() > v_attempt.expires_at THEN
      PERFORM public.submit_exam_attempt(v_attempt.id);
      SELECT * INTO v_attempt FROM public.exam_attempts WHERE id = v_attempt.id;
    END IF;
    RETURN to_jsonb(v_attempt);
  END IF;

  IF v_exam.question_count = 0 THEN
    RAISE EXCEPTION 'EXAM_HAS_NO_QUESTIONS';
  END IF;

  SELECT COALESCE(MAX(attempt_number), 0) + 1 INTO v_next_num
  FROM public.exam_attempts
  WHERE exam_id = p_exam_id AND owner_id = v_uid;

  INSERT INTO public.exam_attempts (
    owner_id, exam_id, attempt_number, status, started_at, expires_at, max_score
  ) VALUES (
    v_uid, p_exam_id, v_next_num, 'in_progress', now(),
    now() + make_interval(mins => v_exam.duration_minutes),
    v_exam.total_marks
  )
  RETURNING * INTO v_attempt;

  UPDATE public.exams SET status = 'in_progress' WHERE id = p_exam_id AND owner_id = v_uid AND status IN ('ready', 'scheduled', 'draft');

  RETURN to_jsonb(v_attempt);
END;
$$;

-- 5. Return student-safe exam questions (NEVER leaks question_answer_keys!)
CREATE OR REPLACE FUNCTION public.get_exam_attempt_questions(p_attempt_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_attempt public.exam_attempts%ROWTYPE;
  v_exam public.exams%ROWTYPE;
  v_items JSONB;
  v_answers JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;

  SELECT * INTO v_attempt FROM public.exam_attempts WHERE id = p_attempt_id AND owner_id = v_uid;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ATTEMPT_NOT_FOUND';
  END IF;

  SELECT * INTO v_exam FROM public.exams WHERE id = v_attempt.exam_id AND owner_id = v_uid;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'question_id', q.id,
      'question_order', eq.question_order,
      'marks', eq.marks,
      'question_type', q.question_type,
      'question_text', q.question_text,
      'question_media', q.question_media,
      'difficulty', q.difficulty,
      'language', q.language,
      'topic', q.topic,
      'expected_seconds', q.expected_seconds,
      'lecture_id', q.lecture_id,
      'options', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'id', qo.id,
            'option_key', qo.option_key,
            'option_text', qo.option_text,
            'option_media', qo.option_media,
            'display_order', qo.display_order
          ) ORDER BY qo.display_order
        )
        FROM public.question_options qo
        WHERE qo.question_id = q.id
      ), '[]'::jsonb)
    ) ORDER BY eq.question_order
  ), '[]'::jsonb)
  INTO v_items
  FROM public.exam_questions eq
  JOIN public.questions q ON q.id = eq.question_id
  WHERE eq.exam_id = v_attempt.exam_id;

  SELECT COALESCE(jsonb_object_agg(
    sa.question_id::text,
    jsonb_build_object(
      'answer_value', sa.answer_value,
      'is_marked_for_review', sa.is_marked_for_review,
      'updated_at', sa.updated_at
    )
  ), '{}'::jsonb)
  INTO v_answers
  FROM public.student_answers sa
  WHERE sa.attempt_id = p_attempt_id AND sa.owner_id = v_uid;

  RETURN jsonb_build_object(
    'attempt', to_jsonb(v_attempt),
    'server_time', now(),
    'exam', jsonb_build_object(
      'id', v_exam.id,
      'title', v_exam.title,
      'category', v_exam.category,
      'subject_id', v_exam.subject_id,
      'duration_minutes', v_exam.duration_minutes,
      'total_marks', v_exam.total_marks,
      'question_count', v_exam.question_count
    ),
    'questions', v_items,
    'saved_answers', v_answers
  );
END;
$$;

-- 6. Deterministic helper for normalizing answers
CREATE OR REPLACE FUNCTION public.normalize_answer_text(p_text TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT lower(regexp_replace(trim(COALESCE(p_text, '')), '\s+', ' ', 'g'));
$$;

-- 7. Submit & deterministically grade objective/numeric questions; flag essays for AI/manual grading
CREATE OR REPLACE FUNCTION public.submit_exam_attempt(p_attempt_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_attempt public.exam_attempts%ROWTYPE;
  v_exam public.exams%ROWTYPE;
  v_rec RECORD;
  v_ans_text TEXT;
  v_key_text TEXT;
  v_awarded NUMERIC(6,2);
  v_is_correct BOOLEAN;
  v_is_partial BOOLEAN;
  v_is_unanswered BOOLEAN;
  v_method TEXT;
  v_needs_review BOOLEAN;
  v_feedback TEXT;
  v_has_pending_ai BOOLEAN := false;
  v_total_score NUMERIC(8,2) := 0;
  v_max_score NUMERIC(8,2) := 0;
  v_correct_cnt INT := 0;
  v_incorrect_cnt INT := 0;
  v_partial_cnt INT := 0;
  v_unanswered_cnt INT := 0;
  v_num_ans NUMERIC;
  v_num_key NUMERIC;
  v_matched BOOLEAN;
  v_acc JSONB;
  v_spent INT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;

  SELECT * INTO v_attempt FROM public.exam_attempts WHERE id = p_attempt_id AND owner_id = v_uid FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ATTEMPT_NOT_FOUND';
  END IF;

  -- Prevent duplicate submissions!
  IF v_attempt.status IN ('submitted', 'grading', 'graded', 'expired') THEN
    RETURN to_jsonb(v_attempt);
  END IF;

  SELECT * INTO v_exam FROM public.exams WHERE id = v_attempt.exam_id;
  v_spent := GREATEST(0, EXTRACT(EPOCH FROM (LEAST(now(), v_attempt.expires_at) - v_attempt.started_at))::INT);

  -- Mark submitted first
  UPDATE public.exam_attempts
  SET status = 'grading', submitted_at = now(), time_spent_seconds = v_spent
  WHERE id = p_attempt_id;

  FOR v_rec IN
    SELECT
      eq.question_id,
      eq.marks,
      q.question_type,
      q.subject_id,
      q.lecture_id,
      q.topic,
      q.question_text,
      sa.id AS answer_id,
      sa.answer_value,
      k.correct_answer,
      k.accepted_answers,
      k.numeric_tolerance,
      k.explanation
    FROM public.exam_questions eq
    JOIN public.questions q ON q.id = eq.question_id
    LEFT JOIN public.student_answers sa ON sa.attempt_id = p_attempt_id AND sa.question_id = eq.question_id
    LEFT JOIN public.question_answer_keys k ON k.question_id = eq.question_id
    WHERE eq.exam_id = v_attempt.exam_id
    ORDER BY eq.question_order
  LOOP
    v_max_score := v_max_score + v_rec.marks;
    v_awarded := 0;
    v_is_correct := false;
    v_is_partial := false;
    v_needs_review := false;
    v_method := 'deterministic';
    v_feedback := NULL;

    -- Determine unanswered
    IF v_rec.answer_value IS NULL OR v_rec.answer_value = 'null'::jsonb OR
       (jsonb_typeof(v_rec.answer_value) = 'string' AND trim(v_rec.answer_value #>> '{}') = '') OR
       (jsonb_typeof(v_rec.answer_value) = 'array' AND jsonb_array_length(v_rec.answer_value) = 0) THEN
      v_is_unanswered := true;
      v_unanswered_cnt := v_unanswered_cnt + 1;
      v_feedback := 'لم تتم الإجابة على هذا السؤال.';
    ELSE
      v_is_unanswered := false;
      v_ans_text := COALESCE(v_rec.answer_value ->> 'value', v_rec.answer_value #>> '{}', '');
      v_key_text := COALESCE(v_rec.correct_answer ->> 'value', v_rec.correct_answer #>> '{}', '');

      IF v_rec.question_type IN ('mcq', 'true_false') THEN
        IF public.normalize_answer_text(v_ans_text) = public.normalize_answer_text(v_key_text) THEN
          v_is_correct := true;
          v_awarded := v_rec.marks;
        END IF;

      ELSIF v_rec.question_type IN ('fill_blank', 'grammar') THEN
        v_matched := public.normalize_answer_text(v_ans_text) = public.normalize_answer_text(v_key_text);
        IF NOT v_matched AND v_rec.accepted_answers IS NOT NULL AND jsonb_typeof(v_rec.accepted_answers) = 'array' THEN
          FOR v_acc IN SELECT * FROM jsonb_array_elements(v_rec.accepted_answers) LOOP
            IF public.normalize_answer_text(v_ans_text) = public.normalize_answer_text(v_acc #>> '{}') THEN
              v_matched := true;
              EXIT;
            END IF;
          END LOOP;
        END IF;
        IF v_matched THEN
          v_is_correct := true;
          v_awarded := v_rec.marks;
        ELSE
          v_needs_review := true;
          v_feedback := 'إجابة قيد المراجعة للتأكد من التطابق الدلالي.';
        END IF;

      ELSIF v_rec.question_type IN ('math_problem', 'physics_calculation', 'chemistry_calculation') AND v_rec.numeric_tolerance IS NOT NULL THEN
        v_method := 'numeric_tolerance';
        BEGIN
          v_num_ans := regexp_replace(v_ans_text, '[^0-9.\-]', '', 'g')::NUMERIC;
          v_num_key := regexp_replace(v_key_text, '[^0-9.\-]', '', 'g')::NUMERIC;
          IF abs(v_num_ans - v_num_key) <= v_rec.numeric_tolerance THEN
            v_is_correct := true;
            v_awarded := v_rec.marks;
          END IF;
        EXCEPTION WHEN OTHERS THEN
          v_needs_review := true;
          v_has_pending_ai := true;
          v_method := 'ai_rubric';
          v_feedback := 'تحتاج المسألة الحسابية لتصحيح تفصيلي.';
        END;

      ELSIF v_rec.question_type IN ('matching', 'ordering') THEN
        IF v_rec.answer_value = v_rec.correct_answer THEN
          v_is_correct := true;
          v_awarded := v_rec.marks;
        END IF;

      ELSE
        -- Essay, short_answer, long_answer, translation, reading_comprehension, diagram/image
        v_method := 'ai_rubric';
        v_needs_review := true;
        v_has_pending_ai := true;
        v_feedback := 'بانتظار التصحيح بالذكاء الاصطناعي وفق معيار التقييم أو المراجعة اليدوية.';
      END IF;

      IF v_is_correct THEN
        v_correct_cnt := v_correct_cnt + 1;
      ELSIF v_needs_review AND v_method = 'ai_rubric' THEN
        -- Don't count as wrong yet while awaiting AI/manual rubric grading
        NULL;
      ELSE
        v_incorrect_cnt := v_incorrect_cnt + 1;
      END IF;
    END IF;

    v_total_score := v_total_score + v_awarded;

    INSERT INTO public.grading_results (
      owner_id, attempt_id, question_id, answer_id, grading_method,
      awarded_marks, max_marks, is_correct, is_partial, is_unanswered,
      feedback, needs_manual_review, graded_by, graded_at
    ) VALUES (
      v_uid, p_attempt_id, v_rec.question_id, v_rec.answer_id, v_method,
      v_awarded, v_rec.marks, v_is_correct, v_is_partial, v_is_unanswered,
      COALESCE(v_feedback, CASE WHEN v_is_correct THEN 'إجابة صحيحة.' ELSE COALESCE(v_rec.explanation, 'إجابة غير صحيحة.') END),
      v_needs_review, 'system', now()
    )
    ON CONFLICT (attempt_id, question_id) DO NOTHING;

    INSERT INTO public.grading_audit_logs (
      owner_id, attempt_id, question_id, previous_marks, new_marks, new_feedback, reason, actor_type
    ) VALUES (
      v_uid, p_attempt_id, v_rec.question_id, NULL, v_awarded, v_feedback, 'initial_submission_grading', 'system'
    );

    -- Record mistakes for definitively wrong or unanswered items
    IF (NOT v_is_correct AND NOT (v_needs_review AND v_method = 'ai_rubric')) THEN
      IF EXISTS (SELECT 1 FROM public.mistakes m WHERE m.owner_id = v_uid AND m.question_id = v_rec.question_id) THEN
        UPDATE public.mistakes
        SET
          repeat_count = repeat_count + 1,
          attempt_id = p_attempt_id,
          student_answer = v_rec.answer_value,
          review_status = 'open',
          next_review_at = now() + interval '1 day'
        WHERE owner_id = v_uid AND question_id = v_rec.question_id;
      ELSE
        INSERT INTO public.mistakes (
          owner_id, attempt_id, exam_id, question_id, subject_id, lecture_id, topic,
          question_snapshot, student_answer, correct_answer, explanation_snapshot,
          category, review_status, next_review_at
        ) VALUES (
          v_uid, p_attempt_id, v_attempt.exam_id, v_rec.question_id, v_rec.subject_id, v_rec.lecture_id, v_rec.topic,
          v_rec.question_text, v_rec.answer_value, v_rec.correct_answer, v_rec.explanation,
          CASE WHEN v_is_unanswered THEN 'forgotten' ELSE 'conceptual' END,
          'open', now() + interval '1 day'
        );
      END IF;
    END IF;

    -- Update topic performance for objective/graded items
    IF v_rec.topic IS NOT NULL AND NOT (v_needs_review AND v_method = 'ai_rubric') THEN
      INSERT INTO public.topic_performance (
        owner_id, subject_id, lecture_id, topic, attempts_count, correct_count,
        total_marks_possible, total_marks_awarded, accuracy_percentage, is_weak, last_practiced_at
      ) VALUES (
        v_uid, v_rec.subject_id, v_rec.lecture_id, v_rec.topic, 1,
        CASE WHEN v_is_correct THEN 1 ELSE 0 END,
        v_rec.marks, v_awarded,
        CASE WHEN v_rec.marks > 0 THEN ROUND((v_awarded / v_rec.marks) * 100, 2) ELSE 0 END,
        NOT v_is_correct, now()
      )
      ON CONFLICT (owner_id, subject_id, topic) DO UPDATE SET
        attempts_count = public.topic_performance.attempts_count + 1,
        correct_count = public.topic_performance.correct_count + CASE WHEN v_is_correct THEN 1 ELSE 0 END,
        total_marks_possible = public.topic_performance.total_marks_possible + v_rec.marks,
        total_marks_awarded = public.topic_performance.total_marks_awarded + v_awarded,
        accuracy_percentage = CASE
          WHEN (public.topic_performance.total_marks_possible + v_rec.marks) > 0
          THEN ROUND(((public.topic_performance.total_marks_awarded + v_awarded) / (public.topic_performance.total_marks_possible + v_rec.marks)) * 100, 2)
          ELSE 0 END,
        is_weak = CASE
          WHEN (public.topic_performance.total_marks_possible + v_rec.marks) > 0
          THEN ((public.topic_performance.total_marks_awarded + v_awarded) / (public.topic_performance.total_marks_possible + v_rec.marks)) * 100 < 65
          ELSE false END,
        last_practiced_at = now();
    END IF;
  END LOOP;

  UPDATE public.exam_attempts
  SET
    status = CASE WHEN v_has_pending_ai THEN 'grading' ELSE 'graded' END,
    graded_at = CASE WHEN v_has_pending_ai THEN NULL ELSE now() END,
    total_score = v_total_score,
    max_score = v_max_score,
    percentage = CASE WHEN v_max_score > 0 THEN ROUND((v_total_score / v_max_score) * 100, 2) ELSE 0 END,
    correct_count = v_correct_cnt,
    incorrect_count = v_incorrect_cnt,
    partial_count = v_partial_cnt,
    unanswered_count = v_unanswered_cnt
  WHERE id = p_attempt_id
  RETURNING * INTO v_attempt;

  UPDATE public.exams
  SET status = CASE WHEN v_has_pending_ai THEN 'grading' ELSE 'graded' END
  WHERE id = v_attempt.exam_id;

  -- Mark associated lectures as examined
  UPDATE public.lectures
  SET
    examined_count = examined_count + 1,
    last_examined_at = now(),
    study_status = CASE WHEN study_status = 'ready_for_exam' THEN 'examined' ELSE study_status END
  WHERE owner_id = v_uid AND id = ANY(v_exam.lecture_ids);

  -- Create in-app notification
  INSERT INTO public.notifications (owner_id, type, title, message, action_url)
  VALUES (
    v_uid,
    CASE WHEN v_has_pending_ai THEN 'exam_completed' ELSE 'results_available' END,
    CASE WHEN v_has_pending_ai THEN 'تم تسليم الامتحان' ELSE 'النتيجة جاهزة' END,
    format('امتحان "%s": النتيجة الحالية %s / %s (%s%%)', v_exam.title, v_total_score, v_max_score, v_attempt.percentage),
    format('exam-results.html?attempt=%s', p_attempt_id)
  );

  RETURN to_jsonb(v_attempt);
END;
$$;

-- 8. Return full results + answer keys ONLY AFTER submission!
CREATE OR REPLACE FUNCTION public.get_attempt_results(p_attempt_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_attempt public.exam_attempts%ROWTYPE;
  v_exam public.exams%ROWTYPE;
  v_rows JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;

  SELECT * INTO v_attempt FROM public.exam_attempts WHERE id = p_attempt_id AND owner_id = v_uid;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ATTEMPT_NOT_FOUND';
  END IF;

  IF v_attempt.status = 'in_progress' THEN
    RAISE EXCEPTION 'ATTEMPT_NOT_SUBMITTED';
  END IF;

  SELECT * INTO v_exam FROM public.exams WHERE id = v_attempt.exam_id;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'grading_result_id', gr.id,
      'question_id', q.id,
      'question_order', eq.question_order,
      'question_type', q.question_type,
      'question_text', q.question_text,
      'difficulty', q.difficulty,
      'topic', q.topic,
      'lecture_id', q.lecture_id,
      'lecture_title', l.title,
      'options', COALESCE((
        SELECT jsonb_agg(jsonb_build_object('option_key', qo.option_key, 'option_text', qo.option_text) ORDER BY qo.display_order)
        FROM public.question_options qo WHERE qo.question_id = q.id
      ), '[]'::jsonb),
      'student_answer', sa.answer_value,
      'correct_answer', k.correct_answer,
      'explanation', k.explanation,
      'rubric', k.rubric,
      'awarded_marks', gr.awarded_marks,
      'max_marks', gr.max_marks,
      'is_correct', gr.is_correct,
      'is_partial', gr.is_partial,
      'is_unanswered', gr.is_unanswered,
      'grading_method', gr.grading_method,
      'feedback', gr.feedback,
      'rubric_evaluation', gr.rubric_evaluation,
      'confidence', gr.confidence,
      'needs_manual_review', gr.needs_manual_review,
      'source_refs', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'source_id', qs.source_id,
          'page_number', qs.page_number,
          'heading', qs.heading,
          'excerpt', qs.excerpt,
          'attribution_status', qs.attribution_status
        ))
        FROM public.question_sources qs WHERE qs.question_id = q.id
      ), '[]'::jsonb),
      'mistake', (
        SELECT jsonb_build_object('id', m.id, 'category', m.category, 'review_status', m.review_status)
        FROM public.mistakes m WHERE m.question_id = q.id AND m.owner_id = v_uid LIMIT 1
      )
    ) ORDER BY eq.question_order
  ), '[]'::jsonb)
  INTO v_rows
  FROM public.exam_questions eq
  JOIN public.questions q ON q.id = eq.question_id
  LEFT JOIN public.lectures l ON l.id = q.lecture_id
  LEFT JOIN public.student_answers sa ON sa.attempt_id = p_attempt_id AND sa.question_id = q.id
  LEFT JOIN public.question_answer_keys k ON k.question_id = q.id
  LEFT JOIN public.grading_results gr ON gr.attempt_id = p_attempt_id AND gr.question_id = q.id
  WHERE eq.exam_id = v_attempt.exam_id;

  RETURN jsonb_build_object(
    'attempt', to_jsonb(v_attempt),
    'exam', to_jsonb(v_exam),
    'items', v_rows,
    'audit_logs', COALESCE((
      SELECT jsonb_agg(to_jsonb(al) ORDER BY al.created_at DESC)
      FROM public.grading_audit_logs al
      WHERE al.attempt_id = p_attempt_id AND al.owner_id = v_uid
    ), '[]'::jsonb)
  );
END;
$$;

-- 9. Manual grade override with immutable audit trail
CREATE OR REPLACE FUNCTION public.override_grading_result(
  p_grading_result_id UUID,
  p_new_marks NUMERIC,
  p_new_feedback TEXT,
  p_reason TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_gr public.grading_results%ROWTYPE;
  v_total NUMERIC(8,2);
  v_max NUMERIC(8,2);
  v_correct INT;
  v_incorrect INT;
  v_partial INT;
  v_unanswered INT;
  v_still_pending INT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;

  SELECT * INTO v_gr FROM public.grading_results WHERE id = p_grading_result_id AND owner_id = v_uid FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'GRADING_RESULT_NOT_FOUND';
  END IF;

  IF p_new_marks < 0 OR p_new_marks > v_gr.max_marks THEN
    RAISE EXCEPTION 'INVALID_MARKS';
  END IF;

  INSERT INTO public.grading_audit_logs (
    owner_id, grading_result_id, attempt_id, question_id,
    previous_marks, new_marks, previous_feedback, new_feedback, reason, actor_type
  ) VALUES (
    v_uid, v_gr.id, v_gr.attempt_id, v_gr.question_id,
    v_gr.awarded_marks, p_new_marks, v_gr.feedback, COALESCE(p_new_feedback, v_gr.feedback),
    COALESCE(NULLIF(trim(p_reason), ''), 'manual_review_override'), 'user'
  );

  UPDATE public.grading_results
  SET
    awarded_marks = p_new_marks,
    feedback = COALESCE(p_new_feedback, feedback),
    is_correct = (p_new_marks = max_marks),
    is_partial = (p_new_marks > 0 AND p_new_marks < max_marks),
    needs_manual_review = false,
    grading_method = 'manual',
    graded_by = 'user',
    graded_at = now()
  WHERE id = v_gr.id
  RETURNING * INTO v_gr;

  -- Recalculate attempt totals
  SELECT
    COALESCE(SUM(awarded_marks), 0),
    COALESCE(SUM(max_marks), 0),
    COUNT(*) FILTER (WHERE is_correct),
    COUNT(*) FILTER (WHERE NOT is_correct AND NOT is_partial AND NOT is_unanswered),
    COUNT(*) FILTER (WHERE is_partial),
    COUNT(*) FILTER (WHERE is_unanswered),
    COUNT(*) FILTER (WHERE needs_manual_review AND grading_method = 'ai_rubric')
  INTO v_total, v_max, v_correct, v_incorrect, v_partial, v_unanswered, v_still_pending
  FROM public.grading_results
  WHERE attempt_id = v_gr.attempt_id;

  UPDATE public.exam_attempts
  SET
    total_score = v_total,
    max_score = v_max,
    percentage = CASE WHEN v_max > 0 THEN ROUND((v_total / v_max) * 100, 2) ELSE 0 END,
    correct_count = v_correct,
    incorrect_count = v_incorrect,
    partial_count = v_partial,
    unanswered_count = v_unanswered,
    status = CASE WHEN v_still_pending > 0 THEN 'grading' ELSE 'graded' END,
    graded_at = CASE WHEN v_still_pending > 0 THEN NULL ELSE now() END
  WHERE id = v_gr.attempt_id;

  IF v_still_pending = 0 THEN
    UPDATE public.exams e SET status = 'graded'
    FROM public.exam_attempts a WHERE a.id = v_gr.attempt_id AND e.id = a.exam_id;
  END IF;

  RETURN to_jsonb(v_gr);
END;
$$;

-- Restrict RPC execution strictly to authenticated users
REVOKE ALL ON FUNCTION public.start_exam_attempt(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.start_exam_attempt(UUID) TO authenticated;
REVOKE ALL ON FUNCTION public.get_exam_attempt_questions(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_exam_attempt_questions(UUID) TO authenticated;
REVOKE ALL ON FUNCTION public.submit_exam_attempt(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_exam_attempt(UUID) TO authenticated;
REVOKE ALL ON FUNCTION public.get_attempt_results(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_attempt_results(UUID) TO authenticated;
REVOKE ALL ON FUNCTION public.override_grading_result(UUID, NUMERIC, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.override_grading_result(UUID, NUMERIC, TEXT, TEXT) TO authenticated;
