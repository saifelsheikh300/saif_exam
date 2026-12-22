/**
 * Saif Exam — AI Integration Hub (Honest Provider Registry, Health Checks, Jobs, NotebookLM Export, MCP)
 */
import { mountShell } from '../components/shell.js';
import { openModal, toast, emptyStateHtml } from '../components/ui.js';
import { listSubjects, listLectures } from '../services/academic-service.js';
import { listSources } from '../services/library-service.js';
import {
  listProviders, saveProvider, addProviderModel, checkProviderHealth,
  listAiJobs, listAiUsageLogs, buildNotebookLmExportPackage,
} from '../services/ai-service.js';
import { escapeHtml, downloadTextFile } from '../utils/dom.js';
import { formatDate } from '../utils/format.js';

const shell = await mountShell({ activePage: 'ai-hub', pageTitle: 'مركز الذكاء الاصطناعي' });
if (!shell) throw new Error('Redirecting');
const root = shell.root;

let providers = [];
let jobs = [];
let usageLogs = [];
let subjects = [];
let lectures = [];
let sources = [];
let activeTab = 'providers';

const STATUS_META = {
  connected: { ar: 'متصل ✓', cls: 'badge-success', dot: 'success' },
  unconfigured: { ar: 'غير مهيأ (ينتظر المفتاح السري)', cls: 'badge-warning', dot: 'warning' },
  error: { ar: 'خطأ في الاتصال', cls: 'badge-error', dot: 'error' },
  assisted_only: { ar: 'استيراد وتصدير مُساعد', cls: 'badge-purple', dot: 'blue' },
  checking: { ar: 'جارٍ الفحص...', cls: 'badge-blue', dot: 'blue' },
};

async function refresh() {
  try {
    [providers, jobs, usageLogs, subjects, lectures, sources] = await Promise.all([
      listProviders(),
      listAiJobs(25),
      listAiUsageLogs(30),
      listSubjects(),
      listLectures(),
      listSources({ approvalStatus: 'approved' }),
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
        <h1 class="page-title">مركز الذكاء الاصطناعي والمزودين</h1>
        <p class="page-subtitle">جميع المفاتيح السرية تُحفظ في Supabase Edge Function Secrets فقط — لا تصل للمتصفح إطلاقاً.</p>
      </div>
      <div class="page-actions">
        <a href="prompt-studio.html" class="btn btn-secondary">استوديو الأوامر</a>
        <button class="btn btn-primary" id="btn-add-provider">+ إضافة مزود / MCP مخصص</button>
      </div>
    </div>

    <div class="alert alert-info mb-3">
      <span>لربط أي مزود رسمي (OpenAI / Claude / Gemini / Vercel AI Gateway)، أضف المفتاح السري داخل لوحة تحكم Supabase مشروع <strong>saif-exam</strong> ← <em>Edge Functions → Secrets</em> ثم اضغط زر «فحص الاتصال». لا تلصق مفاتيح سرية داخل الدردشة.</span>
    </div>

    <div class="tabs">
      <button class="tab-btn ${activeTab === 'providers' ? 'active' : ''}" data-tab="providers">سجل المزودين (${providers.length})</button>
      <button class="tab-btn ${activeTab === 'notebooklm' ? 'active' : ''}" data-tab="notebooklm">مسار NotebookLM المُساعد</button>
      <button class="tab-btn ${activeTab === 'jobs' ? 'active' : ''}" data-tab="jobs">المهام غير المتزامنة (${jobs.length})</button>
      <button class="tab-btn ${activeTab === 'usage' ? 'active' : ''}" data-tab="usage">سجل الاستخدام (${usageLogs.length})</button>
    </div>

    <div id="tab-content"></div>
  `;

  document.getElementById('btn-add-provider').onclick = () => openProviderModal();
  root.querySelectorAll('[data-tab]').forEach((b) => b.onclick = () => { activeTab = b.dataset.tab; render(); });

  const box = document.getElementById('tab-content');
  if (activeTab === 'providers') renderProviders(box);
  else if (activeTab === 'notebooklm') renderNotebookLm(box);
  else if (activeTab === 'jobs') renderJobs(box);
  else renderUsage(box);
}

function renderProviders(box) {
  box.innerHTML = `
    <div class="grid grid-2">
      ${providers.map((p) => {
        const st = STATUS_META[p.connection_status] || STATUS_META.unconfigured;
        const caps = Object.entries(p.capabilities || {}).filter(([, v]) => v).map(([k]) => k);
        return `
          <div class="card flex flex-col gap-3">
            <div class="flex items-start justify-between gap-2">
              <div>
                <div class="flex items-center gap-2">
                  <span class="status-dot ${st.dot}"></span>
                  <h3 class="card-title">${escapeHtml(p.name)}</h3>
                  ${p.is_default ? '<span class="badge badge-blue">افتراضي</span>' : ''}
                </div>
                <div class="text-xs text-muted mt-1 font-mono">${escapeHtml(p.provider_type)} • ${escapeHtml(p.connection_method)}</div>
              </div>
              <span class="badge ${st.cls}">${st.ar}</span>
            </div>

            ${p.secret_env_name ? `<div class="text-xs text-secondary">متغير السر المطلوب: <code class="font-mono">${escapeHtml(p.secret_env_name)}</code></div>` : ''}
            ${p.setup_instructions ? `<p class="text-xs text-secondary">${escapeHtml(p.setup_instructions)}</p>` : ''}
            ${p.last_error ? `<div class="alert alert-error text-xs">${escapeHtml(p.last_error)}</div>` : ''}

            <div class="flex flex-wrap gap-1">
              ${caps.map((c) => `<span class="badge badge-muted">${escapeHtml(c)}</span>`).join('')}
            </div>

            <div>
              <div class="text-xs font-semibold text-secondary mb-1">الموديلات المُعرّفة (${p.ai_models?.length || 0}):</div>
              <div class="flex flex-wrap gap-1">
                ${(p.ai_models || []).length ? p.ai_models.map((m) => `<span class="badge badge-blue font-mono">${escapeHtml(m.model_id)}</span>`).join('') : '<span class="text-xs text-muted">تُجلب تلقائياً عند نجاح فحص الاتصال أو يمكنك إضافتها يدوياً.</span>'}
              </div>
            </div>

            <div class="flex flex-wrap gap-2 mt-1">
              ${p.provider_type !== 'notebooklm_assisted' ? `
                <button class="btn btn-primary btn-sm" data-check="${p.id}">فحص الاتصال وجلب الموديلات</button>
                <button class="btn btn-secondary btn-sm" data-addmodel="${p.id}">+ إضافة موديل</button>
              ` : `<button class="btn btn-primary btn-sm" data-goto-nlm>فتح أداة التصدير/الاستيراد</button>`}
              <button class="btn btn-ghost btn-sm" data-default="${p.id}" ${p.is_default ? 'disabled' : ''}>تعيين كافتراضي</button>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;

  box.querySelectorAll('[data-check]').forEach((b) => b.onclick = async () => {
    const old = b.textContent;
    b.disabled = true; b.innerHTML = '<span class="spinner"></span> فحص...';
    try {
      const res = await checkProviderHealth(b.dataset.check);
      toast(res.data?.status === 'connected' ? `تم الاتصال! اكتُشف ${res.data.models_discovered?.length || 0} موديل.` : (res.data?.message || res.data?.error || 'المزود غير مهيأ بعد.'), res.data?.status === 'connected' ? 'success' : 'warning');
      refresh();
    } catch (err) {
      toast(err.message, 'error');
      b.disabled = false; b.textContent = old;
    }
  });

  box.querySelectorAll('[data-addmodel]').forEach((b) => b.onclick = () => {
    const p = providers.find((x) => x.id === b.dataset.addmodel);
    const { el, close } = openModal({
      title: `إضافة معرّف موديل حقيقي — ${p.name}`,
      bodyHtml: `
        <div class="form-group">
          <label class="form-label">معرّف الموديل الرسمي (Model ID)</label>
          <input id="mdl-id" class="form-control" dir="ltr" placeholder="أدخل المعرّف الرسمي من توثيق المزود" />
        </div>
        <div class="form-group">
          <label class="form-label">اسم العرض</label>
          <input id="mdl-name" class="form-control" dir="ltr" />
        </div>
      `,
      footerHtml: `<button class="btn btn-secondary" data-close-modal>إلغاء</button><button class="btn btn-primary" id="btn-save-mdl">حفظ</button>`,
    });
    el.querySelector('#btn-save-mdl').onclick = async () => {
      const mid = el.querySelector('#mdl-id').value.trim();
      if (!mid) return toast('معرّف الموديل مطلوب.', 'warning');
      await addProviderModel(p.id, mid, el.querySelector('#mdl-name').value.trim());
      toast('تمت إضافة الموديل.', 'success');
      close(); refresh();
    };
  });

  box.querySelectorAll('[data-default]').forEach((b) => b.onclick = async () => {
    const target = providers.find((x) => x.id === b.dataset.default);
    for (const p of providers) {
      if (p.is_default && p.id !== target.id) await saveProvider({ ...p, is_default: false }, p.id);
    }
    await saveProvider({ ...target, is_default: true }, target.id);
    toast('تم تعيين المزود الافتراضي.', 'success');
    refresh();
  });

  box.querySelector('[data-goto-nlm]')?.addEventListener('click', () => { activeTab = 'notebooklm'; render(); });
}

function renderNotebookLm(box) {
  box.innerHTML = `
    <div class="card">
      <div class="alert alert-warning mb-3">
        <span>توضيح تقني صادق: نسخة Google NotebookLM الفردية لا توفر واجهة API عامة للتكامل المباشر. لذا توفر منصة سيف مساراً رسمياً آمناً من 3 خطوات: تصدير المصادر المعتمدة ← استخدام NotebookLM خارجياً ← استيراد الأسئلة الناتجة والتحقق منها في مصنع الامتحانات.</span>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label class="form-label">اختر المادة</label>
          <select id="nlm-sub" class="form-select">${subjects.map((s) => `<option value="${s.id}">${escapeHtml(s.name_ar)}</option>`).join('')}</select>
        </div>
      </div>
      <div class="flex flex-wrap gap-2">
        <button class="btn btn-primary" id="btn-export-nlm">تصدير حزمة المصادر المعتمدة (.md)</button>
        <a href="exam-factory.html?mode=import" class="btn btn-secondary">استيراد امتحان من JSON</a>
      </div>
      <p class="text-xs text-muted mt-3">المصادر المعتمدة المتاحة حالياً: <strong>${sources.length}</strong> مصدر معتمد.</p>
    </div>
  `;
  box.querySelector('#btn-export-nlm').onclick = () => {
    const sid = box.querySelector('#nlm-sub').value;
    const sub = subjects.find((s) => s.id === sid);
    const subLecs = lectures.filter((l) => l.subject_id === sid);
    const subSrcs = sources.filter((s) => s.subject_id === sid);
    if (!subSrcs.length) return toast('لا توجد مصادر معتمدة لهذه المادة بعد.', 'warning');
    const pkg = buildNotebookLmExportPackage({ subjectName: sub?.name_ar || 'المادة', lectures: subLecs, sources: subSrcs });
    downloadTextFile(`saif-exam-notebooklm-${sub?.code || 'pack'}.md`, pkg, 'text/markdown;charset=utf-8');
    toast('تم تصدير حزمة NotebookLM بنجاح.', 'success');
  };
}

function renderJobs(box) {
  box.innerHTML = `<div class="card">${jobs.length ? `
    <div class="table-wrap"><table class="data-table">
      <thead><tr><th>نوع المهمة</th><th>المزود</th><th>الموديل</th><th>الحالة</th><th>الوقت</th><th>التفاصيل</th></tr></thead>
      <tbody>${jobs.map((j) => `
        <tr>
          <td class="font-mono text-xs">${escapeHtml(j.job_type)}</td>
          <td>${escapeHtml(j.ai_providers?.name || '—')}</td>
          <td class="font-mono text-xs">${escapeHtml(j.model_id || '—')}</td>
          <td><span class="badge ${j.status === 'completed' ? 'badge-success' : j.status === 'failed' ? 'badge-error' : 'badge-warning'}">${escapeHtml(j.status)}</span></td>
          <td class="text-xs text-muted">${formatDate(j.created_at, true)}</td>
          <td class="text-xs">${escapeHtml(j.error_message || JSON.stringify(j.result_summary || {}))}</td>
        </tr>
      `).join('')}</tbody>
    </table></div>` : emptyStateHtml({ icon: 'sparkles', title: 'لا توجد مهام ذكاء اصطناعي بعد', message: 'عند توليد امتحان أو تحليل مصدر أو تصحيح مقالي، سيظهر سجل التنفيذ والحالة الحقيقية هنا.' })}</div>`;
}

function renderUsage(box) {
  box.innerHTML = `<div class="card">${usageLogs.length ? `
    <div class="table-wrap"><table class="data-table">
      <thead><tr><th>المهمة</th><th>المزود</th><th>الموديل</th><th>Tokens</th><th>الزمن</th><th>الحالة</th><th>التاريخ</th></tr></thead>
      <tbody>${usageLogs.map((u) => `
        <tr>
          <td class="font-mono text-xs">${escapeHtml(u.task_type)}</td>
          <td>${escapeHtml(u.ai_providers?.name || '—')}</td>
          <td class="font-mono text-xs">${escapeHtml(u.model_id || '—')}</td>
          <td class="num-tabular">${u.total_tokens ?? '—'}</td>
          <td class="num-tabular">${u.latency_ms ? `${u.latency_ms}ms` : '—'}</td>
          <td><span class="badge ${u.success ? 'badge-success' : 'badge-error'}">${u.success ? 'نجح' : escapeHtml(u.error_code || 'فشل')}</span></td>
          <td class="text-xs text-muted">${formatDate(u.created_at, true)}</td>
        </tr>
      `).join('')}</tbody>
    </table></div>` : emptyStateHtml({ icon: 'inbox', title: 'لا يوجد استهلاك مسجل', message: 'تُسجل استدعاءات المزودين وزمن الاستجابة وعدد Tokens تلقائياً هنا.' })}</div>`;
}

function openProviderModal() {
  const { el, close } = openModal({
    title: 'إضافة مزود ذكاء اصطناعي / خادم MCP مخصص',
    bodyHtml: `
      <form id="prov-form">
        <div class="form-row">
          <div class="form-group"><label class="form-label">الاسم *</label><input name="name" class="form-control" required placeholder="My OpenAI-Compatible API" /></div>
          <div class="form-group"><label class="form-label">المعرّف المختصر *</label><input name="provider_key" class="form-control" dir="ltr" required placeholder="custom_api_1" /></div>
        </div>
        <div class="form-row">
          <div class="form-group"><label class="form-label">النوع</label><select name="provider_type" class="form-select">
            <option value="openai_compatible">OpenAI-Compatible API</option>
            <option value="anthropic_compatible">Anthropic-Compatible API</option>
            <option value="google_compatible">Google-Compatible API</option>
            <option value="mcp_http">Authorized MCP Server (HTTP)</option>
            <option value="custom_http">Custom HTTPS Endpoint</option>
          </select></div>
          <div class="form-group"><label class="form-label">اسم متغير السر في Edge Secrets</label><input name="secret_env_name" class="form-control" dir="ltr" value="CUSTOM_AI_API_KEY" /></div>
        </div>
        <div class="form-group"><label class="form-label">Base URL (HTTPS)</label><input name="base_url" class="form-control" dir="ltr" placeholder="https://example.com/v1" /></div>
        <div class="form-group"><label class="form-label">ملاحظات الإعداد</label><textarea name="setup_instructions" class="form-textarea"></textarea></div>
      </form>
    `,
    footerHtml: `<button class="btn btn-secondary" data-close-modal>إلغاء</button><button class="btn btn-primary" id="btn-save-prov">حفظ المزود</button>`,
  });
  el.querySelector('#btn-save-prov').onclick = async () => {
    const fd = new FormData(el.querySelector('#prov-form'));
    const p = Object.fromEntries(fd.entries());
    try {
      await saveProvider({
        ...p,
        connection_method: p.provider_type === 'mcp_http' ? 'mcp_server' : 'edge_secret',
        capabilities: { question_generation: true, source_analysis: true, essay_grading: p.provider_type !== 'mcp_http' },
      });
      toast('تم إضافة المزود (بحالة غير مهيأ حتى تضبط المفتاح السري وتفحص الاتصال).', 'success');
      close(); refresh();
    } catch (err) { toast(err.message, 'error'); }
  };
}

refresh();
