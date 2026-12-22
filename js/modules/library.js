/**
 * Saif Exam — Module 04: Study Material Library (Private Bucket, Versions, Review & Approval)
 */
import { mountShell } from '../components/shell.js';
import { openModal, toast, confirmDialog, emptyStateHtml } from '../components/ui.js';
import { listSubjects, listLectures } from '../services/academic-service.js';
import {
  listSources, uploadSourceFile, saveManualTextSource, updateVersionTextAndChunks,
  setSourceApproval, getSignedFileUrl, listSourceVersions, analyzeSourceWithAI,
} from '../services/library-service.js';
import { escapeHtml, getParam } from '../utils/dom.js';
import { formatDate, formatBytes } from '../utils/format.js';

const shell = await mountShell({ activePage: 'library', pageTitle: 'مكتبة المصادر' });
if (!shell) throw new Error('Redirecting');
const root = shell.root;

let subjects = [];
let lectures = [];
let sources = [];
let filters = { subjectId: '', approvalStatus: '', search: '' };

const APPROVAL_BADGE = {
  approved: { ar: 'معتمد للامتحان', cls: 'badge-success' },
  pending: { ar: 'قيد المراجعة', cls: 'badge-warning' },
  rejected: { ar: 'مرفوض', cls: 'badge-error' },
  outdated: { ar: 'إصدار قديم', cls: 'badge-muted' },
};
const PROC_BADGE = {
  extracted: { ar: 'تم الاستخراج', cls: 'badge-success' },
  partial: { ar: 'استخراج جزئي', cls: 'badge-warning' },
  needs_ocr: { ar: 'يحتاج OCR / مراجعة نص', cls: 'badge-purple' },
  processing: { ar: 'قيد المعالجة', cls: 'badge-blue' },
  uploaded: { ar: 'تم الرفع', cls: 'badge-muted' },
  failed: { ar: 'فشل', cls: 'badge-error' },
};

async function refresh() {
  try {
    [subjects, lectures, sources] = await Promise.all([
      listSubjects(),
      listLectures(),
      listSources(filters),
    ]);
    render();
    if (getParam('upload') === '1') {
      history.replaceState(null, '', 'library.html');
      openUploadModal();
    }
  } catch (err) {
    root.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
  }
}

function render() {
  const approvedCount = sources.filter((s) => s.approval_status === 'approved').length;
  const needsOcrCount = sources.filter((s) => s.processing_status === 'needs_ocr').length;

  root.innerHTML = `
    <div class="page-header animate-in">
      <div>
        <h1 class="page-title">مكتبة المصادر الدراسية</h1>
        <p class="page-subtitle">ملفاتك محفوظة في حاوية Supabase Storage خاصة ومحمية. المصادر المعتمدة فقط تُستخدم افتراضياً لتوليد الامتحانات.</p>
      </div>
      <div class="page-actions">
        <button class="btn btn-secondary" id="btn-add-notes">+ إدخال نص/ملاحظات</button>
        <button class="btn btn-primary" id="btn-upload-source">↑ رفع ملف جديد</button>
      </div>
    </div>

    <div class="grid grid-3 mb-3">
      <div class="kpi-card" style="--kpi-color:#438CE8"><span class="kpi-label">إجمالي المصادر</span><div class="kpi-value">${sources.length}</div></div>
      <div class="kpi-card" style="--kpi-color:#22C55E"><span class="kpi-label">مصادر معتمدة</span><div class="kpi-value">${approvedCount}</div></div>
      <div class="kpi-card" style="--kpi-color:#8B5CF6"><span class="kpi-label">تحتاج مراجعة نص / OCR</span><div class="kpi-value">${needsOcrCount}</div></div>
    </div>

    <div class="filter-bar">
      <select class="form-select" id="f-sub">
        <option value="">كل المواد</option>
        ${subjects.map((s) => `<option value="${s.id}" ${filters.subjectId === s.id ? 'selected' : ''}>${escapeHtml(s.name_ar)}</option>`).join('')}
      </select>
      <select class="form-select" id="f-app">
        <option value="">كل حالات الاعتماد</option>
        <option value="approved" ${filters.approvalStatus === 'approved' ? 'selected' : ''}>معتمد</option>
        <option value="pending" ${filters.approvalStatus === 'pending' ? 'selected' : ''}>قيد المراجعة</option>
        <option value="rejected" ${filters.approvalStatus === 'rejected' ? 'selected' : ''}>مرفوض</option>
        <option value="outdated" ${filters.approvalStatus === 'outdated' ? 'selected' : ''}>قديم</option>
      </select>
      <input class="form-control" id="f-search" placeholder="بحث بعنوان المصدر..." value="${escapeHtml(filters.search)}" />
      <button class="btn btn-secondary btn-sm" id="btn-filter">تصفية</button>
    </div>

    <div class="card">
      ${sources.length ? `
        <div class="grid grid-2">
          ${sources.map((s) => {
            const ap = APPROVAL_BADGE[s.approval_status] || { ar: s.approval_status, cls: 'badge-muted' };
            const pr = PROC_BADGE[s.processing_status] || { ar: s.processing_status, cls: 'badge-muted' };
            const ver = s.current_version;
            return `
              <div class="card card-solid flex flex-col gap-2">
                <div class="flex items-start justify-between gap-2">
                  <div>
                    <h3 class="card-title">${escapeHtml(s.title)}</h3>
                    <div class="text-xs text-muted">${escapeHtml(s.subjects?.name_ar || '')} ${s.lectures?.title ? '• ' + escapeHtml(s.lectures.title) : ''} • v${s.version_count} • ${escapeHtml(s.source_type.toUpperCase())}</div>
                  </div>
                  <span class="badge ${ap.cls}">${ap.ar}</span>
                </div>
                <div class="flex flex-wrap gap-1">
                  <span class="badge ${pr.cls}">${pr.ar}</span>
                  ${ver?.file_size_bytes ? `<span class="badge badge-muted">${formatBytes(ver.file_size_bytes)}</span>` : ''}
                  <span class="badge badge-muted">${formatDate(s.created_at)}</span>
                </div>
                ${ver?.extraction_notes ? `<p class="text-xs text-secondary">${escapeHtml(ver.extraction_notes)}</p>` : ''}
                <div class="flex flex-wrap gap-2 mt-1">
                  <button class="btn btn-primary btn-sm" data-review="${s.id}">مراجعة النص والاعتماد</button>
                  <button class="btn btn-secondary btn-sm" data-versions="${s.id}">الإصدارات (${s.version_count})</button>
                  <button class="btn btn-secondary btn-sm" data-newver="${s.id}">رفع إصدار أحدث</button>
                  ${ver?.storage_path ? `<button class="btn btn-ghost btn-sm" data-download="${ver.storage_path}">معاينة الملف</button>` : ''}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      ` : emptyStateHtml({ icon: 'inbox', title: 'مكتبة المصادر فارغة', message: 'ارفع ملفاتك الدراسية (PDF, DOCX, TXT, CSV, صور) أو أدخل نص الملخص لتبدأ توليد امتحانات موثقة بالمصدر.', actionHtml: '<button class="btn btn-primary btn-sm" id="btn-empty-upload">↑ رفع أول مصدر</button>' })}
    </div>
  `;

  document.getElementById('btn-upload-source').onclick = () => openUploadModal();
  document.getElementById('btn-empty-upload')?.addEventListener('click', () => openUploadModal());
  document.getElementById('btn-add-notes').onclick = () => openManualTextModal();
  document.getElementById('btn-filter').onclick = () => {
    filters.subjectId = document.getElementById('f-sub').value;
    filters.approvalStatus = document.getElementById('f-app').value;
    filters.search = document.getElementById('f-search').value.trim();
    refresh();
  };

  root.querySelectorAll('[data-review]').forEach((b) => b.onclick = () => openReviewModal(sources.find((x) => x.id === b.dataset.review)));
  root.querySelectorAll('[data-versions]').forEach((b) => b.onclick = () => openVersionsModal(sources.find((x) => x.id === b.dataset.versions)));
  root.querySelectorAll('[data-newver]').forEach((b) => b.onclick = () => openUploadModal(sources.find((x) => x.id === b.dataset.newver)));
  root.querySelectorAll('[data-download]').forEach((b) => b.onclick = async () => {
    try {
      const url = await getSignedFileUrl(b.dataset.download);
      if (url) window.open(url, '_blank', 'noopener');
    } catch (err) { toast(err.message, 'error'); }
  });
}

function openUploadModal(existingSource = null) {
  const { el, close } = openModal({
    title: existingSource ? `رفع إصدار جديد — ${existingSource.title}` : 'رفع مصدر دراسي جديد',
    size: 'lg',
    bodyHtml: `
      <form id="up-form">
        ${!existingSource ? `
          <div class="form-group">
            <label class="form-label">عنوان المصدر *</label>
            <input name="title" class="form-control" required placeholder="مثال: ملخص الفصل الأول - الكيمياء العضوية" />
          </div>
          <div class="form-row">
            <div class="form-group">
              <label class="form-label">المادة *</label>
              <select name="subject_id" id="u-sub" class="form-select" required>
                ${subjects.map((s) => `<option value="${s.id}">${escapeHtml(s.name_ar)}</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">المحاضرة المرتبطة</label>
              <select name="lecture_id" id="u-lec" class="form-select"><option value="">— اختياري —</option></select>
            </div>
          </div>
        ` : `<div class="form-group"><label class="form-label">ملخص التغييرات في هذا الإصدار</label><input name="change_summary" class="form-control" placeholder="إضافة صفحات أو تصحيح معادلات..." /></div>`}
        <div class="dropzone" id="dz">
          <input type="file" id="up-file" accept=".pdf,.docx,.txt,.csv,.md,.png,.jpg,.jpeg,.webp" style="display:none" />
          <div class="font-semibold mb-1" id="dz-label">اسحب الملف هنا أو اضغط للاختيار</div>
          <div class="text-xs text-muted">الحد الأقصى 25 MB • الصيغ: PDF, DOCX, TXT, CSV, MD, PNG, JPEG, WebP</div>
        </div>
        <div class="alert alert-info mt-3">
          <span>تتم معالجة الملفات النصية (TXT/CSV/MD) فوراً داخل المتصفح. ملفات PDF و DOCX والصور تُحفظ بأمان وتُعلّم بصدق بأنها تحتاج مراجعة نص أو خدمة OCR قبل الاعتماد.</span>
        </div>
      </form>
    `,
    footerHtml: `<button class="btn btn-secondary" data-close-modal>إلغاء</button><button class="btn btn-primary" id="btn-do-upload">رفع وحفظ</button>`,
  });

  const dz = el.querySelector('#dz');
  const fileInput = el.querySelector('#up-file');
  const dzLabel = el.querySelector('#dz-label');
  let selectedFile = null;

  dz.onclick = () => fileInput.click();
  dz.ondragover = (e) => { e.preventDefault(); dz.classList.add('dragover'); };
  dz.ondragleave = () => dz.classList.remove('dragover');
  dz.ondrop = (e) => {
    e.preventDefault(); dz.classList.remove('dragover');
    selectedFile = e.dataTransfer.files?.[0] || null;
    if (selectedFile) dzLabel.textContent = `${selectedFile.name} (${formatBytes(selectedFile.size)})`;
  };
  fileInput.onchange = () => {
    selectedFile = fileInput.files?.[0] || null;
    if (selectedFile) dzLabel.textContent = `${selectedFile.name} (${formatBytes(selectedFile.size)})`;
  };

  if (!existingSource) {
    const subSel = el.querySelector('#u-sub');
    const lecSel = el.querySelector('#u-lec');
    const syncLecs = () => {
      const list = lectures.filter((l) => l.subject_id === subSel.value);
      lecSel.innerHTML = `<option value="">— اختياري —</option>` + list.map((l) => `<option value="${l.id}">${escapeHtml(l.title)}</option>`).join('');
    };
    subSel.onchange = syncLecs;
    syncLecs();
  }

  el.querySelector('#btn-do-upload').onclick = async (e) => {
    if (!selectedFile) return toast('اختر ملفاً أولاً.', 'warning');
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span> جارٍ الرفع...';
    const fd = new FormData(el.querySelector('#up-form'));
    try {
      await uploadSourceFile({
        file: selectedFile,
        title: fd.get('title'),
        subject_id: existingSource ? existingSource.subject_id : fd.get('subject_id'),
        lecture_id: existingSource ? existingSource.lecture_id : fd.get('lecture_id'),
        existingSourceId: existingSource?.id || null,
        changeSummary: fd.get('change_summary') || '',
      });
      toast('تم رفع الملف بنجاح في التخزين الآمن.', 'success');
      close();
      refresh();
    } catch (err) {
      toast(err.message, 'error');
      btn.disabled = false;
      btn.textContent = 'رفع وحفظ';
    }
  };
}

function openManualTextModal() {
  const { el, close } = openModal({
    title: 'إضافة نص تعليمي / ملاحظات محاضرة',
    size: 'lg',
    bodyHtml: `
      <form id="txt-form">
        <div class="form-group"><label class="form-label">عنوان المصدر *</label><input name="title" class="form-control" required /></div>
        <div class="form-row">
          <div class="form-group"><label class="form-label">المادة *</label><select name="subject_id" id="t-sub" class="form-select">${subjects.map((s) => `<option value="${s.id}">${escapeHtml(s.name_ar)}</option>`).join('')}</select></div>
          <div class="form-group"><label class="form-label">المحاضرة</label><select name="lecture_id" id="t-lec" class="form-select"><option value="">— اختياري —</option></select></div>
        </div>
        <div class="form-group"><label class="form-label">النص التعليمي المعتمد *</label><textarea name="text" class="form-textarea" style="min-height:200px" required placeholder="الصق الشرح أو القوانين أو الملخص هنا..."></textarea></div>
      </form>
    `,
    footerHtml: `<button class="btn btn-secondary" data-close-modal>إلغاء</button><button class="btn btn-primary" id="btn-save-txt">حفظ المصدر</button>`,
  });
  const subSel = el.querySelector('#t-sub');
  const lecSel = el.querySelector('#t-lec');
  const sync = () => {
    lecSel.innerHTML = `<option value="">— اختياري —</option>` + lectures.filter((l) => l.subject_id === subSel.value).map((l) => `<option value="${l.id}">${escapeHtml(l.title)}</option>`).join('');
  };
  subSel.onchange = sync; sync();
  el.querySelector('#btn-save-txt').onclick = async () => {
    const fd = new FormData(el.querySelector('#txt-form'));
    try {
      await saveManualTextSource(Object.fromEntries(fd.entries()));
      toast('تم حفظ النص وتقسيمه إلى أجزاء مرجعية.', 'success');
      close();
      refresh();
    } catch (err) { toast(err.message, 'error'); }
  };
}

function openReviewModal(source) {
  const ver = source.current_version;
  const { el, close } = openModal({
    title: `مراجعة النص والاعتماد — ${source.title}`,
    size: 'lg',
    bodyHtml: `
      <div class="flex flex-wrap gap-2 mb-3">
        <span class="badge ${APPROVAL_BADGE[source.approval_status]?.cls || 'badge-muted'}">${APPROVAL_BADGE[source.approval_status]?.ar || source.approval_status}</span>
        <span class="badge ${PROC_BADGE[source.processing_status]?.cls || 'badge-muted'}">${PROC_BADGE[source.processing_status]?.ar || source.processing_status}</span>
        <span class="badge badge-muted">v${ver?.version_number || 1}</span>
      </div>
      <div class="form-group">
        <label class="form-label">النص المستخرج (يمكنك تصحيحه قبل الاعتماد)</label>
        <textarea id="rev-text" class="form-textarea" style="min-height:240px">${escapeHtml(ver?.extracted_text || '')}</textarea>
      </div>
      <div class="flex flex-wrap gap-2">
        <button class="btn btn-secondary btn-sm" id="btn-ai-analyze">تحليل المفاهيم بالذكاء الاصطناعي</button>
        <div id="ai-analysis-out" class="w-full mt-2"></div>
      </div>
    `,
    footerHtml: `
      <button class="btn btn-danger btn-sm" id="btn-reject">رفض</button>
      <button class="btn btn-warning btn-sm" id="btn-outdated">تحديد كقديم</button>
      <button class="btn btn-secondary" id="btn-save-text">حفظ النص فقط</button>
      <button class="btn btn-success" id="btn-approve">حفظ واعتماد للامتحانات ✓</button>
    `,
  });

  el.querySelector('#btn-save-text').onclick = async () => {
    try {
      await updateVersionTextAndChunks(source.id, ver.id, el.querySelector('#rev-text').value);
      toast('تم تحديث النص وتقسيمه إلى أجزاء مرجعية.', 'success');
      refresh();
    } catch (err) { toast(err.message, 'error'); }
  };

  el.querySelector('#btn-approve').onclick = async () => {
    const text = el.querySelector('#rev-text').value.trim();
    if (!text) return toast('لا يمكن اعتماد مصدر بدون نص مستخرج.', 'warning');
    try {
      await updateVersionTextAndChunks(source.id, ver.id, text);
      await setSourceApproval(source.id, ver.id, 'approved');
      toast('تم اعتماد المصدر — متاح الآن لتوليد الامتحانات.', 'success');
      close();
      refresh();
    } catch (err) { toast(err.message, 'error'); }
  };

  el.querySelector('#btn-reject').onclick = async () => {
    await setSourceApproval(source.id, ver.id, 'rejected');
    toast('تم رفض المصدر.', 'info');
    close(); refresh();
  };

  el.querySelector('#btn-outdated').onclick = async () => {
    await setSourceApproval(source.id, ver.id, 'outdated');
    toast('تم تمييز المصدر كإصدار قديم.', 'info');
    close(); refresh();
  };

  el.querySelector('#btn-ai-analyze').onclick = async () => {
    const out = el.querySelector('#ai-analysis-out');
    out.innerHTML = `<div class="alert alert-info"><span class="spinner"></span> جارٍ تحليل المصدر عبر الخادم...</div>`;
    try {
      const res = await analyzeSourceWithAI(source.id, ver.id);
      out.innerHTML = `<pre class="code-block">${escapeHtml(JSON.stringify(res.data?.analysis, null, 2))}</pre>`;
    } catch (err) {
      out.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
    }
  };
}

async function openVersionsModal(source) {
  const versions = await listSourceVersions(source.id);
  openModal({
    title: `سجل الإصدارات — ${source.title}`,
    bodyHtml: `<div class="mini-list">${versions.map((v) => `
      <div class="mini-list-item">
        <div>
          <div class="font-semibold text-sm">الإصدار v${v.version_number} ${v.is_approved ? '<span class="badge badge-success">معتمد</span>' : ''}</div>
          <div class="text-xs text-muted">${escapeHtml(v.change_summary || v.original_filename || '')} • ${formatDate(v.created_at, true)}</div>
        </div>
        ${v.storage_path ? `<button class="btn btn-secondary btn-sm" data-ver-dl="${v.storage_path}">تحميل</button>` : ''}
      </div>
    `).join('')}</div>`,
    onOpen: (overlay) => {
      overlay.querySelectorAll('[data-ver-dl]').forEach((b) => b.onclick = async () => {
        const url = await getSignedFileUrl(b.dataset.verDl);
        if (url) window.open(url, '_blank', 'noopener');
      });
    },
    footerHtml: `<button class="btn btn-secondary" data-close-modal>إغلاق</button>`,
  });
}

refresh();
