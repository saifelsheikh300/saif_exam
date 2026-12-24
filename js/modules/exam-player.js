/**
 * Saif Exam — Module 11: Distraction-Free Exam Player
 * SECURITY:
 * - Zero answer keys are ever returned to this page before submission.
 * - Countdown timer is anchored to server_time & server-issued expires_at.
 * - Answers persist directly in Supabase `student_answers` with resilient retry.
 * - Refresh restores attempt state & remaining time without duplicating attempts.
 */
import { requireAuth } from '../auth/auth-service.js';
import { startOrResumeAttempt, fetchAttemptQuestions, saveStudentAnswer, submitAttempt } from '../services/exam-service.js';
import { confirmDialog, toast } from '../components/ui.js';
import { renderMathIn } from '../components/math-render.js';
import { escapeHtml, getParam, debounce } from '../utils/dom.js';
import { applyDocumentDirection, applyTheme } from '../utils/i18n.js';
import { formatTimer, QUESTION_TYPE_LABELS } from '../utils/format.js';
import { themeToggleHtml, bindThemeToggles } from '../components/theme-toggle.js';

applyDocumentDirection();
applyTheme();

const user = await requireAuth();
if (!user) throw new Error('Redirecting');

const root = document.getElementById('player-root');
const examId = getParam('exam');
const attemptIdParam = getParam('attempt');

let attempt = null;
let exam = null;
let questions = [];
let answers = {}; // question_id -> { answer_value, is_marked_for_review }
let currentIdx = 0;
let serverOffsetMs = 0;
let timerInterval = null;
let submitting = false;

async function init() {
  if (!examId && !attemptIdParam) {
    root.innerHTML = `<div class="card" style="max-width:520px;margin:4rem auto"><h3>لم يتم تحديد امتحان</h3><p class="text-secondary mt-2 mb-3">اختر امتحاناً من مصنع الامتحانات لبدء الحل.</p><a href="exam-factory.html" class="btn btn-primary">العودة لمصنع الامتحانات</a></div>`;
    return;
  }

  try {
    let targetAttemptId = attemptIdParam;
    if (!targetAttemptId) {
      const started = await startOrResumeAttempt(examId);
      targetAttemptId = started.id;
      if (['submitted', 'grading', 'graded', 'expired'].includes(started.status)) {
        window.location.replace(`exam-results.html?attempt=${targetAttemptId}`);
        return;
      }
      history.replaceState(null, '', `exam-player.html?attempt=${targetAttemptId}`);
    }

    const payload = await fetchAttemptQuestions(targetAttemptId);
    attempt = payload.attempt;
    exam = payload.exam;
    questions = payload.questions || [];
    answers = payload.saved_answers || {};
    serverOffsetMs = new Date(payload.server_time).getTime() - Date.now();

    if (['submitted', 'grading', 'graded', 'expired'].includes(attempt.status)) {
      window.location.replace(`exam-results.html?attempt=${attempt.id}`);
      return;
    }

    renderShell();
    renderCurrentQuestion();
    startServerTimer();
  } catch (err) {
    root.innerHTML = `<div class="card" style="max-width:560px;margin:4rem auto"><div class="alert alert-error">${escapeHtml(err.message)}</div><a href="exam-factory.html" class="btn btn-secondary mt-3">العودة</a></div>`;
  }
}

function getRemainingSeconds() {
  const nowServer = Date.now() + serverOffsetMs;
  const end = new Date(attempt.expires_at).getTime();
  return Math.max(0, Math.floor((end - nowServer) / 1000));
}

function startServerTimer() {
  const el = document.getElementById('exam-timer');
  const tick = () => {
    const rem = getRemainingSeconds();
    if (!el) return;
    el.textContent = formatTimer(rem);
    el.className = 'exam-timer ' + (rem <= 60 ? 'danger' : rem <= 300 ? 'warning' : '');
    if (rem <= 0 && !submitting) {
      clearInterval(timerInterval);
      toast('انتهى الوقت المحدد للامتحان! جارٍ التسليم التلقائي...', 'warning');
      handleSubmit(true);
    }
  };
  tick();
  timerInterval = setInterval(tick, 1000);
}

function renderShell() {
  root.style.padding = '0';
  root.style.textAlign = 'start';
  root.innerHTML = `
    <header class="exam-topbar">
      <div class="flex items-center gap-3">
        <div class="brand-mark" style="width:36px;height:36px">S</div>
        <div>
          <div class="font-bold text-sm">${escapeHtml(exam.title)}</div>
          <div class="text-xs text-muted">${exam.question_count} سؤال • ${exam.total_marks} درجة</div>
        </div>
      </div>
      <div class="flex items-center gap-3">
        ${themeToggleHtml()}
        <span class="save-indicator" id="save-state"><span class="status-dot success"></span> محفوظ</span>
        <div class="exam-timer" id="exam-timer">--:--</div>
        <button class="btn btn-primary btn-sm" id="btn-submit-exam">تسليم الامتحان</button>
      </div>
    </header>

    <div class="exam-layout">
      <div class="question-stage" id="question-stage"></div>
      <aside class="exam-navigator">
        <div class="flex items-center justify-between">
          <strong class="text-sm">خريطة الأسئلة</strong>
          <span class="text-xs text-muted" id="progress-label">0 / ${questions.length}</span>
        </div>
        <div class="progress mt-2"><div class="progress-bar" id="progress-bar" style="width:0%"></div></div>
        <div class="q-grid" id="q-grid"></div>
        <div class="flex flex-col gap-1 mt-3 text-xs text-muted">
          <div class="flex items-center gap-2"><span class="status-dot success"></span> تمت الإجابة</div>
          <div class="flex items-center gap-2"><span class="status-dot warning"></span> مُعلّم للمراجعة</div>
        </div>
      </aside>
    </div>
  `;

  document.getElementById('btn-submit-exam').onclick = () => handleSubmit(false);
  bindThemeToggles(root);
}

function isAnswered(qId) {
  const val = answers[qId]?.answer_value;
  if (val === null || val === undefined) return false;
  if (typeof val === 'object' && 'value' in val) return String(val.value ?? '').trim() !== '';
  return String(val).trim() !== '';
}

function updateNavigator() {
  const grid = document.getElementById('q-grid');
  const answeredCount = questions.filter((q) => isAnswered(q.question_id)).length;
  document.getElementById('progress-label').textContent = `${answeredCount} / ${questions.length}`;
  document.getElementById('progress-bar').style.width = `${questions.length ? Math.round((answeredCount / questions.length) * 100) : 0}%`;

  grid.innerHTML = questions.map((q, i) => {
    const cls = [
      'q-num-btn',
      i === currentIdx ? 'current' : '',
      isAnswered(q.question_id) ? 'answered' : '',
      answers[q.question_id]?.is_marked_for_review ? 'flagged' : '',
    ].join(' ');
    return `<button type="button" class="${cls}" data-goto="${i}">${i + 1}</button>`;
  }).join('');

  grid.querySelectorAll('[data-goto]').forEach((b) => b.onclick = () => {
    currentIdx = Number(b.dataset.goto);
    renderCurrentQuestion();
  });
}

async function persistAnswer(qId, answerVal, flagged) {
  const stateEl = document.getElementById('save-state');
  stateEl.innerHTML = `<span class="status-dot warning"></span> جارٍ الحفظ...`;
  answers[qId] = { answer_value: answerVal, is_marked_for_review: flagged };
  updateNavigator();
  try {
    await saveStudentAnswer(attempt.id, qId, answerVal, flagged);
    stateEl.innerHTML = `<span class="status-dot success"></span> محفوظ`;
  } catch (err) {
    stateEl.innerHTML = `<span class="status-dot error"></span> تعذر الحفظ`;
    toast(`تحذير حفظ الإجابة: ${err.message}`, 'error');
  }
}

const debouncedPersist = debounce((qId, val, flagged) => persistAnswer(qId, val, flagged), 450);

function renderCurrentQuestion() {
  const q = questions[currentIdx];
  if (!q) return;
  const saved = answers[q.question_id] || { answer_value: null, is_marked_for_review: false };
  const valStr = saved.answer_value?.value ?? (typeof saved.answer_value === 'string' ? saved.answer_value : '');
  const stage = document.getElementById('question-stage');

  let inputHtml = '';
  if (q.question_type === 'mcq' || q.question_type === 'true_false') {
    const opts = q.options?.length ? q.options : [
      { option_key: 'true', option_text: 'صح (True)' },
      { option_key: 'false', option_text: 'خطأ (False)' },
    ];
    inputHtml = `<div class="option-list">${opts.map((o) => `
      <button type="button" class="option-item ${String(valStr) === String(o.option_key) ? 'selected' : ''}" data-opt="${escapeHtml(o.option_key)}">
        <span class="option-key">${escapeHtml(o.option_key)}</span>
        <span class="math-scope" style="flex:1">${escapeHtml(o.option_text)}</span>
      </button>
    `).join('')}</div>`;
  } else if (['essay', 'long_answer', 'reading_comprehension', 'translation'].includes(q.question_type)) {
    inputHtml = `<textarea id="ans-input" class="form-textarea" style="min-height:180px" placeholder="اكتب إجابتك التفصيلية هنا...">${escapeHtml(valStr)}</textarea>`;
  } else {
    inputHtml = `<input id="ans-input" class="form-control" style="font-size:1.05rem;padding:0.85rem 1rem" value="${escapeHtml(valStr)}" placeholder="اكتب إجابتك هنا..." />`;
  }

  stage.innerHTML = `
    <div class="flex items-center justify-between flex-wrap gap-2">
      <div class="flex items-center gap-2">
        <span class="badge badge-blue">سؤال ${currentIdx + 1} من ${questions.length}</span>
        <span class="badge badge-purple">${escapeHtml(QUESTION_TYPE_LABELS[q.question_type]?.ar || q.question_type)}</span>
        <span class="badge badge-muted">${q.marks} درجة</span>
      </div>
      <button type="button" class="btn btn-sm ${saved.is_marked_for_review ? 'btn-warning' : 'btn-ghost'}" id="btn-flag">
        ${saved.is_marked_for_review ? '★ مُعلّم للمراجعة' : '☆ تعليم للمراجعة'}
      </button>
    </div>

    <div class="question-stem math-scope">${escapeHtml(q.question_text)}</div>
    ${inputHtml}

    <div class="flex items-center justify-between mt-4 pt-3" style="border-top:1px solid var(--border-subtle);padding-top:1rem">
      <button type="button" class="btn btn-secondary" id="btn-prev" ${currentIdx === 0 ? 'disabled' : ''}>← السابق</button>
      ${currentIdx < questions.length - 1
        ? `<button type="button" class="btn btn-primary" id="btn-next">التالي →</button>`
        : `<button type="button" class="btn btn-success" id="btn-finish-bottom">مراجعة وتسليم الامتحان</button>`
      }
    </div>
  `;

  renderMathIn(stage);
  updateNavigator();

  stage.querySelectorAll('[data-opt]').forEach((btn) => {
    btn.onclick = () => {
      stage.querySelectorAll('[data-opt]').forEach((b) => b.classList.remove('selected'));
      btn.classList.add('selected');
      persistAnswer(q.question_id, { value: btn.dataset.opt }, Boolean(saved.is_marked_for_review));
    };
  });

  const inp = stage.querySelector('#ans-input');
  if (inp) {
    inp.addEventListener('input', () => {
      debouncedPersist(q.question_id, { value: inp.value }, Boolean(answers[q.question_id]?.is_marked_for_review));
    });
  }

  stage.querySelector('#btn-flag').onclick = () => {
    const nextFlag = !answers[q.question_id]?.is_marked_for_review;
    persistAnswer(q.question_id, answers[q.question_id]?.answer_value ?? null, nextFlag);
    renderCurrentQuestion();
  };
  stage.querySelector('#btn-prev')?.addEventListener('click', () => { currentIdx--; renderCurrentQuestion(); });
  stage.querySelector('#btn-next')?.addEventListener('click', () => { currentIdx++; renderCurrentQuestion(); });
  stage.querySelector('#btn-finish-bottom')?.addEventListener('click', () => handleSubmit(false));
}

async function handleSubmit(forced = false) {
  if (submitting) return;
  const unanswered = questions.length - questions.filter((q) => isAnswered(q.question_id)).length;
  if (!forced) {
    const ok = await confirmDialog({
      title: 'تأكيد تسليم الامتحان',
      message: unanswered > 0
        ? `لديك ${unanswered} سؤال بدون إجابة. هل تريد التسليم الآن والتصحيح الفوري للأسئلة الموضوعية؟`
        : 'تمت الإجابة على جميع الأسئلة. هل أنت متأكد من تسليم الامتحان نهائياً؟',
      confirmText: 'تسليم نهائي',
    });
    if (!ok) return;
  }

  submitting = true;
  clearInterval(timerInterval);
  const btn = document.getElementById('btn-submit-exam');
  if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> جارٍ التصحيح...'; }

  try {
    await submitAttempt(attempt.id);
    window.location.replace(`exam-results.html?attempt=${attempt.id}`);
  } catch (err) {
    submitting = false;
    if (btn) { btn.disabled = false; btn.textContent = 'تسليم الامتحان'; }
    toast(err.message, 'error');
  }
}

init();
