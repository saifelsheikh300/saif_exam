/**
 * Saif Exam — Module 03: Lectures, Progress Tracking, New vs Backlog Separation & Study History
 */
import { mountShell } from '../components/shell.js';
import { openModal, toast, confirmDialog, emptyStateHtml } from '../components/ui.js';
import { listSubjects, listChapters, listUnits, listLectures, saveLecture, toggleLectureCheck, logStudySession, listStudyHistory } from '../services/academic-service.js';
import { getSupabase } from '../api/supabase-client.js';
import { escapeHtml, getParam } from '../utils/dom.js';
import { formatDate, formatDurationMinutes, STUDY_STATUS_LABELS, todayISO } from '../utils/format.js';

const shell = await mountShell({ activePage: 'lectures', pageTitle: 'المحاضرات والتقدم' });
if (!shell) throw new Error('Redirecting');
const root = shell.root;

let subjects = [];
let chapters = [];
let units = [];
let lectures = [];
let filters = {
  subjectId: getParam('subject') || '',
  workCategory: '',
  studyStatus: '',
  search: '',
};

async function refresh() {
  try {
    [subjects, chapters, units, lectures] = await Promise.all([
      listSubjects(),
      listChapters(),
      listUnits(),
      listLectures(filters),
    ]);
    render();
    if (getParam('new') === '1') {
      history.replaceState(null, '', 'lectures.html');
      openLectureModal();
    }
  } catch (err) {
    root.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
  }
}

function render() {
  const readyCount = lectures.filter((l) => l.is_exam_ready).length;
  const newCount = lectures.filter((l) => l.work_category === 'new').length;
  const backlogCount = lectures.filter((l) => l.work_category === 'backlog').length;

  root.innerHTML = `
    <div class="page-header animate-in">
      <div>
        <h1 class="page-title">إدارة المحاضرات وتتبع الإنجاز</h1>
        <p class="page-subtitle">فصل واضح بين المحاضرات الجديدة والتراكمات، مع حساب تلقائي لجاهزية الامتحان حسب قواعدك.</p>
      </div>
      <div class="page-actions">
        <a href="settings.html" class="btn btn-secondary">قواعد الجاهزية</a>
        <button class="btn btn-primary" id="btn-add-lecture">+ إضافة محاضرة</button>
      </div>
    </div>

    <div class="grid grid-3 mb-3">
      <div class="kpi-card" style="--kpi-color:#438CE8">
        <span class="kpi-label">محاضرات جديدة</span>
        <div class="kpi-value">${newCount}</div>
      </div>
      <div class="kpi-card" style="--kpi-color:#F59E0B">
        <span class="kpi-label">محاضرات متراكمة (Backlog)</span>
        <div class="kpi-value">${backlogCount}</div>
      </div>
      <div class="kpi-card" style="--kpi-color:#22C55E">
        <span class="kpi-label">جاهزة للامتحان</span>
        <div class="kpi-value">${readyCount}</div>
      </div>
    </div>

    <div class="filter-bar">
      <select class="form-select" id="f-subject">
        <option value="">كل المواد</option>
        ${subjects.map((s) => `<option value="${s.id}" ${filters.subjectId === s.id ? 'selected' : ''}>${escapeHtml(s.name_ar)}</option>`).join('')}
      </select>
      <select class="form-select" id="f-cat">
        <option value="">الكل (جديد + تراكمات)</option>
        <option value="new" ${filters.workCategory === 'new' ? 'selected' : ''}>محاضرات جديدة فقط</option>
        <option value="backlog" ${filters.workCategory === 'backlog' ? 'selected' : ''}>تراكمات فقط</option>
      </select>
      <select class="form-select" id="f-status">
        <option value="">كل الحالات</option>
        ${Object.entries(STUDY_STATUS_LABELS).map(([k, v]) => `<option value="${k}" ${filters.studyStatus === k ? 'selected' : ''}>${escapeHtml(v.ar)}</option>`).join('')}
      </select>
      <input class="form-control" id="f-search" placeholder="ابحث بعنوان المحاضرة..." value="${escapeHtml(filters.search)}" />
      <button class="btn btn-secondary btn-sm" id="btn-apply-filter">تطبيق</button>
    </div>

    <div class="card">
      ${lectures.length ? `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>المحاضرة</th>
                <th>المادة</th>
                <th>التصنيف</th>
                <th>الشرح</th>
                <th>الواجب</th>
                <th>المراجعة</th>
                <th>الحالة</th>
                <th>إجراءات</th>
              </tr>
            </thead>
            <tbody>
              ${lectures.map((l) => {
                const st = STUDY_STATUS_LABELS[l.study_status] || { ar: l.study_status, badge: 'badge-muted' };
                return `
                  <tr>
                    <td>
                      <div class="font-semibold">#${l.lecture_number} — ${escapeHtml(l.title)}</div>
                      <div class="text-xs text-muted">${escapeHtml(l.chapters?.title || '')} ${l.release_date ? '• ' + formatDate(l.release_date) : ''} • ${formatDurationMinutes(l.estimated_minutes)}</div>
                    </td>
                    <td><span class="badge badge-muted" style="border-color:${escapeHtml(l.subjects?.color || '#438CE8')}66">${escapeHtml(l.subjects?.name_ar || '—')}</span></td>
                    <td><span class="badge ${l.work_category === 'backlog' ? 'badge-warning' : 'badge-blue'}">${l.work_category === 'backlog' ? 'تراكمات' : 'جديد'}</span></td>
                    <td><input type="checkbox" data-chk-id="${l.id}" data-chk-field="explanation_done" ${l.explanation_done ? 'checked' : ''} style="width:18px;height:18px;accent-color:var(--success)" /></td>
                    <td><input type="checkbox" data-chk-id="${l.id}" data-chk-field="assignment_done" ${l.assignment_done ? 'checked' : ''} style="width:18px;height:18px;accent-color:var(--accent-purple)" /></td>
                    <td><input type="checkbox" data-chk-id="${l.id}" data-chk-field="revision_done" ${l.revision_done ? 'checked' : ''} style="width:18px;height:18px;accent-color:var(--primary-blue)" /></td>
                    <td><span class="badge ${st.badge}">${escapeHtml(st.ar)}</span>${l.is_exam_ready ? ' <span class="badge badge-success">جاهزة ✓</span>' : ''}</td>
                    <td>
                      <div class="flex gap-1">
                        <button class="btn btn-secondary btn-sm" data-session="${l.id}">+ جلسة</button>
                        <button class="btn btn-ghost btn-sm" data-history="${l.id}">السجل</button>
                        <button class="btn btn-ghost btn-sm" data-edit="${l.id}">تعديل</button>
                        <button class="btn btn-danger btn-sm" data-del="${l.id}">حذف</button>
                      </div>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      ` : emptyStateHtml({ icon: 'book', title: 'لا توجد محاضرات مطابقة', message: 'أضف محاضرتك الأولى وحدد ما إذا كانت محاضرة جديدة أم من التراكمات السابقة.', actionHtml: '<button class="btn btn-primary btn-sm" id="btn-empty-add">+ إضافة محاضرة</button>' })}
    </div>
  `;

  document.getElementById('btn-add-lecture').onclick = () => openLectureModal();
  document.getElementById('btn-empty-add')?.addEventListener('click', () => openLectureModal());
  document.getElementById('btn-apply-filter').onclick = () => {
    filters.subjectId = document.getElementById('f-subject').value;
    filters.workCategory = document.getElementById('f-cat').value;
    filters.studyStatus = document.getElementById('f-status').value;
    filters.search = document.getElementById('f-search').value.trim();
    refresh();
  };

  root.querySelectorAll('[data-chk-id]').forEach((cb) => {
    cb.addEventListener('change', async () => {
      const lec = lectures.find((x) => x.id === cb.dataset.chkId);
      try {
        const updated = await toggleLectureCheck(lec, cb.dataset.chkField, cb.checked);
        toast(updated.is_exam_ready ? 'تم التحديث — المحاضرة الآن جاهزة للامتحان!' : 'تم تحديث حالة المحاضرة.', 'success');
        refresh();
      } catch (err) {
        cb.checked = !cb.checked;
        toast(err.message, 'error');
      }
    });
  });

  root.querySelectorAll('[data-session]').forEach((b) => b.onclick = () => openSessionModal(lectures.find((x) => x.id === b.dataset.session)));
  root.querySelectorAll('[data-history]').forEach((b) => b.onclick = () => openHistoryModal(lectures.find((x) => x.id === b.dataset.history)));
  root.querySelectorAll('[data-edit]').forEach((b) => b.onclick = () => openLectureModal(lectures.find((x) => x.id === b.dataset.edit)));
  root.querySelectorAll('[data-del]').forEach((b) => b.onclick = async () => {
    if (await confirmDialog({ message: 'هل تريد حذف هذه المحاضرة؟', danger: true })) {
      await getSupabase().from('lectures').delete().eq('id', b.dataset.del);
      toast('تم حذف المحاضرة.', 'success');
      refresh();
    }
  });
}

function openLectureModal(lec = null) {
  const { el, close } = openModal({
    title: lec ? 'تعديل المحاضرة' : 'إضافة محاضرة جديدة',
    size: 'lg',
    bodyHtml: `
      <form id="lec-form">
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">عنوان المحاضرة *</label>
            <input name="title" class="form-control" value="${escapeHtml(lec?.title || '')}" required />
          </div>
          <div class="form-group">
            <label class="form-label">رقم المحاضرة</label>
            <input name="lecture_number" type="number" min="1" class="form-control" value="${lec?.lecture_number || lectures.length + 1}" />
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">المادة *</label>
            <select name="subject_id" id="m-sub" class="form-select" required>
              ${subjects.map((s) => `<option value="${s.id}" ${(lec?.subject_id || filters.subjectId) === s.id ? 'selected' : ''}>${escapeHtml(s.name_ar)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">الفصل</label>
            <select name="chapter_id" id="m-ch" class="form-select"><option value="">— بدون فصل —</option></select>
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">الوحدة</label>
            <select name="unit_id" id="m-u" class="form-select"><option value="">— بدون وحدة —</option></select>
          </div>
          <div class="form-group">
            <label class="form-label">نوع العمل الأكاديمي</label>
            <select name="work_category" class="form-select">
              <option value="new" ${lec?.work_category !== 'backlog' ? 'selected' : ''}>محاضرة جديدة (New Release)</option>
              <option value="backlog" ${lec?.work_category === 'backlog' ? 'selected' : ''}>تراكمات سابقة (Backlog)</option>
            </select>
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">تاريخ النزول</label>
            <input name="release_date" type="date" class="form-control" value="${lec?.release_date || todayISO()}" />
          </div>
          <div class="form-group">
            <label class="form-label">المدة التقديرية (دقيقة)</label>
            <input name="estimated_minutes" type="number" min="5" max="600" class="form-control" value="${lec?.estimated_minutes || 60}" />
          </div>
        </div>
        <div class="flex flex-wrap gap-4 mb-3">
          <label class="form-check"><input type="checkbox" name="explanation_done" ${lec?.explanation_done ? 'checked' : ''} /> تم الشرح</label>
          <label class="form-check"><input type="checkbox" name="assignment_done" ${lec?.assignment_done ? 'checked' : ''} /> تم حل الواجب</label>
          <label class="form-check"><input type="checkbox" name="revision_done" ${lec?.revision_done ? 'checked' : ''} /> تمت المراجعة</label>
        </div>
        <div class="form-group">
          <label class="form-label">الوصف / ملاحظات</label>
          <textarea name="notes" class="form-textarea">${escapeHtml(lec?.notes || lec?.description || '')}</textarea>
        </div>
      </form>
    `,
    footerHtml: `<button class="btn btn-secondary" data-close-modal>إلغاء</button><button class="btn btn-primary" id="btn-save-lec">حفظ المحاضرة</button>`,
  });

  const subSel = el.querySelector('#m-sub');
  const chSel = el.querySelector('#m-ch');
  const uSel = el.querySelector('#m-u');
  const syncChapters = () => {
    const chs = chapters.filter((c) => c.subject_id === subSel.value);
    chSel.innerHTML = `<option value="">— بدون فصل —</option>` + chs.map((c) => `<option value="${c.id}" ${lec?.chapter_id === c.id ? 'selected' : ''}>${escapeHtml(c.title)}</option>`).join('');
    syncUnits();
  };
  const syncUnits = () => {
    const us = units.filter((u) => u.chapter_id === chSel.value);
    uSel.innerHTML = `<option value="">— بدون وحدة —</option>` + us.map((u) => `<option value="${u.id}" ${lec?.unit_id === u.id ? 'selected' : ''}>${escapeHtml(u.title)}</option>`).join('');
  };
  subSel.onchange = syncChapters;
  chSel.onchange = syncUnits;
  syncChapters();

  el.querySelector('#btn-save-lec').onclick = async () => {
    const form = el.querySelector('#lec-form');
    const fd = new FormData(form);
    const payload = {
      ...Object.fromEntries(fd.entries()),
      explanation_done: form.explanation_done.checked,
      assignment_done: form.assignment_done.checked,
      revision_done: form.revision_done.checked,
    };
    if (!payload.title.trim()) return toast('عنوان المحاضرة مطلوب.', 'warning');
    try {
      await saveLecture(payload, lec?.id || null);
      toast('تم حفظ المحاضرة.', 'success');
      close();
      refresh();
    } catch (err) { toast(err.message, 'error'); }
  };
}

function openSessionModal(lec) {
  const { el, close } = openModal({
    title: `تسجيل جلسة مذاكرة — ${lec.title}`,
    bodyHtml: `
      <form id="sess-form">
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">نوع الجلسة</label>
            <select name="session_type" class="form-select">
              <option value="explanation">مذاكرة وشرح</option>
              <option value="assignment">حل واجب</option>
              <option value="revision">مراجعة</option>
              <option value="exam_prep">استعداد لامتحان</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">المدة الفعلية (دقيقة)</label>
            <input name="duration_minutes" type="number" min="5" max="720" class="form-control" value="45" required />
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">ملاحظات الجلسة</label>
          <textarea name="notes" class="form-textarea" placeholder="ما الذي أنجزته في هذه الجلسة؟"></textarea>
        </div>
      </form>
    `,
    footerHtml: `<button class="btn btn-secondary" data-close-modal>إلغاء</button><button class="btn btn-primary" id="btn-save-sess">حفظ الجلسة</button>`,
  });
  el.querySelector('#btn-save-sess').onclick = async () => {
    const fd = new FormData(el.querySelector('#sess-form'));
    try {
      await logStudySession({ ...Object.fromEntries(fd.entries()), subject_id: lec.subject_id, lecture_id: lec.id, work_category: lec.work_category });
      toast('تم تسجيل جلسة المذاكرة في السجل.', 'success');
      close();
    } catch (err) { toast(err.message, 'error'); }
  };
}

async function openHistoryModal(lec) {
  const { sessions, progress } = await listStudyHistory(lec.id);
  openModal({
    title: `سجل الدراسة والتاريخ — ${lec.title}`,
    size: 'lg',
    bodyHtml: `
      <h4 class="text-sm font-bold mb-2">تاريخ تغيير الحالات (${progress.length})</h4>
      ${progress.length ? `<div class="mini-list mb-4">${progress.map((p) => `
        <div class="mini-list-item">
          <span class="text-sm">${escapeHtml(STUDY_STATUS_LABELS[p.previous_status]?.ar || '—')} ← <strong>${escapeHtml(STUDY_STATUS_LABELS[p.new_status]?.ar || p.new_status)}</strong></span>
          <span class="text-xs text-muted">${formatDate(p.recorded_at, true)}</span>
        </div>
      `).join('')}</div>` : '<p class="text-xs text-muted mb-4">لا توجد تغييرات مسجلة.</p>'}
      <h4 class="text-sm font-bold mb-2">جلسات المذاكرة (${sessions.length})</h4>
      ${sessions.length ? `<div class="mini-list">${sessions.map((s) => `
        <div class="mini-list-item">
          <div>
            <div class="text-sm font-semibold">${escapeHtml(s.session_type)} • ${formatDurationMinutes(s.duration_minutes)}</div>
            <div class="text-xs text-muted">${escapeHtml(s.notes || '')}</div>
          </div>
          <span class="text-xs text-muted">${formatDate(s.started_at, true)}</span>
        </div>
      `).join('')}</div>` : '<p class="text-xs text-muted">لم تُسجل جلسات مذاكرة لهذه المحاضرة بعد.</p>'}
    `,
    footerHtml: `<button class="btn btn-secondary" data-close-modal>إغلاق</button>`,
  });
}

refresh();
