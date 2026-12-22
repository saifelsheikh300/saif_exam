/**
 * Saif Exam — Review Center (Unified Spaced Review Hub: Lectures + Due Mistakes)
 */
import { mountShell } from '../components/shell.js';
import { openModal, toast, confirmDialog, emptyStateHtml } from '../components/ui.js';
import { listSubjects, listLectures } from '../services/academic-service.js';
import { listMistakes, recordMistakeReview } from '../services/analytics-service.js';
import { getSupabase, normalizeError } from '../api/supabase-client.js';
import { escapeHtml } from '../utils/dom.js';
import { formatDate, todayISO, MISTAKE_CATEGORY_LABELS } from '../utils/format.js';

const shell = await mountShell({ activePage: 'review-center', pageTitle: 'مركز المراجعة' });
if (!shell) throw new Error('Redirecting');
const root = shell.root;

let subjects = [];
let lectures = [];
let reviewSessions = [];
let dueMistakes = [];

async function refresh() {
  try {
    const sb = getSupabase();
    const [subs, lecs, revsRes, mList] = await Promise.all([
      listSubjects(),
      listLectures(),
      sb.from('review_sessions').select('*, subjects(name_ar,color), lectures(title)').order('scheduled_date', { ascending: true }),
      listMistakes(),
    ]);
    subjects = subs;
    lectures = lecs;
    reviewSessions = revsRes.data || [];
    const nowIso = new Date().toISOString();
    dueMistakes = (mList || []).filter((m) => m.review_status !== 'mastered' && (!m.next_review_at || m.next_review_at <= nowIso));
    render();
  } catch (err) {
    root.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
  }
}

function render() {
  const pendingRevs = reviewSessions.filter((r) => r.status === 'pending');
  const completedRevs = reviewSessions.filter((r) => r.status === 'completed');

  root.innerHTML = `
    <div class="page-header animate-in">
      <div>
        <h1 class="page-title">مركز المراجعة المتباعدة</h1>
        <p class="page-subtitle">مكان واحد لمتابعة جلسات مراجعة المحاضرات والأخطاء المستحقة للمراجعة اليوم.</p>
      </div>
      <div class="page-actions">
        <a href="exam-factory.html?mode=generate" class="btn btn-secondary">توليد امتحان مراجعة</a>
        <button class="btn btn-primary" id="btn-add-review">+ جدولة جلسة مراجعة</button>
      </div>
    </div>

    <div class="grid grid-3 mb-3">
      <div class="kpi-card" style="--kpi-color:#EF4444"><span class="kpi-label">أخطاء مستحقة للمراجعة</span><div class="kpi-value">${dueMistakes.length}</div></div>
      <div class="kpi-card" style="--kpi-color:#438CE8"><span class="kpi-label">جلسات مراجعة معلقة</span><div class="kpi-value">${pendingRevs.length}</div></div>
      <div class="kpi-card" style="--kpi-color:#22C55E"><span class="kpi-label">مراجعات مكتملة</span><div class="kpi-value">${completedRevs.length}</div></div>
    </div>

    <div class="grid grid-12">
      <div class="card col-span-6">
        <div class="card-header">
          <h3 class="card-title">الأخطاء المستحقة الآن</h3>
          <a href="mistake-bank.html" class="text-xs text-primary-accent">كل الأخطاء</a>
        </div>
        ${dueMistakes.length ? `<div class="mini-list">${dueMistakes.map((m) => `
          <div class="mini-list-item" style="flex-direction:column;align-items:flex-start;gap:0.5rem">
            <div class="flex items-center justify-between w-full gap-2">
              <div class="flex gap-1 flex-wrap">
                <span class="badge badge-blue">${escapeHtml(m.subjects?.name_ar || 'عام')}</span>
                <span class="badge badge-error">${escapeHtml(MISTAKE_CATEGORY_LABELS[m.category]?.ar || m.category)}</span>
                <span class="badge badge-warning">تكرر ${m.repeat_count}×</span>
              </div>
              <span class="text-xs text-muted">${formatDate(m.next_review_at)}</span>
            </div>
            <div class="font-semibold text-sm">${escapeHtml(m.question_snapshot || '—')}</div>
            <div class="flex gap-2">
              <button class="btn btn-success btn-sm" data-mrev="${m.id}" data-res="remembered">تذكّرت ✓</button>
              <button class="btn btn-warning btn-sm" data-mrev="${m.id}" data-res="partial">جزئي</button>
              <button class="btn btn-danger btn-sm" data-mrev="${m.id}" data-res="forgot">نسيت</button>
            </div>
          </div>
        `).join('')}</div>` : emptyStateHtml({ icon: 'inbox', title: 'لا توجد أخطاء مستحقة حالياً', message: 'أنت ملتزم بجدول المراجعة! أي خطأ جديد أو مستحق موعده سيظهر هنا.' })}
      </div>

      <div class="card col-span-6">
        <div class="card-header">
          <h3 class="card-title">جلسات مراجعة المحاضرات</h3>
        </div>
        ${reviewSessions.length ? `<div class="mini-list">${reviewSessions.map((r) => `
          <div class="mini-list-item">
            <div>
              <div class="font-semibold text-sm">${escapeHtml(r.title || r.lectures?.title || 'جلسة مراجعة')}</div>
              <div class="text-xs text-muted">${escapeHtml(r.subjects?.name_ar || 'عام')} • ${formatDate(r.scheduled_date)} • فاصل ${r.interval_days} يوم</div>
            </div>
            <div class="flex items-center gap-1">
              <span class="badge ${r.status === 'completed' ? 'badge-success' : r.status === 'skipped' ? 'badge-muted' : 'badge-blue'}">${r.status === 'completed' ? 'مكتملة' : r.status === 'skipped' ? 'تم تخطيها' : 'معلقة'}</span>
              ${r.status === 'pending' ? `<button class="btn btn-success btn-sm" data-done-rev="${r.id}">تم ✓</button>` : ''}
              <button class="btn btn-danger btn-sm" data-del-rev="${r.id}">حذف</button>
            </div>
          </div>
        `).join('')}</div>` : emptyStateHtml({ icon: 'book', title: 'لا توجد جلسات مراجعة مجدولة', message: 'جدول مراجعاتك للمحاضرات الهامة باستخدام الفترات المتباعدة.', actionHtml: '<button class="btn btn-primary btn-sm" id="btn-empty-rev">+ إضافة جلسة</button>' })}
      </div>
    </div>
  `;

  document.getElementById('btn-add-review').onclick = () => openReviewModal();
  document.getElementById('btn-empty-rev')?.addEventListener('click', () => openReviewModal());

  root.querySelectorAll('[data-mrev]').forEach((b) => b.onclick = async () => {
    const m = dueMistakes.find((x) => x.id === b.dataset.mrev);
    try {
      await recordMistakeReview(m, b.dataset.res);
      toast('تم تسجيل المراجعة وجدولة الموعد القادم.', 'success');
      refresh();
    } catch (err) { toast(err.message, 'error'); }
  });

  root.querySelectorAll('[data-done-rev]').forEach((b) => b.onclick = async () => {
    const rev = reviewSessions.find((x) => x.id === b.dataset.doneRev);
    const { error } = await getSupabase().from('review_sessions').update({ status: 'completed', completed_at: new Date().toISOString() }).eq('id', rev.id);
    if (error) return toast(normalizeError(error), 'error');
    if (rev.lecture_id) {
      await getSupabase().from('lectures').update({ revision_done: true, revision_done_at: new Date().toISOString() }).eq('id', rev.lecture_id);
    }
    toast('تم إتمام جلسة المراجعة وتحديث حالة المحاضرة.', 'success');
    refresh();
  });

  root.querySelectorAll('[data-del-rev]').forEach((b) => b.onclick = async () => {
    if (await confirmDialog({ message: 'حذف جلسة المراجعة؟', danger: true })) {
      await getSupabase().from('review_sessions').delete().eq('id', b.dataset.delRev);
      toast('تم الحذف.', 'success');
      refresh();
    }
  });
}

function openReviewModal() {
  const { el, close } = openModal({
    title: 'جدولة جلسة مراجعة جديدة',
    bodyHtml: `
      <form id="rev-form">
        <div class="form-group"><label class="form-label">عنوان الجلسة</label><input name="title" class="form-control" placeholder="مراجعة الفصل الأول" /></div>
        <div class="form-row">
          <div class="form-group"><label class="form-label">المادة</label><select name="subject_id" id="r-sub" class="form-select">${subjects.map((s) => `<option value="${s.id}">${escapeHtml(s.name_ar)}</option>`).join('')}</select></div>
          <div class="form-group"><label class="form-label">المحاضرة</label><select name="lecture_id" id="r-lec" class="form-select"><option value="">— اختياري —</option></select></div>
        </div>
        <div class="form-row">
          <div class="form-group"><label class="form-label">تاريخ المراجعة *</label><input name="scheduled_date" type="date" class="form-control" value="${todayISO()}" required /></div>
          <div class="form-group"><label class="form-label">فاصل التكرار (أيام)</label><input name="interval_days" type="number" min="1" class="form-control" value="3" /></div>
        </div>
        <div class="form-group"><label class="form-label">ملاحظات</label><textarea name="notes" class="form-textarea"></textarea></div>
      </form>
    `,
    footerHtml: `<button class="btn btn-secondary" data-close-modal>إلغاء</button><button class="btn btn-primary" id="btn-save-rev">حفظ الجلسة</button>`,
  });
  const subSel = el.querySelector('#r-sub');
  const lecSel = el.querySelector('#r-lec');
  const sync = () => {
    lecSel.innerHTML = `<option value="">— اختياري —</option>` + lectures.filter((l) => l.subject_id === subSel.value).map((l) => `<option value="${l.id}">${escapeHtml(l.title)}</option>`).join('');
  };
  subSel.onchange = sync; sync();
  el.querySelector('#btn-save-rev').onclick = async () => {
    const fd = new FormData(el.querySelector('#rev-form'));
    const row = Object.fromEntries(fd.entries());
    const { error } = await getSupabase().from('review_sessions').insert({
      owner_id: shell.user.id,
      subject_id: row.subject_id || null,
      lecture_id: row.lecture_id || null,
      title: row.title?.trim() || null,
      scheduled_date: row.scheduled_date,
      interval_days: Number(row.interval_days) || 3,
      notes: row.notes?.trim() || null,
      status: 'pending',
    });
    if (error) return toast(normalizeError(error), 'error');
    toast('تمت جدولة جلسة المراجعة.', 'success');
    close(); refresh();
  };
}

refresh();
