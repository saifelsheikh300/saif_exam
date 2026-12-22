/**
 * Saif Exam — Paginated Normalized Question Bank & Validation Center
 * Note: Answer keys are NEVER fetched into the question bank table by default (protected by RLS).
 */
import { mountShell } from '../components/shell.js';
import { toast, confirmDialog, emptyStateHtml } from '../components/ui.js';
import { renderMathIn } from '../components/math-render.js';
import { listSubjects } from '../services/academic-service.js';
import { listQuestions, validateQuestionWithAI } from '../services/exam-service.js';
import { getSupabase } from '../api/supabase-client.js';
import { escapeHtml } from '../utils/dom.js';
import { QUESTION_TYPE_LABELS, DIFFICULTY_LABELS } from '../utils/format.js';

const shell = await mountShell({ activePage: 'question-bank', pageTitle: 'بنك الأسئلة' });
if (!shell) throw new Error('Redirecting');
const root = shell.root;

let subjects = [];
let state = { subjectId: '', questionType: '', difficulty: '', search: '', page: 1, pageSize: 15 };

async function refresh() {
  try {
    if (!subjects.length) subjects = await listSubjects();
    const { items, total } = await listQuestions(state);
    render(items, total);
  } catch (err) {
    root.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
  }
}

function render(items, total) {
  const totalPages = Math.max(1, Math.ceil(total / state.pageSize));
  root.innerHTML = `
    <div class="page-header animate-in">
      <div>
        <h1 class="page-title">بنك الأسئلة المُعياري</h1>
        <p class="page-subtitle">عرض مُقسّم بصفحات (Pagination) مع إخفاء مفاتيح الإجابات لحماية نزاهة الامتحانات.</p>
      </div>
      <div class="page-actions">
        <a href="exam-factory.html?mode=manual" class="btn btn-primary">+ إضافة أسئلة جديدة</a>
      </div>
    </div>

    <div class="filter-bar">
      <select class="form-select" id="qb-sub"><option value="">كل المواد</option>${subjects.map((s) => `<option value="${s.id}" ${state.subjectId === s.id ? 'selected' : ''}>${escapeHtml(s.name_ar)}</option>`).join('')}</select>
      <select class="form-select" id="qb-type"><option value="">كل الأنواع</option>${Object.entries(QUESTION_TYPE_LABELS).map(([k, v]) => `<option value="${k}" ${state.questionType === k ? 'selected' : ''}>${escapeHtml(v.ar)}</option>`).join('')}</select>
      <select class="form-select" id="qb-diff"><option value="">كل المستويات</option>${Object.entries(DIFFICULTY_LABELS).map(([k, v]) => `<option value="${k}" ${state.difficulty === k ? 'selected' : ''}>${escapeHtml(v.ar)}</option>`).join('')}</select>
      <input class="form-control" id="qb-search" placeholder="بحث بنص السؤال..." value="${escapeHtml(state.search)}" />
      <button class="btn btn-secondary btn-sm" id="qb-apply">بحث</button>
    </div>

    <div class="card">
      ${items.length ? `
        <div class="flex flex-col gap-3" id="qb-list">
          ${items.map((q) => {
            const diff = DIFFICULTY_LABELS[q.difficulty] || { ar: q.difficulty, badge: 'badge-muted' };
            return `
              <div class="mini-list-item" style="flex-direction:column;align-items:flex-start;gap:0.5rem">
                <div class="flex items-center justify-between w-full flex-wrap gap-2">
                  <div class="flex flex-wrap gap-1">
                    <span class="badge badge-blue">${escapeHtml(q.subjects?.name_ar || '')}</span>
                    <span class="badge badge-purple">${escapeHtml(QUESTION_TYPE_LABELS[q.question_type]?.ar || q.question_type)}</span>
                    <span class="badge ${diff.badge}">${escapeHtml(diff.ar)}</span>
                    <span class="badge badge-muted">${q.marks} درجة</span>
                    <span class="badge ${q.validation_status === 'valid' ? 'badge-success' : 'badge-warning'}">${escapeHtml(q.validation_status)}</span>
                    ${q.source_verified ? '<span class="badge badge-success">موثق بالمصدر</span>' : '<span class="badge badge-muted">غير موثق</span>'}
                  </div>
                  <div class="flex gap-1">
                    <button class="btn btn-secondary btn-sm" data-val="${q.id}">تحقق من الجودة</button>
                    <button class="btn btn-danger btn-sm" data-del="${q.id}">حذف</button>
                  </div>
                </div>
                <div class="font-semibold text-sm math-scope">${escapeHtml(q.question_text)}</div>
                ${q.question_options?.length ? `<div class="flex flex-wrap gap-2 text-xs text-secondary">${q.question_options.map((o) => `<span><strong>${escapeHtml(o.option_key)}:</strong> ${escapeHtml(o.option_text)}</span>`).join(' • ')}</div>` : ''}
              </div>
            `;
          }).join('')}
        </div>
        <div class="pagination">
          <span>إجمالي الأسئلة: <strong>${total}</strong> — صفحة ${state.page} من ${totalPages}</span>
          <div class="flex gap-2">
            <button class="btn btn-secondary btn-sm" id="pg-prev" ${state.page <= 1 ? 'disabled' : ''}>السابق</button>
            <button class="btn btn-secondary btn-sm" id="pg-next" ${state.page >= totalPages ? 'disabled' : ''}>التالي</button>
          </div>
        </div>
      ` : emptyStateHtml({ icon: 'inbox', title: 'لا توجد أسئلة مطابقة', message: 'أضف أسئلة يدوياً أو ولّد امتحاناً جديداً لتبدأ بناء بنك الأسئلة الخاص بك.' })}
    </div>
  `;

  renderMathIn(root);
  document.getElementById('qb-apply').onclick = () => {
    state.subjectId = document.getElementById('qb-sub').value;
    state.questionType = document.getElementById('qb-type').value;
    state.difficulty = document.getElementById('qb-diff').value;
    state.search = document.getElementById('qb-search').value.trim();
    state.page = 1;
    refresh();
  };
  document.getElementById('pg-prev')?.addEventListener('click', () => { state.page--; refresh(); });
  document.getElementById('pg-next')?.addEventListener('click', () => { state.page++; refresh(); });
  root.querySelectorAll('[data-val]').forEach((b) => b.onclick = async () => {
    try {
      const res = await validateQuestionWithAI(b.dataset.val);
      toast(res.data?.passed ? 'السؤال اجتاز التحقق بنجاح ✓' : `يحتاج مراجعة: ${(res.data?.issues || []).join('، ')}`, res.data?.passed ? 'success' : 'warning');
      refresh();
    } catch (err) { toast(err.message, 'error'); }
  });
  root.querySelectorAll('[data-del]').forEach((b) => b.onclick = async () => {
    if (await confirmDialog({ message: 'حذف هذا السؤال نهائياً؟', danger: true })) {
      await getSupabase().from('questions').delete().eq('id', b.dataset.del);
      toast('تم الحذف.', 'success');
      refresh();
    }
  });
}

refresh();
