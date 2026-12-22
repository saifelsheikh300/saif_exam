/**
 * Saif Exam — Academic Service (Subjects, Chapters, Units, Lectures, Study History & Scheduler)
 */
import { getSupabase, normalizeError } from '../api/supabase-client.js';
import { getCurrentUser } from '../auth/auth-service.js';

export async function listSubjects({ includeArchived = false } = {}) {
  const sb = getSupabase();
  let q = sb.from('subjects').select('*').order('display_order', { ascending: true }).order('created_at', { ascending: true });
  if (!includeArchived) q = q.eq('is_archived', false);
  const { data, error } = await q;
  if (error) throw new Error(normalizeError(error));
  return data || [];
}

export async function saveSubject(payload, id = null) {
  const sb = getSupabase();
  const user = await getCurrentUser();
  const row = {
    name_ar: payload.name_ar?.trim(),
    name_en: payload.name_en?.trim() || null,
    code: payload.code?.trim()?.toUpperCase() || null,
    description: payload.description?.trim() || null,
    icon: payload.icon || 'book',
    color: payload.color || '#438CE8',
    display_order: Number(payload.display_order) || 0,
    is_active: payload.is_active !== false,
    is_archived: Boolean(payload.is_archived),
  };
  if (id) {
    const { data, error } = await sb.from('subjects').update(row).eq('id', id).select().single();
    if (error) throw new Error(normalizeError(error));
    return data;
  }
  const { data, error } = await sb.from('subjects').insert({ ...row, owner_id: user.id }).select().single();
  if (error) throw new Error(normalizeError(error));
  return data;
}

export async function listChapters(subjectId = null) {
  const sb = getSupabase();
  let q = sb.from('chapters').select('*').eq('is_archived', false).order('display_order', { ascending: true }).order('chapter_number', { ascending: true });
  if (subjectId) q = q.eq('subject_id', subjectId);
  const { data, error } = await q;
  if (error) throw new Error(normalizeError(error));
  return data || [];
}

export async function saveChapter(payload, id = null) {
  const sb = getSupabase();
  const user = await getCurrentUser();
  const row = {
    subject_id: payload.subject_id,
    title: payload.title?.trim(),
    description: payload.description?.trim() || null,
    chapter_number: Number(payload.chapter_number) || 1,
    display_order: Number(payload.display_order) || 0,
  };
  if (id) {
    const { data, error } = await sb.from('chapters').update(row).eq('id', id).select().single();
    if (error) throw new Error(normalizeError(error));
    return data;
  }
  const { data, error } = await sb.from('chapters').insert({ ...row, owner_id: user.id }).select().single();
  if (error) throw new Error(normalizeError(error));
  return data;
}

export async function listUnits({ subjectId = null, chapterId = null } = {}) {
  const sb = getSupabase();
  let q = sb.from('units').select('*').eq('is_archived', false).order('display_order', { ascending: true }).order('unit_number', { ascending: true });
  if (subjectId) q = q.eq('subject_id', subjectId);
  if (chapterId) q = q.eq('chapter_id', chapterId);
  const { data, error } = await q;
  if (error) throw new Error(normalizeError(error));
  return data || [];
}

export async function saveUnit(payload, id = null) {
  const sb = getSupabase();
  const user = await getCurrentUser();
  const row = {
    subject_id: payload.subject_id,
    chapter_id: payload.chapter_id,
    title: payload.title?.trim(),
    description: payload.description?.trim() || null,
    unit_number: Number(payload.unit_number) || 1,
    display_order: Number(payload.display_order) || 0,
  };
  if (id) {
    const { data, error } = await sb.from('units').update(row).eq('id', id).select().single();
    if (error) throw new Error(normalizeError(error));
    return data;
  }
  const { data, error } = await sb.from('units').insert({ ...row, owner_id: user.id }).select().single();
  if (error) throw new Error(normalizeError(error));
  return data;
}

export async function listLectures(filters = {}) {
  const sb = getSupabase();
  let q = sb
    .from('lectures')
    .select('*, subjects(id,name_ar,name_en,color), chapters(id,title), units(id,title)')
    .eq('is_archived', false)
    .order('lecture_number', { ascending: true })
    .order('created_at', { ascending: false });
  if (filters.subjectId) q = q.eq('subject_id', filters.subjectId);
  if (filters.chapterId) q = q.eq('chapter_id', filters.chapterId);
  if (filters.unitId) q = q.eq('unit_id', filters.unitId);
  if (filters.workCategory) q = q.eq('work_category', filters.workCategory);
  if (filters.studyStatus) q = q.eq('study_status', filters.studyStatus);
  if (filters.examReadyOnly) q = q.eq('is_exam_ready', true);
  if (filters.search) q = q.ilike('title', `%${filters.search}%`);
  const { data, error } = await q;
  if (error) throw new Error(normalizeError(error));
  return data || [];
}

export async function saveLecture(payload, id = null) {
  const sb = getSupabase();
  const user = await getCurrentUser();
  const nowIso = new Date().toISOString();
  const row = {
    subject_id: payload.subject_id,
    chapter_id: payload.chapter_id || null,
    unit_id: payload.unit_id || null,
    title: payload.title?.trim(),
    lecture_number: Number(payload.lecture_number) || 1,
    description: payload.description?.trim() || null,
    work_category: payload.work_category === 'backlog' ? 'backlog' : 'new',
    release_date: payload.release_date || null,
    estimated_minutes: Number(payload.estimated_minutes) || 60,
    study_status: payload.study_status || 'not_started',
    explanation_done: Boolean(payload.explanation_done),
    assignment_done: Boolean(payload.assignment_done),
    revision_done: Boolean(payload.revision_done),
    notes: payload.notes?.trim() || null,
  };
  if (row.explanation_done) row.explanation_done_at = payload.explanation_done_at || nowIso;
  if (row.assignment_done) row.assignment_done_at = payload.assignment_done_at || nowIso;
  if (row.revision_done) row.revision_done_at = payload.revision_done_at || nowIso;
  if (row.explanation_done || row.assignment_done || row.revision_done) row.last_studied_at = nowIso;

  if (id) {
    const { data, error } = await sb.from('lectures').update(row).eq('id', id).select().single();
    if (error) throw new Error(normalizeError(error));
    return data;
  }
  const { data, error } = await sb.from('lectures').insert({ ...row, owner_id: user.id }).select().single();
  if (error) throw new Error(normalizeError(error));
  return data;
}

export async function toggleLectureCheck(lecture, field, value) {
  const sb = getSupabase();
  const nowIso = new Date().toISOString();
  const update = { [field]: value };
  if (value) {
    update[`${field}_at`] = nowIso;
    update.last_studied_at = nowIso;
  } else {
    update[`${field}_at`] = null;
  }
  // Suggest matching status (readiness trigger will upgrade to ready_for_exam automatically if conditions met)
  const exp = field === 'explanation_done' ? value : lecture.explanation_done;
  const asg = field === 'assignment_done' ? value : lecture.assignment_done;
  const rev = field === 'revision_done' ? value : lecture.revision_done;
  if (rev) update.study_status = 'reviewed';
  else if (asg) update.study_status = 'assignment_completed';
  else if (exp) update.study_status = 'explained';
  else update.study_status = 'not_started';

  const { data, error } = await sb.from('lectures').update(update).eq('id', lecture.id).select().single();
  if (error) throw new Error(normalizeError(error));
  return data;
}

export async function logStudySession(payload) {
  const sb = getSupabase();
  const user = await getCurrentUser();
  const { data, error } = await sb
    .from('study_sessions')
    .insert({
      owner_id: user.id,
      subject_id: payload.subject_id,
      lecture_id: payload.lecture_id,
      session_type: payload.session_type || 'explanation',
      work_category: payload.work_category || 'new',
      duration_minutes: Number(payload.duration_minutes) || 30,
      started_at: payload.started_at || new Date().toISOString(),
      completed_at: payload.completed_at || new Date().toISOString(),
      notes: payload.notes?.trim() || null,
    })
    .select()
    .single();
  if (error) throw new Error(normalizeError(error));
  return data;
}

export async function listStudyHistory(lectureId) {
  const sb = getSupabase();
  const [{ data: sessions }, { data: progress }] = await Promise.all([
    sb.from('study_sessions').select('*').eq('lecture_id', lectureId).order('started_at', { ascending: false }),
    sb.from('study_progress').select('*').eq('lecture_id', lectureId).order('recorded_at', { ascending: false }),
  ]);
  return { sessions: sessions || [], progress: progress || [] };
}

export async function listSchedule({ dateFrom = null, dateTo = null, workCategory = null } = {}) {
  const sb = getSupabase();
  let q = sb
    .from('study_schedule')
    .select('*, subjects(id,name_ar,color), lectures(id,title,is_exam_ready,explanation_done,assignment_done,revision_done)')
    .order('scheduled_date', { ascending: true })
    .order('start_time', { ascending: true });
  if (dateFrom) q = q.gte('scheduled_date', dateFrom);
  if (dateTo) q = q.lte('scheduled_date', dateTo);
  if (workCategory) q = q.eq('work_category', workCategory);
  const { data, error } = await q;
  if (error) throw new Error(normalizeError(error));
  return data || [];
}

export async function saveScheduleItem(payload, id = null) {
  const sb = getSupabase();
  const user = await getCurrentUser();
  const row = {
    subject_id: payload.subject_id || null,
    lecture_id: payload.lecture_id || null,
    item_type: payload.item_type || 'lecture',
    work_category: payload.work_category === 'backlog' ? 'backlog' : 'new',
    period_type: payload.period_type || 'daily',
    title: payload.title?.trim(),
    description: payload.description?.trim() || null,
    scheduled_date: payload.scheduled_date,
    start_time: payload.start_time || null,
    end_time: payload.end_time || null,
    duration_minutes: payload.duration_minutes ? Number(payload.duration_minutes) : 45,
    status: payload.status || 'scheduled',
    notes: payload.notes?.trim() || null,
  };
  if (row.status === 'completed') row.completed_at = new Date().toISOString();
  if (id) {
    const { data, error } = await sb.from('study_schedule').update(row).eq('id', id).select().single();
    if (error) throw new Error(normalizeError(error));
    return data;
  }
  const { data, error } = await sb.from('study_schedule').insert({ ...row, owner_id: user.id }).select().single();
  if (error) throw new Error(normalizeError(error));
  return data;
}
