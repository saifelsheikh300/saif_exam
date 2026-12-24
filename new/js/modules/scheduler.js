/**
 * Saif Exam — Study Scheduler (Daily / Weekly / Monthly, New vs Backlog)
 */
import { mountShell } from '../components/shell.js';
import { openModal, toast, confirmDialog, emptyStateHtml } from '../components/ui.js';
import { listSubjects, listLectures, listSchedule, saveScheduleItem } from '../services/academic-service.js';
import { getSupabase } from '../api/supabase-client.js';
import { escapeHtml } from '../utils/dom.js';
import { todayISO, formatDate } from '../utils/format.js';

const shell = await mountShell({ activePage: 'scheduler', pageTitle: 'جدول المذاكرة' });
if (!shell) throw new Error('Redirecting');
const root = shell.root;

let subjects = [];
let lectures = [];
let items = [];
let viewTab = 'all';

async function refresh() {
  try {
    [subjects, lectures, items] = await Promise.all([
      listSubjects(),
      listLectures(),
      listSchedule(),
    ]);
    render();
  } catch (err) {
    root.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
  }
}

function render() {
  const filtered = items.filter((it) => {
    if (viewTab === 'new') return it.work_category === 'new';
    if (viewTab === 'backlog') return it.work_category === 'backlog';
    if (viewTab === 'exams') return it.item_type === 'exam';
    if (viewTab === 'today') return it.scheduled_date === todayISO();
    return true;
  });

  const missedCount = items.filter((i) => i.status === 'missed' || (i.status === 'scheduled' && i.scheduled_date < todayISO())).length;

  root.innerHTML = `
    <div class="page-header animate-in">
      <div>
        <h1 class="page-title">جدول المذاكرة والخطط الزمنية</h1>
        <p class="page-subtitle">الجدول لا يفترض أن المحاضرة قد دُرست تلقائياً — يُتحقق من سجلات الإنجاز الفعلية عند توليد أي امتحان.</p>
      </div>
      <div class="page-actions">
        <a href="exam-factory.html" class="btn btn-secondary">توليد امتحان الفترة</a>
        <button class="btn btn-primary" id="btn-add-task">+ إضافة نشاط</button>
      </div>
    </div>

    ${missedCount ? `<div class="alert alert-warning mb-3">يوجد <strong>${missedCount}</strong> نشاط مجدول بتاريخ سابق لم يُستكمل بعد. يمكنك إعادة جدولته أو تحديده كمكتمل.</div>` : ''}

    <div class="tabs">
      ${[
        ['all', `الكل (${items.length})`],
        ['today', 'اليوم'],
        ['new', 'محاضرات جديدة'],
        ['backlog', 'التراكمات (Backlog)'],
        ['exams', 'الامتحانات المجدولة'],
      ].map(([k, lbl]) => `<button class="tab-btn ${viewTab === k ? 'active' : ''}" data-tab="${k}">${lbl}</button>`).join('')}
    </div>

    <div class="card">
      ${filtered.length ? `
        <div class="mini-list">
          ${filtered.map((it) => {
            const isOverdue = it.status === 'scheduled' && it.scheduled_date < todayISO();
            return `
              <div class="mini-list-item" style="${isOverdue ? 'border-color:rgba(245,158,11,0.45)' : ''}">
                <div class="flex items-center gap-3">
                  <span class="subject-dot" style="background:${escapeHtml(it.subjects?.color || '#438CE8')}"></span>
                  <div>
                    <div class="font-semibold text-sm">${escapeHtml(it.title)}</div>
                    <div class="text-xs text-muted">
                      ${formatDate(it.scheduled_date)} ${it.start_time ? '• ' + it.start_time.slice(0, 5) : ''}
                      • ${escapeHtml(it.subjects?.name_ar || 'عام')}
                      • ${it.work_category === 'backlog' ? 'تراكمات' : 'جديد'}
                      • ${it.duration_minutes || 45} د
                    </div>
                  </div>
                </div>
                <div class="flex items-center gap-2">
                  <span class="badge ${it.status === 'completed' ? 'badge-success' : isOverdue ? 'badge-warning' : 'badge-blue'}">${it.status === 'completed' ? 'مكتمل' : isOverdue ? 'متأخر' : it.status === 'rescheduled' ? 'معاد جدولته' : 'مجدول'}</span>
                  ${it.status !== 'completed' ? `<button class="btn btn-success btn-sm" data-complete="${it.id}">تم ✓</button>` : ''}
                  <button class="btn btn-ghost btn-sm" data-edit="${it.id}">تعديل</button>
                  <button class="btn btn-danger btn-sm" data-del="${it.id}">حذف</button>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      ` : emptyStateHtml({ icon: 'inbox', title: 'لا توجد أنشطة مجدولة', message: 'أضف أنشطة يومية أو أسبوعية أو شهرية ومهام المراجعة والامتحانات.', actionHtml: '<button class="btn btn-primary btn-sm" id="btn-empty-task">+ إضافة نشاط</button>' })}
    </div>
  `;

  document.getElementById('btn-add-task').onclick = () => openTaskModal();
  document.getElementById('btn-empty-task')?.addEventListener('click', () => openTaskModal());
  root.querySelectorAll('[data-tab]').forEach((b) => b.onclick = () => { viewTab = b.dataset.tab; render(); });
  root.querySelectorAll('[data-complete]').forEach((b) => b.onclick = async () => {
    const it = items.find((x) => x.id === b.dataset.complete);
    await saveScheduleItem({ ...it, status: 'completed' }, it.id);
    toast('تم تحديد النشاط كمكتمل.', 'success');
    refresh();
  });
  root.querySelectorAll('[data-edit]').forEach((b) => b.onclick = () => openTaskModal(items.find((x) => x.id === b.dataset.edit)));
  root.querySelectorAll('[data-del]').forEach((b) => b.onclick = async () => {
    if (await confirmDialog({ message: 'حذف هذا النشاط من الجدول؟', danger: true })) {
      await getSupabase().from('study_schedule').delete().eq('id', b.dataset.del);
      toast('تم الحذف.', 'success');
      refresh();
    }
  });
}

function openTaskModal(item = null) {
  const { el, close } = openModal({
    title: item ? 'تعديل نشاط مجدول' : 'إضافة نشاط للجدول',
    bodyHtml: `
      <form id="sch-form">
        <div class="form-group">
          <label class="form-label">عنوان النشاط *</label>
          <input name="title" class="form-control" value="${escapeHtml(item?.title || '')}" required placeholder="مثال: مذاكرة المحاضرة 3 كيمياء عضوية" />
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">النوع</label>
            <select name="item_type" class="form-select">
              <option value="lecture" ${item?.item_type === 'lecture' ? 'selected' : ''}>محاضرة</option>
              <option value="assignment" ${item?.item_type === 'assignment' ? 'selected' : ''}>واجب</option>
              <option value="revision" ${item?.item_type === 'revision' ? 'selected' : ''}>مراجعة</option>
              <option value="exam" ${item?.item_type === 'exam' ? 'selected' : ''}>امتحان</option>
              <option value="custom" ${item?.item_type === 'custom' ? 'selected' : ''}>مهمة مخصصة</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">التصنيف</label>
            <select name="work_category" class="form-select">
              <option value="new" ${item?.work_category !== 'backlog' ? 'selected' : ''}>محاضرات جديدة</option>
              <option value="backlog" ${item?.work_category === 'backlog' ? 'selected' : ''}>تراكمات (Backlog)</option>
            </select>
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">المادة</label>
            <select name="subject_id" class="form-select">
              <option value="">— عام —</option>
              ${subjects.map((s) => `<option value="${s.id}" ${item?.subject_id === s.id ? 'selected' : ''}>${escapeHtml(s.name_ar)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">ربط بمحاضرة</label>
            <select name="lecture_id" class="form-select">
              <option value="">— اختياري —</option>
              ${lectures.map((l) => `<option value="${l.id}" ${item?.lecture_id === l.id ? 'selected' : ''}>${escapeHtml(l.title)}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">التاريخ *</label>
            <input name="scheduled_date" type="date" class="form-control" value="${item?.scheduled_date || todayISO()}" required />
          </div>
          <div class="form-group">
            <label class="form-label">الوقت</label>
            <input name="start_time" type="time" class="form-control" value="${item?.start_time?.slice(0, 5) || ''}" />
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">المدة (دقيقة)</label>
            <input name="duration_minutes" type="number" min="5" class="form-control" value="${item?.duration_minutes || 45}" />
          </div>
          <div class="form-group">
            <label class="form-label">الحالة</label>
            <select name="status" class="form-select">
              <option value="scheduled" ${item?.status === 'scheduled' ? 'selected' : ''}>مجدول</option>
              <option value="completed" ${item?.status === 'completed' ? 'selected' : ''}>مكتمل</option>
              <option value="rescheduled" ${item?.status === 'rescheduled' ? 'selected' : ''}>معاد جدولته</option>
              <option value="missed" ${item?.status === 'missed' ? 'selected' : ''}>فائت</option>
            </select>
          </div>
        </div>
      </form>
    `,
    footerHtml: `<button class="btn btn-secondary" data-close-modal>إلغاء</button><button class="btn btn-primary" id="btn-save-task">حفظ</button>`,
  });
  el.querySelector('#btn-save-task').onclick = async () => {
    const fd = new FormData(el.querySelector('#sch-form'));
    const payload = Object.fromEntries(fd.entries());
    if (!payload.title.trim()) return toast('عنوان النشاط مطلوب.', 'warning');
    try {
      await saveScheduleItem(payload, item?.id || null);
      toast('تم حفظ النشاط.', 'success');
      close();
      refresh();
    } catch (err) { toast(err.message, 'error'); }
  };
}

refresh();
