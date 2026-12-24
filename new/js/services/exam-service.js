/**
 * Saif Exam — Exam Factory, Question Bank, Exam Player & Grading Service
 */
import { APP_CONFIG } from '../config.js';
import { getSupabase, normalizeError, invokeFunction } from '../api/supabase-client.js';
import { getCurrentUser } from '../auth/auth-service.js';

export async function listExams(filters = {}) {
  const sb = getSupabase();
  let q = sb
    .from('exams')
    .select('*, subjects(id,name_ar,color), exam_attempts(id,attempt_number,status,percentage,total_score,max_score,submitted_at,graded_at)')
    .order('created_at', { ascending: false });
  if (filters.subjectId) q = q.eq('subject_id', filters.subjectId);
  if (filters.status) q = q.eq('status', filters.status);
  if (filters.category) q = q.eq('category', filters.category);
  const { data, error } = await q;
  if (error) throw new Error(normalizeError(error));
  return data || [];
}

export async function generateExamWithAI(payload) {
  return invokeFunction(APP_CONFIG.edgeFunctions.generateExam, payload);
}

/**
 * Create a manual or imported exam directly in Supabase, saving protected answer keys separately.
 */
export async function createExamWithQuestions({ title, description, subject_id, category = 'custom', generation_mode = 'manual', duration_minutes = 30, lecture_ids = [], source_ids = [], include_unstudied = false, questions = [], publishImmediately = false }) {
  const sb = getSupabase();
  const user = await getCurrentUser();
  if (!questions.length) throw new Error('يجب إضافة سؤال واحد على الأقل.');

  const { data: exam, error: exErr } = await sb
    .from('exams')
    .insert({
      owner_id: user.id,
      title: title.trim(),
      description: description?.trim() || null,
      subject_id: subject_id || null,
      category,
      generation_mode,
      status: publishImmediately ? 'ready' : 'draft',
      duration_minutes: Number(duration_minutes) || 30,
      include_unstudied: Boolean(include_unstudied),
      lecture_ids,
      source_ids,
      published_at: publishImmediately ? new Date().toISOString() : null,
    })
    .select()
    .single();
  if (exErr) throw new Error(normalizeError(exErr));

  let order = 1;
  for (const qItem of questions) {
    const { savedQuestion } = await createSingleQuestion({
      ...qItem,
      subject_id: qItem.subject_id || subject_id,
      lecture_id: qItem.lecture_id || lecture_ids?.[0] || null,
      source_id: qItem.source_id || source_ids?.[0] || null,
    });
    await sb.from('exam_questions').insert({
      owner_id: user.id,
      exam_id: exam.id,
      question_id: savedQuestion.id,
      question_order: order++,
      marks: Number(qItem.marks) || 1,
    });
  }

  return exam;
}

export async function createSingleQuestion(q) {
  const sb = getSupabase();
  const user = await getCurrentUser();

  const { data: savedQuestion, error: qErr } = await sb
    .from('questions')
    .insert({
      owner_id: user.id,
      subject_id: q.subject_id,
      chapter_id: q.chapter_id || null,
      unit_id: q.unit_id || null,
      lecture_id: q.lecture_id || null,
      question_type: q.question_type || 'mcq',
      question_text: q.question_text.trim(),
      difficulty: q.difficulty || 'medium',
      marks: Number(q.marks) || 1,
      expected_seconds: Number(q.expected_seconds) || 60,
      language: q.language || 'ar',
      topic: q.topic?.trim() || null,
      validation_status: q.validation_status || 'valid',
      source_verified: Boolean(q.source_id),
    })
    .select()
    .single();
  if (qErr) throw new Error(normalizeError(qErr));

  if (Array.isArray(q.options) && q.options.length) {
    const optRows = q.options.map((o, idx) => ({
      owner_id: user.id,
      question_id: savedQuestion.id,
      option_key: String(o.option_key || String.fromCharCode(65 + idx)),
      option_text: String(o.option_text || o).trim(),
      display_order: idx,
    }));
    const { error: oErr } = await sb.from('question_options').insert(optRows);
    if (oErr) throw new Error(normalizeError(oErr));
  }

  // Protected answer key (write-only for clients!)
  const keyVal = typeof q.correct_answer === 'object' && q.correct_answer !== null
    ? q.correct_answer
    : { value: q.correct_answer ?? '' };
  const { error: kErr } = await sb.from('question_answer_keys').insert({
    question_id: savedQuestion.id,
    owner_id: user.id,
    correct_answer: keyVal,
    accepted_answers: Array.isArray(q.accepted_answers) ? q.accepted_answers : [],
    numeric_tolerance: q.numeric_tolerance !== undefined && q.numeric_tolerance !== '' ? Number(q.numeric_tolerance) : null,
    unit: q.unit || null,
    explanation: q.explanation?.trim() || null,
    rubric: q.rubric || null,
    source_excerpt: q.source_excerpt || null,
  });
  if (kErr) throw new Error(normalizeError(kErr));

  if (q.source_id) {
    await sb.from('question_sources').insert({
      owner_id: user.id,
      question_id: savedQuestion.id,
      source_id: q.source_id,
      lecture_id: q.lecture_id || null,
      page_number: q.page_number || null,
      heading: q.heading || null,
      excerpt: q.source_excerpt || null,
      attribution_status: q.page_number ? 'verified' : 'manual',
    });
  }

  return { savedQuestion };
}

export async function listQuestions({ subjectId = null, questionType = null, difficulty = null, validationStatus = null, search = '', page = 1, pageSize = 20 } = {}) {
  const sb = getSupabase();
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;
  let q = sb
    .from('questions')
    .select('*, subjects(id,name_ar,color), lectures(id,title), question_options(*), question_sources(*)', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(from, to);

  if (subjectId) q = q.eq('subject_id', subjectId);
  if (questionType) q = q.eq('question_type', questionType);
  if (difficulty) q = q.eq('difficulty', difficulty);
  if (validationStatus) q = q.eq('validation_status', validationStatus);
  if (search) q = q.ilike('question_text', `%${search}%`);

  const { data, error, count } = await q;
  if (error) throw new Error(normalizeError(error));
  return { items: data || [], total: count || 0 };
}

export async function validateQuestionWithAI(questionId) {
  return invokeFunction(APP_CONFIG.edgeFunctions.validateQuestion, { question_id: questionId });
}

export async function publishExam(examId) {
  const { error } = await getSupabase()
    .from('exams')
    .update({ status: 'ready', published_at: new Date().toISOString() })
    .eq('id', examId);
  if (error) throw new Error(normalizeError(error));
}

// Player & Grading RPCs
export async function startOrResumeAttempt(examId) {
  const { data, error } = await getSupabase().rpc('start_exam_attempt', { p_exam_id: examId });
  if (error) throw new Error(normalizeError(error));
  return data;
}

export async function fetchAttemptQuestions(attemptId) {
  const { data, error } = await getSupabase().rpc('get_exam_attempt_questions', { p_attempt_id: attemptId });
  if (error) throw new Error(normalizeError(error));
  return data;
}

export async function saveStudentAnswer(attemptId, questionId, answerValue, isMarkedForReview = false) {
  const sb = getSupabase();
  const user = await getCurrentUser();
  const { error } = await sb.from('student_answers').upsert(
    {
      owner_id: user.id,
      attempt_id: attemptId,
      question_id: questionId,
      answer_value: answerValue,
      is_marked_for_review: Boolean(isMarkedForReview),
      answered_at: answerValue !== null ? new Date().toISOString() : null,
    },
    { onConflict: 'attempt_id,question_id' }
  );
  if (error) throw new Error(normalizeError(error));
}

export async function submitAttempt(attemptId) {
  const { data, error } = await getSupabase().rpc('submit_exam_attempt', { p_attempt_id: attemptId });
  if (error) throw new Error(normalizeError(error));
  return data;
}

export async function fetchAttemptResults(attemptId) {
  const { data, error } = await getSupabase().rpc('get_attempt_results', { p_attempt_id: attemptId });
  if (error) throw new Error(normalizeError(error));
  return data;
}

export async function overrideGrade(gradingResultId, newMarks, newFeedback, reason) {
  const { data, error } = await getSupabase().rpc('override_grading_result', {
    p_grading_result_id: gradingResultId,
    p_new_marks: Number(newMarks),
    p_new_feedback: newFeedback,
    p_reason: reason,
  });
  if (error) throw new Error(normalizeError(error));
  return data;
}

export async function gradeEssayWithAI(attemptId, questionId, providerId = null) {
  return invokeFunction(APP_CONFIG.edgeFunctions.gradeAnswer, {
    attempt_id: attemptId,
    question_id: questionId,
    provider_id: providerId,
  });
}
