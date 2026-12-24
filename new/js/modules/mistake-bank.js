/**
 * Saif Exam — Module 14: Personal Mistake Bank & Spaced Review Scheduling
 */
import { mountShell } from '../components/shell.js';
import { openModal, toast, emptyStateHtml } from '../components/ui.js';
import { listSubjects } from '../services/academic-service.js';
import { listMistakes, updateMistake, recordMistakeReview } from '../services/analytics-service.js';
import { escapeHtml } from '../utils/dom.js';
import { formatDate, MISTAKE_CATEGORY_LABELS } from '../utils/format.js';

const shell = await mountShell({ activePage: 'mistake-bank', pageTitle: 'بنك الأخطاء' });
if (!shell) throw new Error('Redirecting');
const root = shell.root;

let subjects = [];
let mistakes = [];
let filters = { subjectId: '', category: '', reviewStatus: '', search: '' };

async function refresh() {
  try {
    [subjects, mistakes] = await Promise.all([listSubjects(), listMistakes(filters)]);
    render();
  } catch (err) {
    root.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
  }
}

function fmtAns(val) {
  if (val === null || val === undefined) return '—';
  if (typeof val === 'object' && 'value' in val) return String(val.value ?? '—');
  return typeof val === 'string' ? val : JSON.stringify(val);
}

function render() {
  const openCnt = mistakes.filter((m) => m.review_status === 'open').length;
  const revCnt = mistakes.filter((m) => m.review_status === 'reviewing').length;
  const mastCnt = mistakes.filter((m) => m.review_status === 'mastered').length;

  root.innerHTML = `
    <div class="page-header animate-in">
      <div>
        <h1 class="page-title">بنك الأخطاء الشخصي والمراجعة المتباعدة</h1>
        <p class="page-subtitle">كل إجابة خاطئة أو غير مجابة تُسجل تلقائياً مع تصنيف السبب وجدولة المراجعة المتباعدة.</p>
      </div>
      <div class="page-actions">
        <a href="exam-factory.html?mode=generate" class="btn btn-primary">توليد امتحان علاجي</a>
      </div>
    </div>

    <div class="grid grid-3 mb-3">
      <div class="kpi-card" style="--kpi-color:#EF4444"><span class="kpi-label">أخطاء مفتوحة</span><div class="kpi-value">${openCnt}</div></div>
      <div class="kpi-card" style="--kpi-color:#F59E0B"><span class="kpi-label">قيد المراجعة</span><div class="kpi-value">${revCnt}</div></div>
      <div class="kpi-card" style="--kpi-color:#22C55E"><span class="kpi-label">تم إتقانها</span><div class="kpi-value">${mastCnt}</div></div>
    </div>

    <div class="filter-bar">
      <select class="form-select" id="m-sub"><option value="">كل المواد</option>${subjects.map((s) => `<option value="${s.id}" ${filters.subjectId === s.id ? 'selected' : ''}>${escapeHtml(s.name_ar)}</option>`).join('')}</select>
      <select class="form-select" id="m-cat"><option value="">كل التصنيفات</option>${Object.entries(MISTAKE_CATEGORY_LABELS).map(([k, v]) => `<option value="${k}" ${filters.category === k ? 'selected' : ''}>${escapeHtml(v.ar)}</option>`).join('')}</select>
      <select class="form-select" id="m-st"><option value="">كل الحالات</option><option value="open" ${filters.reviewStatus === 'open' ? 'selected' : ''}>مفتوح</option><option value="reviewing" ${filters.reviewStatus === 'reviewing' ? 'selected' : ''}>قيد المراجعة</option><option value="mastered" ${filters.reviewStatus === 'mastered' ? 'selected' : ''}>تم إتقانه</option></select>
      <input class="form-control" id="m-search" placeholder="بحث..." value="${escapeHtml(filters.search)}" />
      <button class="btn btn-secondary btn-sm" id="m-apply">تصفية</button>
    </div>

    <div class="card">
      ${mistakes.length ? `<div class="flex flex-col gap-3">${mistakes.map((m) => `
        <div class="card card-solid">
          <div class="flex items-start justify-between flex-wrap gap-2 mb-2">
            <div class="flex flex-wrap gap-1">
              <span class="badge badge-blue">${escapeHtml(m.subjects?.name_ar || 'عام')}</span>
              <span class="badge badge-error">${escapeHtml(MISTAKE_CATEGORY_LABELS[m.category]?.ar || m.category)}</span>
              <span class="badge badge-warning">تكرر ${m.repeat_count}×</span>
              <span class="badge ${m.review_status === 'mastered' ? 'badge-success' : m.review_status === 'reviewing' ? 'badge-blue' : 'badge-muted'}">${m.review_status === 'mastered' ? 'مُتقَن' : m.review_status === 'reviewing' ? 'قيد المراجعة' : 'مفتوح'}</span>
            </div>
            <div class="flex gap-1">
              <button class="btn btn-success btn-sm" data-rev="${m.id}" data-res="remembered">تذكّرت ✓</button>
              <button class="btn btn-warning btn-sm" data-rev="${m.id}" data-res="partial">جزئي</button>
              <button class="btn btn-danger btn-sm" data-rev="${m.id}" data-res="forgot">نسيت</button>
              <button class="btn btn-ghost btn-sm" data-edit="${m.id}">تصنيف</button>
            </div>
          </div>
          <div class="font-semibold mb-2">${escapeHtml(m.question_snapshot || '—')}</div>
          <div class="grid grid-2 text-xs mb-2" style="background:rgba(10,16,28,0.45);padding:0.65rem;border-radius:var(--radius-sm)">
            <div><span class="text-muted">إجابتك:</span> <span class="text-error font-semibold">${escapeHtml(fmtAns(m.student_answer))}</span></div>
            <div><span class="text-muted">الصحيحة:</span> <span class="text-success font-semibold">${escapeHtml(fmtAns(m.correct_answer))}</span></div>
          </div>
          ${m.explanation_snapshot ? `<p class="text-xs text-secondary mb-1"><strong>الشرح:</strong> ${escapeHtml(m.explanation_snapshot)}</p>` : ''}
          <div class="text-xs text-muted">المراجعة القادمة: ${formatDate(m.next_review_at)} ${m.lectures?.title ? '• المحاضرة: ' + escapeHtml(m.lectures.title) : ''}</div>
        </div>
      `).join('')}</div>` : emptyStateHtml({ icon: 'inbox', title: 'بنك الأخطاء فارغ حالياً', message: 'عند تسليم أي امتحان توجد فيه إجابات خاطئة أو متروكة، ستُحفظ تلقائياً هنا لتتم مراجعتها بنظام التكرار المتباعد.' })}
    </div>
  `;

  document.getElementById('m-apply').onclick = () => {
    filters.subjectId = document.getElementById('m-sub').value;
    filters.category = document.getElementById('m-cat').value;
    filters.reviewStatus = document.getElementById('m-st').value;
    filters.search = document.getElementById('m-search').value.trim();
    refresh();
  };

  root.querySelectorAll('[data-rev]').forEach((b) => b.onclick = async () => {
    const m = mistakes.find((x) => x.id === b.dataset.rev);
    try {
      await recordMistakeReview(m, b.dataset.res);
      toast('تم تسجيل المراجعة وتحديث موعد المراجعة القادمة.', 'success');
      refresh();
    } catch (err) { toast(err.message, 'error'); }
  });

  root.querySelectorAll('[data-edit]').forEach((b) => b.onclick = () => {
    const m = mistakes.find((x) => x.id === b.dataset.edit);
    const { el, close } = openModal({
      title: 'تعديل تصنيف الخطأ وملاحظاتك',
      bodyHtml: `
        <div class="form-group"><label class="form-label">سبب الخطأ</label><select id="mc-cat" class="form-select">${Object.entries(MISTAKE_CATEGORY_LABELS).map(([k, v]) => `<option value="${k}" ${m.category === k ? 'selected' : ''}>${escapeHtml(v.ar)}</option>`).join('')}</select></div>
        <div class="form-group"><label class="form-label">ملاحظة شخصية</label><textarea id="mc-note" class="form-textarea">${escapeHtml(m.notes || '')}</textarea></div>
      `,
      footerHtml: `<button class="btn btn-secondary" data-close-modal>إلغاء</button><button class="btn btn-primary" id="btn-save-mc">حفظ</button>`,
    });
    el.querySelector('#btn-save-mc').onclick = async () => {
      await updateMistake(m.id, { category: el.querySelector('#mc-cat').value, notes: el.querySelector('#mc-note').value.trim() || null });
      toast('تم تحديث التصنيف.', 'success');
      close(); refresh();
    };
  });
}

refresh();
