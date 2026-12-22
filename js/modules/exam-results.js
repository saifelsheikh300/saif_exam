/**
 * Saif Exam — Modules 12 & 13: Detailed Results, AI Rubric Grading, Manual Override & Audit Trail
 */
import { mountShell } from '../components/shell.js';
import { openModal, toast } from '../components/ui.js';
import { renderMathIn } from '../components/math-render.js';
import { fetchAttemptResults, overrideGrade, gradeEssayWithAI } from '../services/exam-service.js';
import { escapeHtml, getParam } from '../utils/dom.js';
import { formatDate, formatTimer, formatPct, QUESTION_TYPE_LABELS, MISTAKE_CATEGORY_LABELS } from '../utils/format.js';

const shell = await mountShell({ activePage: 'analytics', pageTitle: 'نتائج الامتحان والتصحيح' });
if (!shell) throw new Error('Redirecting');
const root = shell.root;

const attemptId = getParam('attempt');

async function refresh() {
  if (!attemptId) {
    root.innerHTML = `<div class="alert alert-warning">لم يتم تحديد محاولة امتحان. <a href="exam-factory.html" style="text-decoration:underline">العودة لمصنع الامتحانات</a></div>`;
    return;
  }
  try {
    const res = await fetchAttemptResults(attemptId);
    render(res);
  } catch (err) {
    root.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
  }
}

function fmtAns(val) {
  if (val === null || val === undefined) return '— (بدون إجابة)';
  if (typeof val === 'object' && 'value' in val) return String(val.value ?? '—');
  return typeof val === 'string' ? val : JSON.stringify(val);
}

function render({ attempt, exam, items, audit_logs }) {
  const pct = Number(attempt.percentage) || 0;
  const color = pct >= 75 ? '#22C55E' : pct >= 50 ? '#F59E0B' : '#EF4444';

  root.innerHTML = `
    <div class="page-header animate-in">
      <div>
        <h1 class="page-title">${escapeHtml(exam.title)}</h1>
        <p class="page-subtitle">تم التسليم: ${formatDate(attempt.submitted_at, true)} • الوقت المستغرق: ${formatTimer(attempt.time_spent_seconds || 0)}</p>
      </div>
      <div class="page-actions">
        <a href="mistake-bank.html" class="btn btn-secondary">بنك الأخطاء</a>
        <a href="exam-factory.html" class="btn btn-primary">العودة للامتحانات</a>
      </div>
    </div>

    <div class="result-hero animate-in">
      <div class="flex items-center gap-4">
        <div class="score-circle" style="--pct:${pct};--score-color:${color}">
          <div class="score-circle-inner">
            <span class="font-bold text-xl num-tabular">${pct.toFixed(0)}%</span>
            <span class="text-xs text-muted">${attempt.total_score}/${attempt.max_score}</span>
          </div>
        </div>
        <div>
          <span class="badge ${attempt.status === 'graded' ? 'badge-success' : 'badge-warning'} mb-2">${attempt.status === 'graded' ? 'تم التصحيح بالكامل' : 'توجد إجابات بانتظار التصحيح المقالي/اليدوي'}</span>
          <h2 class="text-xl">${pct >= 85 ? 'أداء ممتاز!' : pct >= 65 ? 'أداء جيد — واصل التحسن' : 'تحتاج لمراجعة مركّزة'}</h2>
          <p class="text-sm text-secondary mt-1">الحالة: ${pct >= Number(exam.pass_percentage || 60) ? 'ناجح ✓' : 'دون حد النجاح'}</p>
        </div>
      </div>

      <div class="flex flex-wrap gap-4">
        <div><div class="text-xs text-muted">صحيحة</div><div class="font-bold text-xl text-success num-tabular">${attempt.correct_count}</div></div>
        <div><div class="text-xs text-muted">خاطئة</div><div class="font-bold text-xl text-error num-tabular">${attempt.incorrect_count}</div></div>
        <div><div class="text-xs text-muted">جزئية</div><div class="font-bold text-xl text-warning num-tabular">${attempt.partial_count}</div></div>
        <div><div class="text-xs text-muted">بدون إجابة</div><div class="font-bold text-xl text-secondary num-tabular">${attempt.unanswered_count}</div></div>
      </div>
    </div>

    <div class="flex flex-col gap-3">
      ${items.map((it) => {
        const cls = it.is_correct ? 'correct' : it.is_partial ? 'partial' : (it.needs_manual_review && it.grading_method === 'ai_rubric') ? 'pending' : 'incorrect';
        return `
          <div class="card review-question-card ${cls}">
            <div class="flex items-start justify-between flex-wrap gap-2 mb-2">
              <div class="flex flex-wrap gap-1">
                <span class="badge badge-blue">س${it.question_order}</span>
                <span class="badge badge-purple">${escapeHtml(QUESTION_TYPE_LABELS[it.question_type]?.ar || it.question_type)}</span>
                ${it.topic ? `<span class="badge badge-muted">${escapeHtml(it.topic)}</span>` : ''}
                ${it.mistake ? `<span class="badge badge-error">${escapeHtml(MISTAKE_CATEGORY_LABELS[it.mistake.category]?.ar || it.mistake.category)}</span>` : ''}
              </div>
              <div class="flex items-center gap-2">
                <span class="badge ${cls === 'correct' ? 'badge-success' : cls === 'partial' ? 'badge-warning' : cls === 'pending' ? 'badge-blue' : 'badge-error'} num-tabular">${it.awarded_marks} / ${it.max_marks}</span>
                ${it.grading_method === 'ai_rubric' ? `<button class="btn btn-secondary btn-sm" data-ai-grade="${it.question_id}">تصحيح بالـ AI</button>` : ''}
                <button class="btn btn-ghost btn-sm" data-override="${it.grading_result_id}">مراجعة/تعديل الدرجة</button>
              </div>
            </div>

            <div class="font-semibold mb-2 math-scope">${escapeHtml(it.question_text)}</div>

            <div class="grid grid-2 mb-2" style="background:rgba(10,16,28,0.45);padding:0.75rem;border-radius:var(--radius-sm)">
              <div>
                <div class="text-xs text-muted">إجابتك:</div>
                <div class="text-sm font-semibold">${escapeHtml(fmtAns(it.student_answer))}</div>
              </div>
              <div>
                <div class="text-xs text-muted">الإجابة الصحيحة / النموذجية:</div>
                <div class="text-sm font-semibold text-success">${escapeHtml(fmtAns(it.correct_answer))}</div>
              </div>
            </div>

            ${it.feedback ? `<div class="text-xs text-secondary mb-1"><strong>التقييم:</strong> ${escapeHtml(it.feedback)}</div>` : ''}
            ${it.explanation ? `<div class="text-xs text-secondary mb-1"><strong>الشرح:</strong> ${escapeHtml(it.explanation)}</div>` : ''}
            ${it.confidence !== null && it.confidence !== undefined ? `<div class="text-xs text-muted">درجة ثقة المصحح: ${formatPct(Number(it.confidence) * 100)} • طريقة التصحيح: ${escapeHtml(it.grading_method)}</div>` : ''}
            ${it.source_refs?.length ? `<div class="text-xs text-muted mt-1">المرجع: ${it.source_refs.map((s) => escapeHtml(s.heading || s.excerpt?.slice(0, 60) || s.attribution_status)).join(' | ')}</div>` : ''}
          </div>
        `;
      }).join('')}
    </div>

    ${audit_logs?.length ? `
      <div class="card mt-4">
        <h3 class="card-title mb-3">سجل تدقيق التصحيح غير القابل للتعديل (Audit Trail)</h3>
        <div class="table-wrap"><table class="data-table">
          <thead><tr><th>المنفّذ</th><th>قبل</th><th>بعد</th><th>السبب</th><th>التاريخ</th></tr></thead>
          <tbody>${audit_logs.map((al) => `
            <tr>
              <td><span class="badge badge-muted">${escapeHtml(al.actor_type)}</span></td>
              <td class="num-tabular">${al.previous_marks ?? '—'}</td>
              <td class="num-tabular font-bold">${al.new_marks}</td>
              <td class="text-xs">${escapeHtml(al.reason || '')}</td>
              <td class="text-xs text-muted">${formatDate(al.created_at, true)}</td>
            </tr>
          `).join('')}</tbody>
        </table></div>
      </div>
    ` : ''}
  `;

  renderMathIn(root);

  root.querySelectorAll('[data-ai-grade]').forEach((b) => b.onclick = async () => {
    const old = b.textContent;
    b.disabled = true; b.innerHTML = '<span class="spinner"></span>';
    try {
      await gradeEssayWithAI(attempt.id, b.dataset.aiGrade);
      toast('تم تصحيح السؤال وحفظ سجل التدقيق.', 'success');
      refresh();
    } catch (err) {
      toast(err.message, 'error');
      b.disabled = false; b.textContent = old;
    }
  });

  root.querySelectorAll('[data-override]').forEach((b) => b.onclick = () => {
    const it = items.find((x) => x.grading_result_id === b.dataset.override);
    const { el, close } = openModal({
      title: `تعديل درجة السؤال #${it.question_order}`,
      bodyHtml: `
        <div class="form-group"><label class="form-label">الدرجة الجديدة (من ${it.max_marks})</label><input id="ov-marks" type="number" step="0.5" min="0" max="${it.max_marks}" class="form-control" value="${it.awarded_marks}" /></div>
        <div class="form-group"><label class="form-label">التغذية الراجعة</label><textarea id="ov-fb" class="form-textarea">${escapeHtml(it.feedback || '')}</textarea></div>
        <div class="form-group"><label class="form-label">سبب التعديل (يُسجل في Audit Trail)</label><input id="ov-reason" class="form-control" placeholder="مراجعة يدوية..." /></div>
      `,
      footerHtml: `<button class="btn btn-secondary" data-close-modal>إلغاء</button><button class="btn btn-primary" id="btn-save-ov">حفظ التعديل</button>`,
    });
    el.querySelector('#btn-save-ov').onclick = async () => {
      try {
        await overrideGrade(it.grading_result_id, el.querySelector('#ov-marks').value, el.querySelector('#ov-fb').value, el.querySelector('#ov-reason').value);
        toast('تم تحديث الدرجة وتسجيل التغيير في سجل التدقيق.', 'success');
        close(); refresh();
      } catch (err) { toast(err.message, 'error'); }
    };
  });
}

refresh();
