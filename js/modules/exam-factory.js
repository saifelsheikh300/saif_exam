/**
 * Saif Exam — Module 09: Exam Factory
 * Supports: AI Generation, Manual Builder, Personalized Weakness Exam, NotebookLM JSON Import, Preview & Publish
 */
import { mountShell } from '../components/shell.js';
import { openModal, toast, confirmDialog, emptyStateHtml } from '../components/ui.js';
import { listSubjects, listLectures } from '../services/academic-service.js';
import { listSources } from '../services/library-service.js';
import { listProviders } from '../services/ai-service.js';
import { listExams, generateExamWithAI, createExamWithQuestions, publishExam } from '../services/exam-service.js';
import { listMistakes } from '../services/analytics-service.js';
import { getSupabase } from '../api/supabase-client.js';
import { escapeHtml, getParam, uid } from '../utils/dom.js';
import { formatDate, EXAM_CATEGORY_LABELS, EXAM_STATUS_LABELS, QUESTION_TYPE_LABELS, formatPct } from '../utils/format.js';

const shell = await mountShell({ activePage: 'exam-factory', pageTitle: 'مصنع الامتحانات' });
if (!shell) throw new Error('Redirecting');
const root = shell.root;

let subjects = [];
let lectures = [];
let sources = [];
let providers = [];
let exams = [];
let mistakes = [];
let activeTab = getParam('mode') || 'list';

async function refresh() {
  try {
    [subjects, lectures, sources, providers, exams, mistakes] = await Promise.all([
      listSubjects(),
      listLectures(),
      listSources({ approvalStatus: 'approved' }),
      listProviders(),
      listExams(),
      listMistakes(),
    ]);
    render();
  } catch (err) {
    root.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
  }
}

function render() {
  root.innerHTML = `
    <div class="page-header animate-in">
      <div>
        <h1 class="page-title">مصنع الامتحانات (Exam Factory)</h1>
        <p class="page-subtitle">توليد امتحانات من مصادر معتمدة فقط، مع منع تلقائي لدخول المحاضرات غير المدروسة إلا بموافقتك الصريحة.</p>
      </div>
      <div class="page-actions">
        <a href="question-bank.html" class="btn btn-secondary">بنك الأسئلة</a>
        <button class="btn btn-primary" id="btn-quick-manual">+ بناء امتحان يدوي</button>
      </div>
    </div>

    <div class="tabs">
      <button class="tab-btn ${activeTab === 'list' ? 'active' : ''}" data-tab="list">كل الامتحانات (${exams.length})</button>
      <button class="tab-btn ${activeTab === 'generate' ? 'active' : ''}" data-tab="generate">توليد بالذكاء الاصطناعي</button>
      <button class="tab-btn ${activeTab === 'manual' ? 'active' : ''}" data-tab="manual">إنشاء يدوي متكامل</button>
      <button class="tab-btn ${activeTab === 'import' ? 'active' : ''}" data-tab="import">استيراد JSON / NotebookLM</button>
    </div>

    <div id="ef-body"></div>
  `;

  document.getElementById('btn-quick-manual').onclick = () => { activeTab = 'manual'; render(); };
  root.querySelectorAll('[data-tab]').forEach((b) => b.onclick = () => { activeTab = b.dataset.tab; render(); });

  const box = document.getElementById('ef-body');
  if (activeTab === 'list') renderList(box);
  else if (activeTab === 'generate') renderAiGenerator(box);
  else if (activeTab === 'manual') renderManualBuilder(box);
  else renderImporter(box);
}

function renderList(box) {
  if (!exams.length) {
    box.innerHTML = `<div class="card">${emptyStateHtml({
      icon: 'sparkles',
      title: 'لا توجد امتحانات بعد',
      message: 'يمكنك إنشاء امتحان يدوي الآن فوراً أو توليده بالذكاء الاصطناعي من مصادرك المعتمدة أو استيراد JSON من NotebookLM.',
      actionHtml: `<div class="flex gap-2"><button class="btn btn-primary btn-sm" id="go-manual">إنشاء يدوي</button><button class="btn btn-secondary btn-sm" id="go-ai">توليد ذكي</button></div>`,
    })}</div>`;
    box.querySelector('#go-manual')?.addEventListener('click', () => { activeTab = 'manual'; render(); });
    box.querySelector('#go-ai')?.addEventListener('click', () => { activeTab = 'generate'; render(); });
    return;
  }

  box.innerHTML = `<div class="grid grid-2">${exams.map((ex) => {
    const st = EXAM_STATUS_LABELS[ex.status] || { ar: ex.status, badge: 'badge-muted' };
    const cat = EXAM_CATEGORY_LABELS[ex.category]?.ar || ex.category;
    const latestAttempt = (ex.exam_attempts || []).sort((a, b) => b.attempt_number - a.attempt_number)[0];
    return `
      <div class="card flex flex-col gap-3">
        <div class="flex items-start justify-between gap-2">
          <div>
            <h3 class="card-title">${escapeHtml(ex.title)}</h3>
            <div class="text-xs text-muted">${escapeHtml(ex.subjects?.name_ar || 'عام')} • ${escapeHtml(cat)} • ${ex.generation_mode}</div>
          </div>
          <span class="badge ${st.badge}">${escapeHtml(st.ar)}</span>
        </div>
        <div class="flex flex-wrap gap-2 text-xs text-secondary">
          <span class="badge badge-muted">${ex.question_count} سؤال</span>
          <span class="badge badge-muted">${ex.total_marks} درجة</span>
          <span class="badge badge-muted">${ex.duration_minutes} دقيقة</span>
          <span class="badge badge-muted">${formatDate(ex.created_at)}</span>
        </div>
        ${latestAttempt?.status === 'graded' ? `<div class="text-xs">آخر نتيجة: <strong class="text-success">${latestAttempt.total_score}/${latestAttempt.max_score} (${formatPct(latestAttempt.percentage)})</strong></div>` : ''}
        <div class="flex flex-wrap gap-2 mt-1">
          ${ex.status === 'draft' ? `<button class="btn btn-success btn-sm" data-publish="${ex.id}">نشر وتجهيز</button>` : ''}
          <button class="btn btn-secondary btn-sm" data-preview="${ex.id}">معاينة</button>
          ${ex.question_count > 0 ? `<a href="exam-player.html?exam=${ex.id}" class="btn btn-primary btn-sm">${latestAttempt?.status === 'in_progress' ? 'استكمال الامتحان' : 'بدء الامتحان'}</a>` : ''}
          ${latestAttempt && latestAttempt.status !== 'in_progress' ? `<a href="exam-results.html?attempt=${latestAttempt.id}" class="btn btn-secondary btn-sm">النتائج والتصحيح</a>` : ''}
          <button class="btn btn-danger btn-sm" data-del="${ex.id}">حذف</button>
        </div>
      </div>
    `;
  }).join('')}</div>`;

  box.querySelectorAll('[data-publish]').forEach((b) => b.onclick = async () => {
    await publishExam(b.dataset.publish);
    toast('تم نشر الامتحان وأصبح جاهزاً للحل.', 'success');
    refresh();
  });
  box.querySelectorAll('[data-preview]').forEach((b) => b.onclick = () => openPreviewModal(exams.find((x) => x.id === b.dataset.preview)));
  box.querySelectorAll('[data-del]').forEach((b) => b.onclick = async () => {
    if (await confirmDialog({ message: 'هل تريد حذف هذا الامتحان نهائياً؟', danger: true })) {
      await getSupabase().from('exams').delete().eq('id', b.dataset.del);
      toast('تم حذف الامتحان.', 'success');
      refresh();
    }
  });
}

function renderAiGenerator(box) {
  const connected = providers.filter((p) => p.connection_status === 'connected');
  box.innerHTML = `
    <div class="card">
      ${!connected.length ? `<div class="alert alert-warning mb-3">لا يوجد مزود ذكاء اصطناعي متصل حالياً (حالته: connected). يمكنك ضبط المفتاح السري في Supabase Edge Functions ← Secrets ثم فحص الاتصال من <a href="ai-hub.html" style="text-decoration:underline">مركز الذكاء الاصطناعي</a>، أو استخدام التبويب «إنشاء يدوي» / «استيراد JSON».</div>` : ''}
      <form id="ai-exam-form">
        <div class="form-row">
          <div class="form-group"><label class="form-label">عنوان الامتحان</label><input name="title" class="form-control" placeholder="سيُنشأ تلقائياً إن تُرك فارغاً" /></div>
          <div class="form-group"><label class="form-label">المادة *</label><select name="subject_id" id="ai-sub" class="form-select" required>${subjects.map((s) => `<option value="${s.id}">${escapeHtml(s.name_ar)}</option>`).join('')}</select></div>
        </div>
        <div class="form-row">
          <div class="form-group"><label class="form-label">فئة الامتحان</label><select name="category" class="form-select">${Object.entries(EXAM_CATEGORY_LABELS).map(([k, v]) => `<option value="${k}">${escapeHtml(v.ar)}</option>`).join('')}</select></div>
          <div class="form-group"><label class="form-label">الوضع</label><select name="generation_mode" class="form-select"><option value="manual">توليد يدوي موجه</option><option value="personalized">امتحان علاجي لنقاط الضعف (${mistakes.length} خطأ)</option></select></div>
        </div>
        <div class="form-row">
          <div class="form-group"><label class="form-label">عدد الأسئلة</label><input name="question_count" type="number" min="1" max="50" class="form-control" value="10" /></div>
          <div class="form-group"><label class="form-label">المدة (دقيقة)</label><input name="duration_minutes" type="number" min="5" max="240" class="form-control" value="30" /></div>
        </div>
        <div class="form-row">
          <div class="form-group"><label class="form-label">مستوى الصعوبة</label><select name="difficulty" class="form-select"><option value="easy">سهل</option><option value="medium" selected>متوسط</option><option value="hard">صعب</option><option value="expert">متقدم</option></select></div>
          <div class="form-group"><label class="form-label">مزود الذكاء الاصطناعي</label><select name="provider_id" id="ai-prov" class="form-select">${providers.filter((p) => p.provider_type !== 'notebooklm_assisted').map((p) => `<option value="${p.id}">${escapeHtml(p.name)} (${escapeHtml(p.connection_status)})</option>`).join('')}</select></div>
        </div>
        <div class="form-group">
          <label class="form-label">أنواع الأسئلة</label>
          <div class="flex flex-wrap gap-3">
            ${[['mcq', 'اختيار من متعدد'], ['true_false', 'صح أو خطأ'], ['fill_blank', 'أكمل الفراغ'], ['short_answer', 'إجابة قصيرة'], ['essay', 'مقالي'], ['math_problem', 'مسألة رياضيات'], ['physics_calculation', 'حساب فيزياء'], ['chemistry_calculation', 'حساب كيمياء']].map(([k, l]) => `
              <label class="form-check text-sm"><input type="checkbox" name="qtypes" value="${k}" ${['mcq', 'true_false'].includes(k) ? 'checked' : ''} /> ${l}</label>
            `).join('')}
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">المحاضرات المشمولة *</label>
          <div id="ai-lectures-box" class="flex flex-col gap-1" style="max-height:190px;overflow-y:auto;padding:0.75rem;border:1px solid var(--border-default);border-radius:var(--radius-sm)"></div>
        </div>
        <div class="flex flex-wrap gap-4 mb-3">
          <label class="form-check text-sm"><input type="checkbox" name="include_unstudied" /> أوافق صراحةً على تضمين محاضرات غير مكتملة الدراسة</label>
          <label class="form-check text-sm"><input type="checkbox" name="auto_publish" checked /> نشر الامتحان تلقائياً بعد التوليد</label>
        </div>
        <div class="form-group"><label class="form-label">تعليمات إضافية</label><textarea name="custom_instructions" class="form-textarea" placeholder="مثال: ركز على القوانين والمسائل التطبيقية..."></textarea></div>
        <button type="submit" class="btn btn-primary btn-lg" id="btn-gen-ai">توليد الامتحان عبر الخادم</button>
      </form>
      <div id="ai-gen-status" class="mt-3"></div>
    </div>
  `;

  const subSel = box.querySelector('#ai-sub');
  const lecBox = box.querySelector('#ai-lectures-box');
  const syncLecs = () => {
    const list = lectures.filter((l) => l.subject_id === subSel.value);
    lecBox.innerHTML = list.length ? list.map((l) => {
      const hasSrc = sources.some((s) => s.lecture_id === l.id);
      return `<label class="form-check text-sm"><input type="checkbox" class="ai-lec-chk" value="${l.id}" ${l.is_exam_ready ? 'checked' : ''} /> ${escapeHtml(l.title)} ${l.is_exam_ready ? '<span class="badge badge-success">جاهزة</span>' : '<span class="badge badge-warning">غير مكتملة</span>'} ${hasSrc ? '<span class="badge badge-blue">مصدر معتمد</span>' : '<span class="badge badge-muted">بدون مصدر معتمد</span>'}</label>`;
    }).join('') : '<span class="text-xs text-muted">لا توجد محاضرات لهذه المادة بعد.</span>';
  };
  subSel.onchange = syncLecs; syncLecs();

  box.querySelector('#ai-exam-form').onsubmit = async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    const lecture_ids = Array.from(box.querySelectorAll('.ai-lec-chk:checked')).map((c) => c.value);
    const question_types = Array.from(form.querySelectorAll('[name="qtypes"]:checked')).map((c) => c.value);
    const statusBox = box.querySelector('#ai-gen-status');
    const btn = box.querySelector('#btn-gen-ai');
    if (!lecture_ids.length) return toast('اختر محاضرة واحدة على الأقل.', 'warning');

    btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> جارٍ التوليد عبر Edge Function...';
    statusBox.innerHTML = `<div class="alert alert-info">جارٍ استدعاء المزود والتحقق من المصادر المعتمدة...</div>`;
    try {
      const res = await generateExamWithAI({
        title: fd.get('title'),
        subject_id: fd.get('subject_id'),
        lecture_ids,
        category: fd.get('category'),
        generation_mode: fd.get('generation_mode'),
        question_types: question_types.length ? question_types : ['mcq'],
        difficulty: fd.get('difficulty'),
        question_count: Number(fd.get('question_count')) || 10,
        duration_minutes: Number(fd.get('duration_minutes')) || 30,
        provider_id: fd.get('provider_id'),
        custom_instructions: fd.get('custom_instructions') || '',
        include_unstudied: form.include_unstudied.checked,
        auto_publish: form.auto_publish.checked,
        idempotency_key: `exam_${fd.get('subject_id')}_${Date.now()}_${uid().slice(0, 6)}`,
      });
      toast(`تم توليد الامتحان بنجاح (${res.data.questions_created} سؤال)!`, 'success');
      activeTab = 'list';
      refresh();
    } catch (err) {
      statusBox.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
      btn.disabled = false; btn.textContent = 'توليد الامتحان عبر الخادم';
    }
  };
}

function renderManualBuilder(box) {
  let draftQuestions = [];

  const drawDraft = () => {
    const listEl = box.querySelector('#draft-q-list');
    listEl.innerHTML = draftQuestions.length ? draftQuestions.map((q, i) => `
      <div class="mini-list-item" style="align-items:flex-start">
        <div style="flex:1">
          <div class="font-semibold text-sm">${i + 1}. ${escapeHtml(q.question_text)}</div>
          <div class="text-xs text-muted">${escapeHtml(QUESTION_TYPE_LABELS[q.question_type]?.ar || q.question_type)} • ${q.marks} درجة • الإجابة: ${escapeHtml(String(q.correct_answer))}</div>
        </div>
        <button type="button" class="btn btn-danger btn-sm" data-rm-q="${i}">إزالة</button>
      </div>
    `).join('') : '<div class="text-xs text-muted">لم تتم إضافة أسئلة بعد. أضف سؤالاً باستخدام النموذج أدناه.</div>';
    listEl.querySelectorAll('[data-rm-q]').forEach((b) => b.onclick = () => { draftQuestions.splice(Number(b.dataset.rmQ), 1); drawDraft(); });
  };

  box.innerHTML = `
    <div class="grid grid-12">
      <div class="card col-span-5">
        <h3 class="card-title mb-3">بيانات الامتحان</h3>
        <div class="form-group"><label class="form-label">عنوان الامتحان *</label><input id="mn-title" class="form-control" placeholder="اختبار المحاضرة الأولى" /></div>
        <div class="form-row">
          <div class="form-group"><label class="form-label">المادة *</label><select id="mn-sub" class="form-select">${subjects.map((s) => `<option value="${s.id}">${escapeHtml(s.name_ar)}</option>`).join('')}</select></div>
          <div class="form-group"><label class="form-label">الفئة</label><select id="mn-cat" class="form-select">${Object.entries(EXAM_CATEGORY_LABELS).map(([k, v]) => `<option value="${k}">${escapeHtml(v.ar)}</option>`).join('')}</select></div>
        </div>
        <div class="form-row">
          <div class="form-group"><label class="form-label">المدة (دقيقة)</label><input id="mn-dur" type="number" min="1" class="form-control" value="20" /></div>
          <div class="form-group"><label class="form-label">ربط بمحاضرة</label><select id="mn-lec" class="form-select"><option value="">— اختياري —</option>${lectures.map((l) => `<option value="${l.id}">${escapeHtml(l.title)}</option>`).join('')}</select></div>
        </div>
        <div class="form-group"><label class="form-label">ربط بمصدر معتمد (للتتبع)</label><select id="mn-src" class="form-select"><option value="">— اختياري —</option>${sources.map((s) => `<option value="${s.id}">${escapeHtml(s.title)}</option>`).join('')}</select></div>
        <h4 class="text-sm font-bold mt-3 mb-2">الأسئلة المضافة</h4>
        <div id="draft-q-list" class="mini-list mb-3"></div>
        <button class="btn btn-primary w-full" id="btn-save-manual-exam">حفظ ونشر الامتحان</button>
      </div>

      <div class="card col-span-7">
        <h3 class="card-title mb-3">إضافة سؤال جديد للامتحان</h3>
        <div class="form-row">
          <div class="form-group"><label class="form-label">نوع السؤال</label><select id="q-type" class="form-select">
            <option value="mcq">اختيار من متعدد (MCQ)</option>
            <option value="true_false">صح أو خطأ</option>
            <option value="fill_blank">أكمل الفراغ</option>
            <option value="math_problem">مسألة حسابية / رياضيات</option>
            <option value="short_answer">إجابة قصيرة</option>
            <option value="essay">مقالي</option>
          </select></div>
          <div class="form-group"><label class="form-label">الدرجة</label><input id="q-marks" type="number" step="0.5" min="0.5" class="form-control" value="1" /></div>
        </div>
        <div class="form-group"><label class="form-label">نص السؤال *</label><textarea id="q-text" class="form-textarea" placeholder="اكتب السؤال هنا (يدعم صيغ LaTeX مثل $E=mc^2$)"></textarea></div>
        <div id="q-opts-area">
          <div class="form-row">
            <div class="form-group"><label class="form-label">خيار A</label><input id="opt-a" class="form-control" /></div>
            <div class="form-group"><label class="form-label">خيار B</label><input id="opt-b" class="form-control" /></div>
            <div class="form-group"><label class="form-label">خيار C</label><input id="opt-c" class="form-control" /></div>
            <div class="form-group"><label class="form-label">خيار D</label><input id="opt-d" class="form-control" /></div>
          </div>
        </div>
        <div class="form-row">
          <div class="form-group"><label class="form-label">الإجابة الصحيحة / النموذجية *</label><input id="q-ans" class="form-control" placeholder="A أو true أو القيمة العددية" /></div>
          <div class="form-group"><label class="form-label">الموضوع (Topic)</label><input id="q-topic" class="form-control" placeholder="مثال: قانون أوم" /></div>
        </div>
        <div class="form-row">
          <div class="form-group"><label class="form-label">سماحية عددية (اختياري للمسائل)</label><input id="q-tol" type="number" step="0.01" class="form-control" placeholder="0.05" /></div>
          <div class="form-group"><label class="form-label">الشرح والتوضيح</label><input id="q-exp" class="form-control" /></div>
        </div>
        <button type="button" class="btn btn-secondary" id="btn-add-draft-q">+ إضافة السؤال للقائمة</button>
      </div>
    </div>
  `;

  const typeSel = box.querySelector('#q-type');
  const optsArea = box.querySelector('#q-opts-area');
  typeSel.onchange = () => {
    optsArea.style.display = typeSel.value === 'mcq' ? 'block' : 'none';
    if (typeSel.value === 'true_false') box.querySelector('#q-ans').placeholder = 'true أو false';
  };

  box.querySelector('#btn-add-draft-q').onclick = () => {
    const qType = typeSel.value;
    const text = box.querySelector('#q-text').value.trim();
    const ans = box.querySelector('#q-ans').value.trim();
    if (!text || !ans) return toast('نص السؤال والإجابة الصحيحة مطلوبان.', 'warning');

    let options = [];
    if (qType === 'mcq') {
      options = ['a', 'b', 'c', 'd']
        .map((k) => ({ option_key: k.toUpperCase(), option_text: box.querySelector(`#opt-${k}`).value.trim() }))
        .filter((o) => o.option_text);
      if (options.length < 2) return toast('أضف خيارين على الأقل لسؤال الاختيار من متعدد.', 'warning');
    } else if (qType === 'true_false') {
      options = [{ option_key: 'true', option_text: 'صح (True)' }, { option_key: 'false', option_text: 'خطأ (False)' }];
    }

    draftQuestions.push({
      question_type: qType,
      question_text: text,
      options,
      correct_answer: ans,
      marks: Number(box.querySelector('#q-marks').value) || 1,
      topic: box.querySelector('#q-topic').value.trim() || null,
      numeric_tolerance: box.querySelector('#q-tol').value,
      explanation: box.querySelector('#q-exp').value.trim() || null,
    });
    box.querySelector('#q-text').value = '';
    box.querySelector('#q-ans').value = '';
    box.querySelector('#q-exp').value = '';
    ['a', 'b', 'c', 'd'].forEach((k) => { box.querySelector(`#opt-${k}`).value = ''; });
    drawDraft();
    toast('تمت إضافة السؤال للقائمة.', 'info');
  };

  box.querySelector('#btn-save-manual-exam').onclick = async (e) => {
    const title = box.querySelector('#mn-title').value.trim();
    if (!title) return toast('أدخل عنوان الامتحان.', 'warning');
    if (!draftQuestions.length) return toast('أضف سؤالاً واحداً على الأقل.', 'warning');
    const btn = e.currentTarget;
    btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> جارٍ الحفظ...';
    try {
      await createExamWithQuestions({
        title,
        subject_id: box.querySelector('#mn-sub').value,
        category: box.querySelector('#mn-cat').value,
        generation_mode: 'manual',
        duration_minutes: Number(box.querySelector('#mn-dur').value) || 20,
        lecture_ids: box.querySelector('#mn-lec').value ? [box.querySelector('#mn-lec').value] : [],
        source_ids: box.querySelector('#mn-src').value ? [box.querySelector('#mn-src').value] : [],
        questions: draftQuestions,
        publishImmediately: true,
      });
      toast('تم حفظ الامتحان ومفاتيح الإجابات المحمية بنجاح!', 'success');
      activeTab = 'list';
      refresh();
    } catch (err) {
      toast(err.message, 'error');
      btn.disabled = false; btn.textContent = 'حفظ ونشر الامتحان';
    }
  };
  drawDraft();
}

function renderImporter(box) {
  box.innerHTML = `
    <div class="card">
      <h3 class="card-title mb-2">استيراد امتحان من JSON (متوافق مع مسار NotebookLM المُساعد)</h3>
      <p class="text-xs text-secondary mb-3">الصق مخرجات JSON وسيتم التحقق من بنيتها وحفظ الأسئلة ومفاتيح الإجابات المحمية في قاعدة البيانات مباشرةً.</p>
      <div class="form-row">
        <div class="form-group"><label class="form-label">المادة *</label><select id="imp-sub" class="form-select">${subjects.map((s) => `<option value="${s.id}">${escapeHtml(s.name_ar)}</option>`).join('')}</select></div>
        <div class="form-group"><label class="form-label">ربط بمصدر معتمد</label><select id="imp-src" class="form-select"><option value="">— اختياري —</option>${sources.map((s) => `<option value="${s.id}">${escapeHtml(s.title)}</option>`).join('')}</select></div>
      </div>
      <div class="form-group">
        <label class="form-label">بيانات JSON</label>
        <textarea id="imp-json" class="form-textarea font-mono" style="min-height:240px" dir="ltr" placeholder='{"title":"امتحان مستورد","duration_minutes":20,"questions":[...]}'></textarea>
      </div>
      <button class="btn btn-primary" id="btn-do-import">تحقق واستيراد الامتحان</button>
    </div>
  `;
  box.querySelector('#btn-do-import').onclick = async () => {
    try {
      const raw = box.querySelector('#imp-json').value.trim();
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed.questions) || !parsed.questions.length) throw new Error('حقل questions غير موجود أو فارغ.');
      await createExamWithQuestions({
        title: parsed.title || 'امتحان مستورد',
        subject_id: box.querySelector('#imp-sub').value,
        category: parsed.category || 'custom',
        generation_mode: 'imported',
        duration_minutes: Number(parsed.duration_minutes) || 30,
        source_ids: box.querySelector('#imp-src').value ? [box.querySelector('#imp-src').value] : [],
        questions: parsed.questions,
        publishImmediately: true,
      });
      toast(`تم استيراد ${parsed.questions.length} سؤال بنجاح!`, 'success');
      activeTab = 'list';
      refresh();
    } catch (err) {
      toast(`خطأ في الاستيراد: ${err.message}`, 'error');
    }
  };
}

async function openPreviewModal(exam) {
  if (!exam) return;
  const { data: rows, error } = await getSupabase()
    .from('exam_questions')
    .select('question_order,marks,questions(id,question_type,question_text,difficulty,topic,source_verified,question_options(option_key,option_text,display_order))')
    .eq('exam_id', exam.id)
    .order('question_order', { ascending: true });

  if (error) return toast(error.message, 'error');
  openModal({
    title: `معاينة الامتحان — ${exam.title}`,
    size: 'lg',
    bodyHtml: `
      <div class="flex flex-wrap gap-2 mb-3">
        <span class="badge badge-blue">${escapeHtml(exam.subjects?.name_ar || 'عام')}</span>
        <span class="badge badge-purple">${exam.question_count} سؤال</span>
        <span class="badge badge-muted">${exam.total_marks} درجة</span>
        <span class="badge badge-muted">${exam.duration_minutes} دقيقة</span>
        <span class="badge badge-warning">مفاتيح الإجابات مخفية لحماية النزاهة</span>
      </div>
      ${(rows || []).length ? `<div class="mini-list">${rows.map((r) => {
        const q = r.questions;
        const opts = (q?.question_options || []).sort((a, b) => a.display_order - b.display_order);
        return `
          <div class="mini-list-item" style="flex-direction:column;align-items:flex-start;gap:0.4rem">
            <div class="flex items-center justify-between w-full flex-wrap gap-1">
              <strong class="text-sm">س${r.question_order}: ${escapeHtml(QUESTION_TYPE_LABELS[q?.question_type]?.ar || q?.question_type || '')}</strong>
              <span class="badge badge-muted">${r.marks} درجة • ${escapeHtml(q?.difficulty || 'medium')} ${q?.source_verified ? '• موثق بالمصدر' : ''}</span>
            </div>
            <div class="text-sm">${escapeHtml(q?.question_text || '')}</div>
            ${opts.length ? `<div class="flex flex-wrap gap-2 text-xs text-secondary">${opts.map((o) => `<span><strong>${escapeHtml(o.option_key)}:</strong> ${escapeHtml(o.option_text)}</span>`).join(' • ')}</div>` : ''}
          </div>
        `;
      }).join('')}</div>` : '<p class="text-sm text-muted">لا توجد أسئلة داخل هذا الامتحان.</p>'}
    `,
    footerHtml: `
      <button class="btn btn-secondary" data-close-modal>إغلاق</button>
      ${exam.question_count > 0 ? `<a href="exam-player.html?exam=${exam.id}" class="btn btn-primary">بدء الامتحان الآن</a>` : ''}
    `,
  });
}

refresh();
