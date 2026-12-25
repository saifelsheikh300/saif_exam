// Loads the signed-in member's real rows and shapes them for the design screens.
// Read-only: no rows are created or changed here. No sample or fallback data.
import { getSupabase } from './supa.js';

const TODAY = () => new Date().toISOString().slice(0, 10);
const byDate = (v) => (v ? String(v).slice(0, 10) : '');
const hhmm = (v) => (v ? String(v).slice(0, 5) : '');
const asText = (v) => (v == null ? '' : typeof v === 'string' ? v : JSON.stringify(v));
const pickEnum = (map, v, fallback = '') => map[v] ?? (v ? String(v) : fallback);

const MAP = {
  exam: { draft: 'مسودة', ready: 'منشور', scheduled: 'مجدول', in_progress: 'جاري', submitted: 'مُسلَّم', grading: 'قيد التصحيح', graded: 'مصحح', cancelled: 'ملغي' },
  how: { manual: 'يدوي', automatic: 'ذكاء اصطناعي', personalized: 'ذكاء اصطناعي', imported: 'مستورد' },
  qtype: { mcq: 'اختيار من متعدد', true_false: 'صح أو خطأ', fill_blank: 'ملء فراغ', short_answer: 'إجابة قصيرة', long_answer: 'إجابة طويلة', essay: 'مقالي', matching: 'توصيل', ordering: 'ترتيب', math_problem: 'مسألة رياضية', physics_calculation: 'حساب فيزيائي' },
  level: { easy: 'سهل', medium: 'متوسط', hard: 'صعب', expert: 'خبير' },
  valid: { draft: 'مسودة', valid: 'صالح', needs_review: 'يحتاج مراجعة', invalid: 'غير صالح', archived: 'مؤرشف' },
  sched: { scheduled: 'مجدول', in_progress: 'جاري', completed: 'مكتمل', missed: 'فائت', rescheduled: 'معاد جدولته', cancelled: 'ملغي' },
  item: { lecture: 'محاضرة', assignment: 'واجب', revision: 'مراجعة', exam: 'امتحان', custom: 'مهمة مخصصة' },
  appr: { pending: 'قيد المراجعة', approved: 'معتمد للامتحان', rejected: 'مرفوض', outdated: 'قديم' },
  proc: { uploaded: 'تم الرفع', processing: 'جاري الاستخراج', extracted: 'تم الاستخراج', partial: 'استخراج جزئي', needs_ocr: 'يحتاج OCR أو مراجعة نص', failed: 'فشل الاستخراج' },
  mistake: { open: 'مفتوح', reviewing: 'قيد المراجعة', mastered: 'تم إتقانه' },
  conn: { connected: 'متصل ✓', error: 'خطأ في الاتصال', unconfigured: 'غير مهيأ', assisted_only: 'يدوي فقط', checking: 'جاري الفحص' },
};

export async function loadAll(session) {
  const sb = getSupabase();
  const uid = session.user.id;
  const today = TODAY();
  const q = (p) => p.then((r) => {
    if (r.error) throw new Error('load-failed');
    return r.data || [];
  });

  const [profile, subjects, chapters, units, lectures, schedule, sources, exams, questions, attempts, mistakes, reviews, providers, prompts] = await Promise.all([
    q(sb.from('profiles').select('id,full_name,display_name,study_level').eq('id', uid).limit(1)),
    q(sb.from('subjects').select('*').eq('is_archived', false).order('display_order')),
    q(sb.from('chapters').select('*').eq('is_archived', false).order('chapter_number')),
    q(sb.from('units').select('*').eq('is_archived', false).order('unit_number')),
    q(sb.from('lectures').select('*, subjects(name_ar,name_en,color), chapters(title), units(title)').eq('is_archived', false).order('lecture_number')),
    q(sb.from('study_schedule').select('*, subjects(name_ar,color)').order('scheduled_date').order('start_time')),
    q(sb.from('lecture_sources').select('*, subjects(name_ar), lectures(title), current_version:source_versions!fk_lecture_sources_current_version(*)').eq('is_active', true).order('created_at', { ascending: false })),
    q(sb.from('exams').select('*, subjects(name_ar,color), exam_attempts(id,status,percentage,submitted_at)').order('created_at', { ascending: false }).limit(40)),
    q(sb.from('questions').select('*, subjects(name_ar), lectures(title), question_options(option_key,option_text,display_order), question_sources(id)').order('created_at', { ascending: false }).limit(100)),
    q(sb.from('exam_attempts').select('id,exam_id,status,total_score,max_score,percentage,time_spent_seconds,submitted_at,exams(title,subjects(name_ar))').in('status', ['submitted', 'grading', 'graded']).order('submitted_at', { ascending: false }).limit(40)),
    q(sb.from('mistakes').select('*, subjects(name_ar), lectures(title)').order('repeat_count', { ascending: false }).limit(40)),
    q(sb.from('review_sessions').select('*, subjects(name_ar), lectures(title)').eq('status', 'pending').order('scheduled_date').limit(8)),
    // Provider keys are never selected: secret_env_name and key columns stay out of the query.
    q(sb.from('ai_providers').select('id,name,provider_type,connection_status,is_default,priority,is_active,ai_models(id,model_id,display_name,is_active)').order('priority')),
    q(sb.from('prompt_templates').select('id,name,slug,category,description,is_active,active_version_id,versions:prompt_versions!prompt_versions_template_id_fkey(id,version_number,system_instruction,user_template)').order('name')),
  ]);

  const me = profile[0] || {};
  const user = {
    name: me.display_name || me.full_name || session.user.email?.split('@')[0] || '',
    full: me.full_name || session.user.user_metadata?.full_name || session.user.email || '',
    mail: session.user.email || '',
    stage: me.study_level || '',
  };

  const subs = subjects.map((s) => ({
    id: s.id, ar: s.name_ar, en: s.name_en || '', code: s.code || '', color: s.color || '#438CE8', desc: s.description || '', arch: false,
    chapters: chapters.filter((c) => c.subject_id === s.id).map((c) => ({
      id: c.id, n: c.chapter_number, t: c.title, desc: c.description || '',
      units: units.filter((u) => u.chapter_id === c.id).map((u) => u.title),
    })),
  }));

  const lec = lectures.map((l) => ({
    id: l.id, n: l.lecture_number, t: l.title, s: l.subjects?.name_ar || '', ch: l.chapters?.title || '—',
    cat: l.work_category === 'backlog' ? 'تراكمات' : 'جديد', date: byDate(l.release_date || l.created_at),
    dur: l.estimated_minutes || 0, ex: l.explanation_done ? 1 : 0, hw: l.assignment_done ? 1 : 0, rv: l.revision_done ? 1 : 0,
    status: l.study_status, log: [], ses: [],
  }));

  const acts = schedule.map((a) => ({
    id: a.id, t: a.title, d: byDate(a.scheduled_date), h: hhmm(a.start_time), s: a.subjects?.name_ar || '—',
    cat: a.work_category === 'backlog' ? 'تراكمات' : 'جديد', type: pickEnum(MAP.item, a.item_type),
    dur: a.duration_minutes || 0, st: pickEnum(MAP.sched, a.status),
  }));

  const srcs = sources.map((s) => {
    const v = s.current_version || {};
    return {
      id: s.id, versionId: v.id, t: s.title, s: s.subjects?.name_ar || '—', l: s.lectures?.title || '—',
      type: String(s.source_type || '').toUpperCase(), v: v.version_number || 1,
      appr: pickEnum(MAP.appr, s.approval_status), proc: pickEnum(MAP.proc, s.processing_status),
      size: v.file_size_bytes ? `${(v.file_size_bytes / 1048576).toFixed(1)} م.ب` : '—',
      d: byDate(s.created_at), text: v.extracted_text || '',
    };
  });

  const exs = exams.map((e) => {
    const att = (e.exam_attempts || []).filter((a) => a.percentage != null).sort((a, b) => String(b.submitted_at).localeCompare(String(a.submitted_at)));
    return {
      id: e.id, t: e.title, s: e.subjects?.name_ar || '—', cat: e.category || '—', how: pickEnum(MAP.how, e.generation_mode),
      st: pickEnum(MAP.exam, e.status), dur: e.duration_minutes || 0, d: byDate(e.created_at),
      last: att.length ? `${Math.round(att[0].percentage)}%` : '',
    };
  });

  const qs = questions.map((x) => ({
    id: x.id, s: x.subjects?.name_ar || '—', type: pickEnum(MAP.qtype, x.question_type), lv: pickEnum(MAP.level, x.difficulty),
    m: x.marks || 0, q: x.question_text || '', o: (x.question_options || []).sort((a, b) => (a.display_order || 0) - (b.display_order || 0)).map((o) => o.option_text),
    a: '', topic: x.topic || '', why: '', valid: pickEnum(MAP.valid, x.validation_status), src: (x.question_sources || []).length, lec: x.lectures?.title || '—',
  }));

  const res = attempts.map((a) => ({
    id: a.id, t: a.exams?.title || '—', s: a.exams?.subjects?.name_ar || '—', score: Number(a.total_score) || 0, max: Number(a.max_score) || 0,
    pct: a.percentage != null ? Math.round(a.percentage) : null,
    time: a.time_spent_seconds ? `${Math.round(a.time_spent_seconds / 60)} دقيقة` : '—', d: byDate(a.submitted_at),
  }));

  const mis = mistakes.map((m) => ({
    id: m.id, s: m.subjects?.name_ar || '—', why: m.category || '—', n: m.repeat_count || 1, st: pickEnum(MAP.mistake, m.review_status),
    q: m.question_snapshot || m.topic || '—', mine: asText(m.student_answer), right: asText(m.correct_answer),
    ex: m.explanation_snapshot || '', next: byDate(m.next_review_at), lec: m.lectures?.title || '—',
  }));

  const revs = reviews.map((r) => ({
    id: r.id, t: r.lectures?.title || 'مراجعة', s: r.subjects?.name_ar || '—', d: byDate(r.scheduled_date), gap: r.interval_days || 1, st: 'معلقة',
  }));

  const provs = providers.map((p) => ({
    id: p.id, n: p.name, type: p.provider_type, st: pickEnum(MAP.conn, p.connection_status), def: p.is_default ? 1 : 0,
    models: (p.ai_models || []).filter((m) => m.is_active !== false).map((m) => m.display_name || m.model_id),
  }));

  const prs = prompts.map((p) => {
    const versions = p.versions || [];
    const active = versions.find((v) => v.id === p.active_version_id) || versions.sort((a, b) => b.version_number - a.version_number)[0] || {};
    return {
      id: p.id, n: p.name, cat: p.category, v: active.version_number || 1, on: p.is_active ? 1 : 0, d: p.description || '',
      sys: active.system_instruction || '', user: active.user_template || '',
    };
  });

  const today0 = today;
  const notes = [];
  if (revs.some((r) => r.d && r.d <= today0)) notes.push({ t: 'عندك مراجعة مستحقة النهارده', r: 0 });
  if (mis.some((m) => m.next && m.next <= today0 && m.st !== 'تم إتقانه')) notes.push({ t: 'عندك خطأ مستحق للمراجعة النهارده', r: 0 });

  return {
    user, subjects: subs, lectures: lec, activities: acts, sources: srcs, exams: exs, questions: qs,
    results: res, mistakes: mis, reviews: revs, providers: provs, prompts: prs, notes,
  };
}
