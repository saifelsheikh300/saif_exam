-- ============================================================================
-- Saif Exam — Migration 0004: Questions (Answer-Key Isolated), Exams & Grading
-- ============================================================================

-- Student-safe question record (NO correct answer / explanation / rubric here!)
CREATE TABLE IF NOT EXISTS public.questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  chapter_id UUID REFERENCES public.chapters(id) ON DELETE SET NULL,
  unit_id UUID REFERENCES public.units(id) ON DELETE SET NULL,
  lecture_id UUID REFERENCES public.lectures(id) ON DELETE SET NULL,
  question_type TEXT NOT NULL CHECK (
    question_type IN (
      'mcq', 'true_false', 'fill_blank', 'short_answer', 'long_answer',
      'essay', 'matching', 'ordering', 'math_problem', 'physics_calculation',
      'chemistry_calculation', 'translation', 'grammar', 'reading_comprehension',
      'diagram_based', 'image_based'
    )
  ),
  question_text TEXT NOT NULL,
  question_media JSONB NOT NULL DEFAULT '[]'::jsonb,
  difficulty TEXT NOT NULL DEFAULT 'medium' CHECK (difficulty IN ('easy', 'medium', 'hard', 'expert')),
  marks NUMERIC(6,2) NOT NULL DEFAULT 1.00 CHECK (marks > 0),
  expected_seconds INT NOT NULL DEFAULT 60 CHECK (expected_seconds BETWEEN 10 AND 3600),
  language TEXT NOT NULL DEFAULT 'ar' CHECK (language IN ('ar', 'en', 'mixed')),
  topic TEXT,
  validation_status TEXT NOT NULL DEFAULT 'draft' CHECK (validation_status IN ('draft', 'valid', 'needs_review', 'invalid', 'archived')),
  source_verified BOOLEAN NOT NULL DEFAULT false,
  ai_provider_id UUID REFERENCES public.ai_providers(id) ON DELETE SET NULL,
  model_id TEXT,
  prompt_version_id UUID REFERENCES public.prompt_versions(id) ON DELETE SET NULL,
  content_hash TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_questions_owner_filter ON public.questions (owner_id, subject_id, lecture_id, question_type, difficulty, validation_status);
CREATE INDEX IF NOT EXISTS idx_questions_hash ON public.questions (owner_id, content_hash);

-- Student-safe options (NO is_correct column!)
CREATE TABLE IF NOT EXISTS public.question_options (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  question_id UUID NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  option_key TEXT NOT NULL,
  option_text TEXT NOT NULL,
  option_media JSONB NOT NULL DEFAULT '[]'::jsonb,
  display_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (question_id, option_key)
);

CREATE INDEX IF NOT EXISTS idx_question_options_q ON public.question_options (question_id, display_order);

-- PROTECTED answer key table: NO direct client SELECT allowed!
-- Only service_role Edge Functions and SECURITY DEFINER RPCs (after submission) read this.
CREATE TABLE IF NOT EXISTS public.question_answer_keys (
  question_id UUID PRIMARY KEY REFERENCES public.questions(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  correct_answer JSONB NOT NULL,
  accepted_answers JSONB NOT NULL DEFAULT '[]'::jsonb,
  numeric_tolerance NUMERIC(12,6),
  unit TEXT,
  explanation TEXT,
  rubric JSONB,
  source_excerpt TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.question_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  question_id UUID NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  source_id UUID REFERENCES public.lecture_sources(id) ON DELETE SET NULL,
  version_id UUID REFERENCES public.source_versions(id) ON DELETE SET NULL,
  chunk_id UUID REFERENCES public.source_chunks(id) ON DELETE SET NULL,
  lecture_id UUID REFERENCES public.lectures(id) ON DELETE SET NULL,
  page_number INT,
  heading TEXT,
  excerpt TEXT,
  attribution_status TEXT NOT NULL DEFAULT 'unverified' CHECK (attribution_status IN ('verified', 'unverified', 'manual', 'conflicting')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_question_sources_q ON public.question_sources (question_id);

CREATE TABLE IF NOT EXISTS public.question_tags (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  question_id UUID NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  tag TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (question_id, tag)
);

CREATE TABLE IF NOT EXISTS public.question_validation_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  question_id UUID NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  validator_type TEXT NOT NULL CHECK (validator_type IN ('rule_engine', 'ai', 'manual')),
  passed BOOLEAN NOT NULL DEFAULT false,
  issues JSONB NOT NULL DEFAULT '[]'::jsonb,
  confidence NUMERIC(4,3),
  notes TEXT,
  checked_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- Examinations
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.exams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  subject_id UUID REFERENCES public.subjects(id) ON DELETE SET NULL,
  chapter_id UUID REFERENCES public.chapters(id) ON DELETE SET NULL,
  unit_id UUID REFERENCES public.units(id) ON DELETE SET NULL,
  category TEXT NOT NULL DEFAULT 'custom' CHECK (
    category IN (
      'daily', 'lecture', 'chapter', 'unit', 'weekly',
      'monthly', 'comprehensive', 'weakness', 'revision', 'custom'
    )
  ),
  generation_mode TEXT NOT NULL DEFAULT 'manual' CHECK (generation_mode IN ('manual', 'automatic', 'personalized', 'imported')),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (
    status IN ('draft', 'ready', 'scheduled', 'in_progress', 'submitted', 'grading', 'graded', 'cancelled')
  ),
  duration_minutes INT NOT NULL DEFAULT 30 CHECK (duration_minutes BETWEEN 1 AND 480),
  total_marks NUMERIC(8,2) NOT NULL DEFAULT 0,
  question_count INT NOT NULL DEFAULT 0,
  pass_percentage NUMERIC(5,2) NOT NULL DEFAULT 60.00 CHECK (pass_percentage BETWEEN 0 AND 100),
  scheduled_for TIMESTAMPTZ,
  published_at TIMESTAMPTZ,
  include_unstudied BOOLEAN NOT NULL DEFAULT false,
  idempotency_key TEXT,
  ai_provider_id UUID REFERENCES public.ai_providers(id) ON DELETE SET NULL,
  model_id TEXT,
  prompt_version_id UUID REFERENCES public.prompt_versions(id) ON DELETE SET NULL,
  generation_params JSONB NOT NULL DEFAULT '{}'::jsonb,
  lecture_ids UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
  source_ids UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (owner_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_exams_owner_status ON public.exams (owner_id, status, category, created_at DESC);

CREATE TABLE IF NOT EXISTS public.exam_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  exam_id UUID NOT NULL REFERENCES public.exams(id) ON DELETE CASCADE,
  question_id UUID NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  question_order INT NOT NULL DEFAULT 1,
  marks NUMERIC(6,2) NOT NULL DEFAULT 1.00 CHECK (marks > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (exam_id, question_id)
);

CREATE INDEX IF NOT EXISTS idx_exam_questions_exam ON public.exam_questions (exam_id, question_order);

CREATE TABLE IF NOT EXISTS public.exam_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  exam_id UUID NOT NULL REFERENCES public.exams(id) ON DELETE CASCADE,
  attempt_number INT NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'submitted', 'grading', 'graded', 'expired')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  submitted_at TIMESTAMPTZ,
  graded_at TIMESTAMPTZ,
  total_score NUMERIC(8,2),
  max_score NUMERIC(8,2),
  percentage NUMERIC(5,2),
  correct_count INT DEFAULT 0,
  incorrect_count INT DEFAULT 0,
  partial_count INT DEFAULT 0,
  unanswered_count INT DEFAULT 0,
  time_spent_seconds INT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (exam_id, attempt_number)
);

CREATE INDEX IF NOT EXISTS idx_exam_attempts_owner ON public.exam_attempts (owner_id, exam_id, status);

CREATE TABLE IF NOT EXISTS public.student_answers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  attempt_id UUID NOT NULL REFERENCES public.exam_attempts(id) ON DELETE CASCADE,
  question_id UUID NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  answer_value JSONB,
  is_marked_for_review BOOLEAN NOT NULL DEFAULT false,
  answered_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (attempt_id, question_id)
);

CREATE INDEX IF NOT EXISTS idx_student_answers_attempt ON public.student_answers (attempt_id);

-- ----------------------------------------------------------------------------
-- Grading Engine & Immutable Audit Trail
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.grading_rubrics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  subject_id UUID REFERENCES public.subjects(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  description TEXT,
  criteria JSONB NOT NULL DEFAULT '[]'::jsonb,
  max_marks NUMERIC(6,2) NOT NULL DEFAULT 5.00 CHECK (max_marks > 0),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.grading_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  attempt_id UUID NOT NULL REFERENCES public.exam_attempts(id) ON DELETE CASCADE,
  question_id UUID NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  answer_id UUID REFERENCES public.student_answers(id) ON DELETE SET NULL,
  grading_method TEXT NOT NULL CHECK (grading_method IN ('deterministic', 'numeric_tolerance', 'ai_rubric', 'manual')),
  awarded_marks NUMERIC(6,2) NOT NULL DEFAULT 0 CHECK (awarded_marks >= 0),
  max_marks NUMERIC(6,2) NOT NULL CHECK (max_marks > 0),
  is_correct BOOLEAN NOT NULL DEFAULT false,
  is_partial BOOLEAN NOT NULL DEFAULT false,
  is_unanswered BOOLEAN NOT NULL DEFAULT false,
  feedback TEXT,
  rubric_evaluation JSONB,
  confidence NUMERIC(4,3),
  needs_manual_review BOOLEAN NOT NULL DEFAULT false,
  graded_by TEXT NOT NULL DEFAULT 'system',
  graded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (attempt_id, question_id)
);

CREATE INDEX IF NOT EXISTS idx_grading_results_attempt ON public.grading_results (attempt_id);

CREATE TABLE IF NOT EXISTS public.grading_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  grading_result_id UUID REFERENCES public.grading_results(id) ON DELETE SET NULL,
  attempt_id UUID NOT NULL REFERENCES public.exam_attempts(id) ON DELETE CASCADE,
  question_id UUID NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  previous_marks NUMERIC(6,2),
  new_marks NUMERIC(6,2) NOT NULL,
  previous_feedback TEXT,
  new_feedback TEXT,
  reason TEXT,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('system', 'ai', 'user')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Link study_schedule.linked_exam_id -> exams.id safely
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_study_schedule_linked_exam') THEN
    ALTER TABLE public.study_schedule
      ADD CONSTRAINT fk_study_schedule_linked_exam
      FOREIGN KEY (linked_exam_id) REFERENCES public.exams(id) ON DELETE SET NULL;
  END IF;
END $$;

-- Triggers
DO $$
DECLARE tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'questions','question_answer_keys','exams','exam_attempts',
    'student_answers','grading_rubrics','grading_results'
  ] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', tbl, tbl);
    EXECUTE format('CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();', tbl, tbl);
  END LOOP;
END $$;

-- RLS
ALTER TABLE public.questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_answer_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_validation_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grading_rubrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grading_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grading_audit_logs ENABLE ROW LEVEL SECURITY;

-- Standard owner policies for safe tables
DO $$
DECLARE tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'questions','question_options','question_sources','question_tags',
    'question_validation_logs','exams','exam_questions','grading_rubrics'
  ] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I_owner_all ON public.%I;', tbl, tbl);
    EXECUTE format('CREATE POLICY %I_owner_all ON public.%I FOR ALL USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid());', tbl, tbl);
  END LOOP;
END $$;

-- CRITICAL: question_answer_keys has NO client SELECT policy!
-- Direct client access is denied completely; reads go through service_role or post-submission SECURITY DEFINER RPC.
DROP POLICY IF EXISTS question_answer_keys_deny_select ON public.question_answer_keys;
CREATE POLICY question_answer_keys_deny_select ON public.question_answer_keys
  FOR SELECT USING (false);

-- Allow owners to insert/update answer keys ONLY for questions they author manually (no SELECT leaked back).
DROP POLICY IF EXISTS question_answer_keys_owner_insert ON public.question_answer_keys;
CREATE POLICY question_answer_keys_owner_insert ON public.question_answer_keys
  FOR INSERT WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS question_answer_keys_owner_update ON public.question_answer_keys;
CREATE POLICY question_answer_keys_owner_update ON public.question_answer_keys
  FOR UPDATE USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid());

-- exam_attempts: SELECT only for owner; creation/submission/grading MUST go through RPCs!
DROP POLICY IF EXISTS exam_attempts_owner_select ON public.exam_attempts;
CREATE POLICY exam_attempts_owner_select ON public.exam_attempts
  FOR SELECT USING (owner_id = auth.uid());

-- student_answers: owner can SELECT their answers, and INSERT/UPDATE only while attempt is in_progress and unexpired!
DROP POLICY IF EXISTS student_answers_owner_select ON public.student_answers;
CREATE POLICY student_answers_owner_select ON public.student_answers
  FOR SELECT USING (owner_id = auth.uid());

DROP POLICY IF EXISTS student_answers_owner_write ON public.student_answers;
CREATE POLICY student_answers_owner_write ON public.student_answers
  FOR INSERT WITH CHECK (
    owner_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.exam_attempts a
      WHERE a.id = attempt_id
        AND a.owner_id = auth.uid()
        AND a.status = 'in_progress'
        AND now() <= a.expires_at + interval '15 seconds'
    )
  );

DROP POLICY IF EXISTS student_answers_owner_update ON public.student_answers;
CREATE POLICY student_answers_owner_update ON public.student_answers
  FOR UPDATE USING (
    owner_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.exam_attempts a
      WHERE a.id = attempt_id
        AND a.owner_id = auth.uid()
        AND a.status = 'in_progress'
        AND now() <= a.expires_at + interval '15 seconds'
    )
  )
  WITH CHECK (
    owner_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.exam_attempts a
      WHERE a.id = attempt_id
        AND a.owner_id = auth.uid()
        AND a.status = 'in_progress'
        AND now() <= a.expires_at + interval '15 seconds'
    )
  );

-- grading_results: SELECT only for owner; mutations go through server-side grading RPC / Edge Function!
DROP POLICY IF EXISTS grading_results_owner_select ON public.grading_results;
CREATE POLICY grading_results_owner_select ON public.grading_results
  FOR SELECT USING (owner_id = auth.uid());

-- grading_audit_logs: append-only, SELECT only for owner!
DROP POLICY IF EXISTS grading_audit_logs_owner_select ON public.grading_audit_logs;
CREATE POLICY grading_audit_logs_owner_select ON public.grading_audit_logs
  FOR SELECT USING (owner_id = auth.uid());
