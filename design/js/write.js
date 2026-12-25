// Real writes for the design page. Each function writes the signed-in member's own rows through the
// Supabase client. Ownership is set from the session user; row access is limited by the database rules.
// Only the actions listed here are wired. Every other control on the page stays hidden.
import { getSupabase, getSession, friendlyError } from './supa.js';

const nowIso = () => new Date().toISOString();
const clean = (v) => (typeof v === 'string' ? v.trim() : v);
const orNull = (v) => {
  const c = clean(v);
  return c === '' || c == null ? null : c;
};

async function me() {
  const s = await getSession();
  if (!s) throw new Error('signed-out');
  return s.user.id;
}

function ok(res) {
  if (res.error) throw new Error(friendlyError(res.error));
  return res.data;
}

// Subjects

export async function saveSubject({ id = null, ar, en, code, color, desc, order }) {
  const sb = getSupabase();
  const c = clean(code);
  const row = {
    name_ar: clean(ar),
    name_en: orNull(en),
    code: c ? c.toUpperCase() : null,
    color: color || '#438CE8',
    description: orNull(desc),
    display_order: Number(order) || 0,
  };
  if (id) return ok(await sb.from('subjects').update(row).eq('id', id).select().single());
  return ok(await sb.from('subjects').insert({ ...row, owner_id: await me(), is_active: true, is_archived: false }).select().single());
}

export async function setSubjectArchived(id, archived) {
  ok(await getSupabase().from('subjects').update({ is_archived: !!archived }).eq('id', id));
}

// Lectures. Chapter and unit links are not written from this form yet.

const STATUS = (ex, hw, rv) => (rv ? 'reviewed' : hw ? 'assignment_completed' : ex ? 'explained' : 'not_started');

export async function saveLecture({ id = null, subject_id, title, lecture_number, work_category, release_date, estimated_minutes, notes, ex = 0, hw = 0, rv = 0, prev = { ex: 0, hw: 0, rv: 0 } }) {
  const t = nowIso();
  const e = !!ex, h = !!hw, r = !!rv;
  const row = {
    subject_id,
    title: clean(title),
    lecture_number: Number(lecture_number) || 1,
    work_category: work_category === 'backlog' ? 'backlog' : 'new',
    release_date: release_date || null,
    estimated_minutes: Number(estimated_minutes) || 60,
    notes: orNull(notes),
    explanation_done: e,
    assignment_done: h,
    revision_done: r,
    study_status: STATUS(e, h, r),
  };
  if (e) row.explanation_done_at = !prev.ex || !id ? t : undefined;
  if (h) row.assignment_done_at = !prev.hw || !id ? t : undefined;
  if (r) row.revision_done_at = !prev.rv || !id ? t : undefined;
  if (e || h || r) row.last_studied_at = t;
  Object.keys(row).forEach((k) => row[k] === undefined && delete row[k]);
  const sb = getSupabase();
  if (id) return ok(await sb.from('lectures').update(row).eq('id', id).select().single());
  return ok(await sb.from('lectures').insert({ ...row, owner_id: await me() }).select().single());
}

const FIELD = { ex: 'explanation', hw: 'assignment', rv: 'revision' };

export async function setLectureCheck(lecture, key, value) {
  const f = FIELD[key];
  if (!f) throw new Error('bad-field');
  const v = { ex: !!lecture.ex, hw: !!lecture.hw, rv: !!lecture.rv, [key]: !!value };
  const t = nowIso();
  const update = {
    explanation_done: v.ex,
    assignment_done: v.hw,
    revision_done: v.rv,
    [`${f}_done_at`]: value ? t : null,
    study_status: STATUS(v.ex, v.hw, v.rv),
  };
  if (value) update.last_studied_at = t;
  return ok(await getSupabase().from('lectures').update(update).eq('id', lecture.id).select().single());
}

// Study schedule (the scheduler screen)

const ITEM = { 'محاضرة': 'lecture', 'واجب': 'assignment', 'مراجعة': 'revision', 'امتحان': 'exam', 'مهمة مخصصة': 'custom' };
const SCHED = { 'مجدول': 'scheduled', 'مكتمل': 'completed', 'معاد جدولته': 'rescheduled', 'فائت': 'missed' };

export async function saveActivity({ id = null, subject_id = null, t, type, cat, d, h, dur, st }) {
  const row = {
    subject_id: subject_id || null,
    item_type: ITEM[type] || 'custom',
    work_category: cat === 'تراكمات' ? 'backlog' : 'new',
    period_type: 'daily',
    title: clean(t),
    scheduled_date: d,
    start_time: h || null,
    duration_minutes: Number(dur) || 45,
    status: SCHED[st] || 'scheduled',
  };
  if (row.status === 'completed') row.completed_at = nowIso();
  const sb = getSupabase();
  if (id) return ok(await sb.from('study_schedule').update(row).eq('id', id).select().single());
  return ok(await sb.from('study_schedule').insert({ ...row, owner_id: await me() }).select().single());
}

export async function markActivityDone(id) {
  ok(await getSupabase().from('study_schedule').update({ status: 'completed', completed_at: nowIso() }).eq('id', id));
}

// Mistake bank and review rating. days: 7 = remembered, 3 = partly, 1 = forgot.

export async function rateMistake(mistake, days) {
  const update = {
    review_status: days === 7 ? 'mastered' : 'reviewing',
    next_review_at: new Date(Date.now() + days * 864e5).toISOString(),
  };
  if (days === 1) update.repeat_count = (Number(mistake.n) || 1) + 1;
  ok(await getSupabase().from('mistakes').update(update).eq('id', mistake.id));
}

// Profile (settings screen)

export async function saveProfile({ full, name, stage }) {
  const id = await me();
  const res = await getSupabase()
    .from('profiles')
    .update({ full_name: orNull(full), display_name: orNull(name), study_level: orNull(stage) })
    .eq('id', id)
    .select();
  if (res.error) throw new Error(friendlyError(res.error));
  if (!res.data || !res.data.length) throw new Error('لم نلق ملفك الشخصي. سجل خروج وادخل تاني.');
}

// Prompt templates: turn a template on or off (versions are not edited here).

export async function setPromptActive(id, active) {
  ok(await getSupabase().from('prompt_templates').update({ is_active: !!active }).eq('id', id));
}
