/**
 * Saif Exam — Date, Number, Duration & Label Formatters
 */
import { getLang } from './i18n.js';

export function formatDate(iso, withTime = false) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const locale = getLang() === 'ar' ? 'ar-EG' : 'en-US';
  const opts = withTime
    ? { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }
    : { year: 'numeric', month: 'short', day: 'numeric' };
  return new Intl.DateTimeFormat(locale, opts).format(d);
}

export function todayISO() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function formatDurationMinutes(mins) {
  if (!mins && mins !== 0) return '—';
  const h = Math.floor(mins / 60);
  const m = Math.round(mins % 60);
  if (getLang() === 'en') {
    if (h > 0 && m > 0) return `${h}h ${m}m`;
    if (h > 0) return `${h}h`;
    return `${m}m`;
  }
  if (h > 0 && m > 0) return `${h} س ${m} د`;
  if (h > 0) return `${h} ساعة`;
  return `${m} دقيقة`;
}

export function formatTimer(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

export function formatBytes(bytes) {
  if (!bytes && bytes !== 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatPct(val) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '0%';
  return `${Number(val).toFixed(1).replace(/\.0$/, '')}%`;
}

export const STUDY_STATUS_LABELS = {
  not_started: { ar: 'لم تبدأ', en: 'Not Started', badge: 'badge-muted' },
  in_progress: { ar: 'قيد الدراسة', en: 'In Progress', badge: 'badge-blue' },
  explained: { ar: 'تم الشرح', en: 'Explained', badge: 'badge-info' },
  assignment_completed: { ar: 'تم حل الواجب', en: 'Assignment Done', badge: 'badge-purple' },
  reviewed: { ar: 'تمت المراجعة', en: 'Reviewed', badge: 'badge-warning' },
  ready_for_exam: { ar: 'جاهزة للامتحان', en: 'Exam Ready', badge: 'badge-success' },
  examined: { ar: 'تم الامتحان', en: 'Examined', badge: 'badge-success' },
};

export const EXAM_CATEGORY_LABELS = {
  daily: { ar: 'اختبار يومي', en: 'Daily Test' },
  lecture: { ar: 'اختبار محاضرة', en: 'Lecture Test' },
  chapter: { ar: 'اختبار فصل', en: 'Chapter Test' },
  unit: { ar: 'اختبار وحدة', en: 'Unit Test' },
  weekly: { ar: 'امتحان أسبوعي', en: 'Weekly Exam' },
  monthly: { ar: 'امتحان شهري', en: 'Monthly Exam' },
  comprehensive: { ar: 'امتحان شامل', en: 'Comprehensive' },
  weakness: { ar: 'علاج نقاط الضعف', en: 'Weakness Focus' },
  revision: { ar: 'امتحان مراجعة', en: 'Revision Exam' },
  custom: { ar: 'امتحان مخصص', en: 'Custom Exam' },
};

export const EXAM_STATUS_LABELS = {
  draft: { ar: 'مسودة', en: 'Draft', badge: 'badge-muted' },
  ready: { ar: 'جاهز', en: 'Ready', badge: 'badge-blue' },
  scheduled: { ar: 'مجدول', en: 'Scheduled', badge: 'badge-purple' },
  in_progress: { ar: 'قيد الحل', en: 'In Progress', badge: 'badge-warning' },
  submitted: { ar: 'تم التسليم', en: 'Submitted', badge: 'badge-blue' },
  grading: { ar: 'قيد التصحيح', en: 'Grading', badge: 'badge-warning' },
  graded: { ar: 'تم التصحيح', en: 'Graded', badge: 'badge-success' },
  cancelled: { ar: 'ملغى', en: 'Cancelled', badge: 'badge-error' },
};

export const QUESTION_TYPE_LABELS = {
  mcq: { ar: 'اختيار من متعدد', en: 'Multiple Choice' },
  true_false: { ar: 'صح أو خطأ', en: 'True / False' },
  fill_blank: { ar: 'أكمل الفراغ', en: 'Fill in the Blanks' },
  short_answer: { ar: 'إجابة قصيرة', en: 'Short Answer' },
  long_answer: { ar: 'إجابة طويلة', en: 'Long Answer' },
  essay: { ar: 'سؤال مقالي', en: 'Essay' },
  matching: { ar: 'توصيل', en: 'Matching' },
  ordering: { ar: 'ترتيب', en: 'Ordering' },
  math_problem: { ar: 'مسألة رياضيات', en: 'Math Problem' },
  physics_calculation: { ar: 'مسألة فيزياء', en: 'Physics Calculation' },
  chemistry_calculation: { ar: 'مسألة كيمياء', en: 'Chemistry Calculation' },
  translation: { ar: 'ترجمة', en: 'Translation' },
  grammar: { ar: 'قواعد / نحو', en: 'Grammar' },
  reading_comprehension: { ar: 'فهم مقروء', en: 'Reading Comprehension' },
  diagram_based: { ar: 'مبني على رسم', en: 'Diagram-Based' },
  image_based: { ar: 'مبني على صورة', en: 'Image-Based' },
};

export const DIFFICULTY_LABELS = {
  easy: { ar: 'سهل', en: 'Easy', badge: 'badge-success' },
  medium: { ar: 'متوسط', en: 'Medium', badge: 'badge-blue' },
  hard: { ar: 'صعب', en: 'Hard', badge: 'badge-warning' },
  expert: { ar: 'متقدم', en: 'Expert', badge: 'badge-error' },
};

export const MISTAKE_CATEGORY_LABELS = {
  conceptual: { ar: 'سوء فهم مفاهيمي', en: 'Conceptual' },
  forgotten: { ar: 'معلومة منسية', en: 'Forgotten' },
  calculation: { ar: 'خطأ حسابي', en: 'Calculation' },
  misreading: { ar: 'عدم قراءة السؤال بدقة', en: 'Misreading' },
  wrong_formula: { ar: 'اختيار قانون خاطئ', en: 'Wrong Formula' },
  terminology: { ar: 'ضعف مصطلحات', en: 'Terminology' },
  incomplete: { ar: 'إجابة غير مكتملة', en: 'Incomplete' },
  guessing: { ar: 'تخمين', en: 'Guessing' },
  other: { ar: 'أخرى', en: 'Other' },
};

export function labelOf(map, key) {
  const entry = map?.[key];
  if (!entry) return key || '—';
  return getLang() === 'en' ? entry.en : entry.ar;
}
