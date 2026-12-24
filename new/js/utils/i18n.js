/**
 * Saif Exam — Arabic (RTL) / English (LTR) Localization Helper
 */
const STORAGE_KEY = 'saif_exam_lang';

export const DICT = {
  ar: {
    brandTag: 'منصة الامتحانات والتعلم الذكية',
    searchPlaceholder: 'ابحث في المواد، المحاضرات، الامتحانات...',
    navOverview: 'نظرة عامة',
    navDashboard: 'لوحة التحكم',
    navAcademic: 'المسار الأكاديمي',
    navSubjects: 'المواد والفصول',
    navLectures: 'المحاضرات والتقدم',
    navScheduler: 'جدول المذاكرة',
    navLibrary: 'مكتبة المصادر',
    navAiExams: 'الذكاء والامتحانات',
    navExamFactory: 'مصنع الامتحانات',
    navQuestionBank: 'بنك الأسئلة',
    navAiHub: 'مركز الذكاء الاصطناعي',
    navPromptStudio: 'استوديو الأوامر',
    navProgress: 'النتائج والتحليل',
    navReviewCenter: 'مركز المراجعة',
    navMistakeBank: 'بنك الأخطاء',
    navAnalytics: 'تحليلات الأداء',
    navSettings: 'الإعدادات',
    logout: 'تسجيل الخروج',
    loading: 'جارٍ التحميل...',
    save: 'حفظ',
    cancel: 'إلغاء',
    delete: 'حذف',
    edit: 'تعديل',
    add: 'إضافة',
    close: 'إغلاق',
    confirm: 'تأكيد',
    noNotifications: 'لا توجد إشعارات جديدة.',
    markAllRead: 'تحديد الكل كمقروء',
    langSwitch: 'EN',
  },
  en: {
    brandTag: 'AI Exam & Learning Platform',
    searchPlaceholder: 'Search subjects, lectures, exams...',
    navOverview: 'Overview',
    navDashboard: 'Dashboard',
    navAcademic: 'Academic',
    navSubjects: 'Subjects & Chapters',
    navLectures: 'Lectures & Progress',
    navScheduler: 'Study Scheduler',
    navLibrary: 'Source Library',
    navAiExams: 'AI & Examinations',
    navExamFactory: 'Exam Factory',
    navQuestionBank: 'Question Bank',
    navAiHub: 'AI Hub',
    navPromptStudio: 'Prompt Studio',
    navProgress: 'Results & Insights',
    navReviewCenter: 'Review Center',
    navMistakeBank: 'Mistake Bank',
    navAnalytics: 'Performance Analytics',
    navSettings: 'Settings',
    logout: 'Sign Out',
    loading: 'Loading...',
    save: 'Save',
    cancel: 'Cancel',
    delete: 'Delete',
    edit: 'Edit',
    add: 'Add',
    close: 'Close',
    confirm: 'Confirm',
    noNotifications: 'No new notifications.',
    markAllRead: 'Mark all read',
    langSwitch: 'عربي',
  },
};

export function getLang() {
  return localStorage.getItem(STORAGE_KEY) === 'en' ? 'en' : 'ar';
}

export function setLang(lang) {
  const clean = lang === 'en' ? 'en' : 'ar';
  localStorage.setItem(STORAGE_KEY, clean);
  applyDocumentDirection(clean);
  return clean;
}

export function applyDocumentDirection(lang = getLang()) {
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
}

export function t(key) {
  const lang = getLang();
  return DICT[lang]?.[key] || DICT.ar[key] || key;
}

const THEME_KEY = 'saif_exam_theme_pref';
const DARK_QUERY = '(prefers-color-scheme: dark)';

/* Returns 'light', 'dark' or 'system' (no explicit choice yet). */
export function getThemePref() {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === 'light' || v === 'dark' ? v : 'system';
  } catch {
    return 'system';
  }
}

/* The mode actually shown: an explicit choice wins, otherwise the system setting. */
export function resolveTheme(pref = getThemePref()) {
  if (pref === 'light' || pref === 'dark') return pref;
  return window.matchMedia && window.matchMedia(DARK_QUERY).matches ? 'dark' : 'light';
}

/*
 * applyTheme()            -> show the resolved theme, store nothing.
 * applyTheme('dark')      -> store an explicit choice and show it.
 * applyTheme('system')    -> clear the explicit choice and follow the system.
 */
export function applyTheme(theme) {
  if (theme === 'light' || theme === 'dark' || theme === 'system') {
    try {
      if (theme === 'system') localStorage.removeItem(THEME_KEY);
      else localStorage.setItem(THEME_KEY, theme);
    } catch {
      /* storage blocked: the theme still applies for this page */
    }
  }
  const resolved = resolveTheme();
  document.documentElement.setAttribute('data-theme', resolved);
  return resolved;
}
