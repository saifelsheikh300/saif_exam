/**
 * Saif Exam — General Settings, Profile, Completion Rules & Preferences
 */
import { mountShell } from '../components/shell.js';
import { toast } from '../components/ui.js';
import { getUserPreferences, getUserProfile } from '../auth/auth-service.js';
import { getSupabase } from '../api/supabase-client.js';
import { escapeHtml } from '../utils/dom.js';
import { setLang, applyTheme } from '../utils/i18n.js';

const shell = await mountShell({ activePage: 'settings', pageTitle: 'الإعدادات' });
if (!shell) throw new Error('Redirecting');
const root = shell.root;

const [profile, prefs] = await Promise.all([getUserProfile(), getUserPreferences()]);

root.innerHTML = `
  <div class="page-header animate-in">
    <div>
      <h1 class="page-title">الإعدادات وتفضيلات المنصة</h1>
      <p class="page-subtitle">تخصيص شروط جاهزية الامتحان، اللغة، الاتجاه، فترات المراجعة المتباعدة، والملف الشخصي.</p>
    </div>
  </div>

  <div class="grid grid-12">
    <form id="prof-form" class="card col-span-5">
      <h3 class="card-title mb-3">الملف الشخصي</h3>
      <div class="form-group"><label class="form-label">الاسم الكامل</label><input name="full_name" class="form-control" value="${escapeHtml(profile?.full_name || '')}" /></div>
      <div class="form-group"><label class="form-label">اسم العرض</label><input name="display_name" class="form-control" value="${escapeHtml(profile?.display_name || '')}" /></div>
      <div class="form-group"><label class="form-label">المرحلة الدراسية</label><input name="study_level" class="form-control" value="${escapeHtml(profile?.study_level || '')}" placeholder="مثال: الثانوية العامة" /></div>
      <button type="submit" class="btn btn-primary">حفظ الملف الشخصي</button>
    </form>

    <form id="pref-form" class="card col-span-7">
      <h3 class="card-title mb-3">قواعد الدراسة والامتحانات</h3>
      <div class="form-row">
        <div class="form-group"><label class="form-label">اللغة الافتراضية</label><select name="language" class="form-select"><option value="ar" ${prefs?.language !== 'en' ? 'selected' : ''}>العربية (RTL)</option><option value="en" ${prefs?.language === 'en' ? 'selected' : ''}>English (LTR)</option></select></div>
        <div class="form-group"><label class="form-label">المظهر</label><select name="theme" class="form-select"><option value="dark" ${prefs?.theme !== 'light' ? 'selected' : ''}>الوضع الداكن (Dark Navy)</option><option value="light" ${prefs?.theme === 'light' ? 'selected' : ''}>الوضع الفاتح</option></select></div>
      </div>

      <h4 class="text-sm font-bold mb-2">شروط اعتبار المحاضرة «جاهزة للامتحان»</h4>
      <div class="flex flex-col gap-2 mb-3">
        <label class="form-check"><input type="checkbox" name="require_explanation" ${prefs?.require_explanation !== false ? 'checked' : ''} /> اشتراط إتمام الشرح</label>
        <label class="form-check"><input type="checkbox" name="require_assignment" ${prefs?.require_assignment !== false ? 'checked' : ''} /> اشتراط حل الواجب</label>
        <label class="form-check"><input type="checkbox" name="require_revision" ${prefs?.require_revision ? 'checked' : ''} /> اشتراط إتمام المراجعة</label>
      </div>

      <div class="form-row">
        <div class="form-group"><label class="form-label">المدة الافتراضية للامتحان (دقيقة)</label><input name="default_exam_duration_minutes" type="number" min="5" max="300" class="form-control" value="${prefs?.default_exam_duration_minutes || 30}" /></div>
        <div class="form-group"><label class="form-label">فترات المراجعة المتباعدة (أيام)</label><input name="spaced_intervals" class="form-control" dir="ltr" value="${escapeHtml((prefs?.spaced_intervals_days || [1, 3, 7, 14, 30]).join(','))}" /></div>
      </div>

      <div class="flex flex-col gap-2 mb-3">
        <label class="form-check"><input type="checkbox" name="auto_publish_exams" ${prefs?.auto_publish_exams ? 'checked' : ''} /> نشر الامتحانات المولدة تلقائياً دون مراجعة مسبقة</label>
      </div>
      <button type="submit" class="btn btn-primary">حفظ التفضيلات</button>
    </form>
  </div>
`;

document.getElementById('prof-form').onsubmit = async (e) => {
  e.preventDefault();
  const fd = new FormData(e.currentTarget);
  const { error } = await getSupabase().from('profiles').update(Object.fromEntries(fd.entries())).eq('id', shell.user.id);
  if (error) return toast(error.message, 'error');
  toast('تم تحديث الملف الشخصي.', 'success');
};

document.getElementById('pref-form').onsubmit = async (e) => {
  e.preventDefault();
  const f = e.currentTarget;
  const intervals = f.spaced_intervals.value.split(',').map((n) => parseInt(n.trim(), 10)).filter((n) => n > 0);
  const lang = f.language.value;
  const theme = f.theme.value;
  const { error } = await getSupabase().from('user_preferences').update({
    language: lang,
    direction: lang === 'ar' ? 'rtl' : 'ltr',
    theme,
    require_explanation: f.require_explanation.checked,
    require_assignment: f.require_assignment.checked,
    require_revision: f.require_revision.checked,
    default_exam_duration_minutes: Number(f.default_exam_duration_minutes.value) || 30,
    spaced_intervals_days: intervals.length ? intervals : [1, 3, 7, 14, 30],
    auto_publish_exams: f.auto_publish_exams.checked,
  }).eq('owner_id', shell.user.id);
  if (error) return toast(error.message, 'error');
  setLang(lang);
  applyTheme(theme);
  toast('تم حفظ التفضيلات بنجاح.', 'success');
  setTimeout(() => window.location.reload(), 500);
};
