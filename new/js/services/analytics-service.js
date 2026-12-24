/**
 * Saif Exam — Real Analytics, Dashboard Aggregation & Mistake Bank Service
 * Every single metric is computed live from Supabase PostgreSQL rows — zero hardcoded stats!
 */
import { getSupabase, normalizeError } from '../api/supabase-client.js';
import { todayISO } from '../utils/format.js';

export async function fetchDashboardData() {
  const sb = getSupabase();
  const today = todayISO();
  const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString();
  const monthAgo = new Date(Date.now() - 30 * 86400000).toISOString();

  const [
    { data: subjects },
    { data: lectures },
    { data: scheduleToday },
    { data: exams },
    { data: attempts },
    { data: mistakes },
    { data: weakTopics },
    { data: reviews },
    { data: sessions },
  ] = await Promise.all([
    sb.from('subjects').select('*').eq('is_archived', false).order('display_order'),
    sb.from('lectures').select('id,title,subject_id,work_category,study_status,is_exam_ready,explanation_done,assignment_done,revision_done,last_studied_at,release_date').eq('is_archived', false),
    sb.from('study_schedule').select('*, subjects(name_ar,color)').eq('scheduled_date', today).order('start_time'),
    sb.from('exams').select('id,title,subject_id,category,status,total_marks,question_count,scheduled_for,created_at,subjects(name_ar,color)').order('created_at', { ascending: false }).limit(40),
    sb.from('exam_attempts').select('id,exam_id,status,percentage,total_score,max_score,time_spent_seconds,submitted_at,graded_at,exams(title,subject_id,subjects(name_ar,color))').order('created_at', { ascending: false }).limit(50),
    sb.from('mistakes').select('*, subjects(name_ar,color), lectures(title)').order('repeat_count', { ascending: false }).limit(40),
    sb.from('topic_performance').select('*, subjects(name_ar,color)').eq('is_weak', true).order('accuracy_percentage', { ascending: true }).limit(10),
    sb.from('review_sessions').select('*, subjects(name_ar,color), lectures(title)').eq('status', 'pending').order('scheduled_date', { ascending: true }).limit(8),
    sb.from('study_sessions').select('duration_minutes,started_at,subject_id').gte('started_at', monthAgo),
  ]);

  const lecList = lectures || [];
  const totalLectures = lecList.length;
  const completedLectures = lecList.filter((l) => ['ready_for_exam', 'examined', 'reviewed'].includes(l.study_status)).length;
  const backlogCount = lecList.filter((l) => l.work_category === 'backlog' && !['examined', 'ready_for_exam'].includes(l.study_status)).length;
  const completionPct = totalLectures > 0 ? Math.round((completedLectures / totalLectures) * 100) : 0;

  const gradedAttempts = (attempts || []).filter((a) => a.status === 'graded' && a.percentage !== null);
  const overallAvg = gradedAttempts.length > 0
    ? Math.round(gradedAttempts.reduce((acc, a) => acc + Number(a.percentage), 0) / gradedAttempts.length)
    : 0;

  const weeklyMinutes = (sessions || [])
    .filter((s) => s.started_at >= weekAgo)
    .reduce((acc, s) => acc + (Number(s.duration_minutes) || 0), 0);
  const monthlyMinutes = (sessions || []).reduce((acc, s) => acc + (Number(s.duration_minutes) || 0), 0);

  // Subject performance breakdown from real graded attempts
  const subjectMap = new Map();
  (subjects || []).forEach((s) => subjectMap.set(s.id, { id: s.id, label: s.name_ar, color: s.color, scores: [], lectures: 0, done: 0 }));
  lecList.forEach((l) => {
    const entry = subjectMap.get(l.subject_id);
    if (entry) {
      entry.lectures++;
      if (['ready_for_exam', 'examined', 'reviewed'].includes(l.study_status)) entry.done++;
    }
  });
  gradedAttempts.forEach((a) => {
    const sid = a.exams?.subject_id;
    const entry = subjectMap.get(sid);
    if (entry) entry.scores.push(Number(a.percentage));
  });
  const subjectPerformance = Array.from(subjectMap.values()).map((s) => ({
    ...s,
    value: s.scores.length ? Math.round(s.scores.reduce((x, y) => x + y, 0) / s.scores.length) : 0,
    hasExams: s.scores.length > 0,
  }));

  return {
    subjects: subjects || [],
    lectures: lecList,
    recentLectures: [...lecList].sort((a, b) => (b.last_studied_at || '').localeCompare(a.last_studied_at || '')).slice(0, 6),
    scheduleToday: scheduleToday || [],
    exams: exams || [],
    pendingExams: (exams || []).filter((e) => ['draft', 'ready', 'scheduled', 'in_progress'].includes(e.status)),
    completedExams: (exams || []).filter((e) => e.status === 'graded'),
    attempts: attempts || [],
    gradedAttempts,
    mistakes: mistakes || [],
    repeatedMistakes: (mistakes || []).filter((m) => m.repeat_count >= 1 && m.review_status !== 'mastered').slice(0, 6),
    weakTopics: weakTopics || [],
    upcomingReviews: reviews || [],
    kpis: {
      completionPct,
      completedLectures,
      totalLectures,
      backlogCount,
      overallAvg,
      gradedCount: gradedAttempts.length,
      pendingExamsCount: (exams || []).filter((e) => ['ready', 'scheduled', 'in_progress'].includes(e.status)).length,
      openMistakesCount: (mistakes || []).filter((m) => m.review_status !== 'mastered').length,
      weeklyMinutes,
      monthlyMinutes,
    },
    subjectPerformance,
  };
}

export async function listMistakes(filters = {}) {
  const sb = getSupabase();
  let q = sb
    .from('mistakes')
    .select('*, subjects(id,name_ar,color), lectures(id,title), exams(id,title), mistake_reviews(*)')
    .order('repeat_count', { ascending: false })
    .order('created_at', { ascending: false });
  if (filters.subjectId) q = q.eq('subject_id', filters.subjectId);
  if (filters.category) q = q.eq('category', filters.category);
  if (filters.reviewStatus) q = q.eq('review_status', filters.reviewStatus);
  if (filters.search) q = q.ilike('question_snapshot', `%${filters.search}%`);
  const { data, error } = await q;
  if (error) throw new Error(normalizeError(error));
  return data || [];
}

export async function updateMistake(id, patch) {
  const { data, error } = await getSupabase().from('mistakes').update(patch).eq('id', id).select().single();
  if (error) throw new Error(normalizeError(error));
  return data;
}

export async function recordMistakeReview(mistake, result, notes = '') {
  const sb = getSupabase();
  const { data: prefs } = await sb.from('user_preferences').select('spaced_intervals_days').maybeSingle();
  const intervals = prefs?.spaced_intervals_days?.length ? prefs.spaced_intervals_days : [1, 3, 7, 14, 30];

  let nextStep = mistake.review_step || 0;
  let newStatus = 'reviewing';
  if (result === 'remembered') {
    nextStep = Math.min(intervals.length - 1, nextStep + 1);
    if (nextStep >= intervals.length - 1) newStatus = 'mastered';
  } else if (result === 'forgot') {
    nextStep = 0;
    newStatus = 'open';
  }
  const days = intervals[nextStep] || 1;
  const nextAt = new Date(Date.now() + days * 86400000).toISOString();

  await sb.from('mistake_reviews').insert({
    owner_id: mistake.owner_id,
    mistake_id: mistake.id,
    result,
    interval_days: days,
    next_review_at: nextAt,
    notes: notes?.trim() || null,
  });

  return updateMistake(mistake.id, {
    review_step: nextStep,
    review_status: newStatus,
    last_reviewed_at: new Date().toISOString(),
    next_review_at: nextAt,
  });
}
