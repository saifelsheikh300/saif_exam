/**
 * Saif Exam — Module 02: Subjects, Chapters & Units Management
 * Hierarchy: Subject -> Chapter -> Unit -> Lecture
 */
import { mountShell } from '../components/shell.js';
import { openModal, toast, confirmDialog, emptyStateHtml } from '../components/ui.js';
import { listSubjects, saveSubject, listChapters, saveChapter, listUnits, saveUnit, listLectures } from '../services/academic-service.js';
import { getSupabase } from '../api/supabase-client.js';
import { escapeHtml, getParam } from '../utils/dom.js';

const shell = await mountShell({ activePage: 'subjects', pageTitle: 'المواد والفصول' });
if (!shell) throw new Error('Redirecting');
const root = shell.root;

let subjects = [];
let chapters = [];
let units = [];
let lectures = [];
let selectedSubjectId = getParam('id') || null;
let showArchived = false;

async function refresh() {
  root.innerHTML = `<div class="skeleton" style="height:180px"></div>`;
  try {
    [subjects, chapters, units, lectures] = await Promise.all([
      listSubjects({ includeArchived: showArchived }),
      listChapters(),
      listUnits(),
      listLectures(),
    ]);
    if (selectedSubjectId && !subjects.some((s) => s.id === selectedSubjectId)) selectedSubjectId = null;
    render();
  } catch (err) {
    root.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
  }
}

function render() {
  const activeSubject = subjects.find((s) => s.id === selectedSubjectId);

  if (activeSubject) {
    const subChapters = chapters.filter((c) => c.subject_id === activeSubject.id);
    const subUnits = units.filter((u) => u.subject_id === activeSubject.id);
    const subLectures = lectures.filter((l) => l.subject_id === activeSubject.id);
    const done = subLectures.filter((l) => ['ready_for_exam', 'examined', 'reviewed'].includes(l.study_status)).length;
    const pct = subLectures.length ? Math.round((done / subLectures.length) * 100) : 0;

    root.innerHTML = `
      <div class="page-header animate-in">
        <div class="flex items-center gap-3">
          <button class="btn btn-secondary btn-sm" id="btn-back-subjects">← كل المواد</button>
          <div class="subject-icon-box" style="background:${escapeHtml(activeSubject.color)}22;color:${escapeHtml(activeSubject.color)};border:1px solid ${escapeHtml(activeSubject.color)}55">${escapeHtml((activeSubject.code || activeSubject.name_ar).slice(0, 2))}</div>
          <div>
            <h1 class="page-title">${escapeHtml(activeSubject.name_ar)}</h1>
            <p class="page-subtitle">${escapeHtml(activeSubject.name_en || '')} ${activeSubject.description ? '• ' + escapeHtml(activeSubject.description) : ''}</p>
          </div>
        </div>
        <div class="page-actions">
          <button class="btn btn-secondary" id="btn-edit-active-subject">تعديل المادة</button>
          <button class="btn btn-primary" id="btn-add-chapter">+ إضافة فصل</button>
          <a href="lectures.html?subject=${activeSubject.id}" class="btn btn-secondary">عرض المحاضرات (${subLectures.length})</a>
        </div>
      </div>

      <div class="card mb-4">
        <div class="flex items-center justify-between mb-2">
          <span class="text-sm font-semibold">نسبة إنجاز المادة (${done}/${subLectures.length} محاضرة)</span>
          <span class="badge badge-blue">${pct}%</span>
        </div>
        <div class="progress"><div class="progress-bar" style="width:${pct}%;background:${escapeHtml(activeSubject.color)}"></div></div>
      </div>

      <div class="flex flex-col gap-3">
        ${subChapters.length ? subChapters.map((ch) => {
          const chUnits = subUnits.filter((u) => u.chapter_id === ch.id);
          const chLecs = subLectures.filter((l) => l.chapter_id === ch.id);
          return `
            <div class="card animate-in">
              <div class="card-header">
                <div>
                  <h3 class="card-title">الفصل ${ch.chapter_number}: ${escapeHtml(ch.title)}</h3>
                  <p class="text-xs text-muted">${escapeHtml(ch.description || '')} • ${chUnits.length} وحدة • ${chLecs.length} محاضرة</p>
                </div>
                <div class="flex gap-2">
                  <button class="btn btn-secondary btn-sm" data-add-unit="${ch.id}">+ وحدة</button>
                  <button class="btn btn-ghost btn-sm" data-edit-chapter="${ch.id}">تعديل</button>
                  <button class="btn btn-danger btn-sm" data-del-chapter="${ch.id}">حذف</button>
                </div>
              </div>
              ${chUnits.length ? `
                <div class="grid grid-3">
                  ${chUnits.map((u) => {
                    const uLecs = chLecs.filter((l) => l.unit_id === u.id).length;
                    return `
                      <div class="mini-list-item" style="flex-direction:column;align-items:flex-start">
                        <div class="flex items-center justify-between w-full">
                          <strong class="text-sm">الوحدة ${u.unit_number}: ${escapeHtml(u.title)}</strong>
                          <div class="flex gap-1">
                            <button class="text-xs text-primary-accent" data-edit-unit="${u.id}">تعديل</button>
                            <button class="text-xs text-error" data-del-unit="${u.id}">حذف</button>
                          </div>
                        </div>
                        <span class="text-xs text-muted">${uLecs} محاضرة • <a class="text-primary-accent" href="lectures.html?subject=${activeSubject.id}&unit=${u.id}">فتح</a></span>
                      </div>
                    `;
                  }).join('')}
                </div>
              ` : `<div class="text-xs text-muted">لا توجد وحدات داخل هذا الفصل بعد. أضف أول وحدة لتنظيم المحاضرات.</div>`}
            </div>
          `;
        }).join('') : emptyStateHtml({ icon: 'book', title: 'لا توجد فصول مضافة بعد', message: 'أضف فصول هذه المادة ثم أنشئ الوحدات واربط المحاضرات بها.', actionHtml: '<button class="btn btn-primary btn-sm" id="btn-add-chapter-empty">+ إضافة أول فصل</button>' })}
      </div>
    `;

    document.getElementById('btn-back-subjects').onclick = () => { selectedSubjectId = null; history.replaceState(null, '', 'subjects.html'); render(); };
    document.getElementById('btn-edit-active-subject').onclick = () => openSubjectModal(activeSubject);
    document.getElementById('btn-add-chapter').onclick = () => openChapterModal(activeSubject.id);
    document.getElementById('btn-add-chapter-empty')?.addEventListener('click', () => openChapterModal(activeSubject.id));
    root.querySelectorAll('[data-add-unit]').forEach((b) => b.onclick = () => openUnitModal(activeSubject.id, b.dataset.addUnit));
    root.querySelectorAll('[data-edit-chapter]').forEach((b) => b.onclick = () => openChapterModal(activeSubject.id, subChapters.find((c) => c.id === b.dataset.editChapter)));
    root.querySelectorAll('[data-del-chapter]').forEach((b) => b.onclick = async () => {
      if (await confirmDialog({ message: 'سيتم حذف الفصل والوحدات المرتبطة به. هل أنت متأكد؟', danger: true })) {
        await getSupabase().from('chapters').delete().eq('id', b.dataset.delChapter);
        toast('تم حذف الفصل.', 'success');
        refresh();
      }
    });
    root.querySelectorAll('[data-edit-unit]').forEach((b) => {
      const unit = subUnits.find((u) => u.id === b.dataset.editUnit);
      b.onclick = () => openUnitModal(activeSubject.id, unit.chapter_id, unit);
    });
    root.querySelectorAll('[data-del-unit]').forEach((b) => b.onclick = async () => {
      if (await confirmDialog({ message: 'هل تريد حذف هذه الوحدة؟', danger: true })) {
        await getSupabase().from('units').delete().eq('id', b.dataset.delUnit);
        toast('تم حذف الوحدة.', 'success');
        refresh();
      }
    });
    return;
  }

  root.innerHTML = `
    <div class="page-header animate-in">
      <div>
        <h1 class="page-title">المواد الدراسية والفصول والوحدات</h1>
        <p class="page-subtitle">الهيكل الهرمي: المادة ← الفصل ← الوحدة ← المحاضرة. يمكنك إضافة أي مواد مستقبلية بحرية.</p>
      </div>
      <div class="page-actions">
        <label class="form-check text-sm"><input type="checkbox" id="chk-archived" ${showArchived ? 'checked' : ''} /> إظهار المؤرشفة</label>
        <button class="btn btn-primary" id="btn-new-subject">+ إضافة مادة</button>
      </div>
    </div>

    ${subjects.length ? `
      <div class="grid grid-3 animate-in stagger-1">
        ${subjects.map((s) => {
          const chCount = chapters.filter((c) => c.subject_id === s.id).length;
          const lList = lectures.filter((l) => l.subject_id === s.id);
          const done = lList.filter((l) => ['ready_for_exam', 'examined', 'reviewed'].includes(l.study_status)).length;
          const pct = lList.length ? Math.round((done / lList.length) * 100) : 0;
          return `
            <div class="card card-interactive flex flex-col gap-3" style="${s.is_archived ? 'opacity:0.6' : ''}">
              <div class="flex items-start justify-between gap-2">
                <div class="flex items-center gap-3">
                  <div class="subject-icon-box" style="background:${escapeHtml(s.color)}22;color:${escapeHtml(s.color)};border:1px solid ${escapeHtml(s.color)}44">
                    ${escapeHtml((s.code || s.name_ar).slice(0, 2))}
                  </div>
                  <div>
                    <h3 class="card-title">${escapeHtml(s.name_ar)}</h3>
                    <div class="text-xs text-muted">${escapeHtml(s.name_en || s.code || '')}</div>
                  </div>
                </div>
                <span class="badge ${s.is_archived ? 'badge-muted' : 'badge-blue'}">${s.is_archived ? 'مؤرشفة' : `#${s.display_order}`}</span>
              </div>
              <p class="text-xs text-secondary" style="min-height:32px">${escapeHtml(s.description || '—')}</p>
              <div>
                <div class="flex justify-between text-xs text-muted mb-1">
                  <span>${chCount} فصل • ${lList.length} محاضرة</span>
                  <span class="num-tabular">${pct}%</span>
                </div>
                <div class="progress"><div class="progress-bar" style="width:${pct}%;background:${escapeHtml(s.color)}"></div></div>
              </div>
              <div class="flex gap-2 mt-1">
                <button class="btn btn-primary btn-sm" style="flex:1" data-open-subject="${s.id}">فتح الفصول والوحدات</button>
                <button class="btn btn-secondary btn-sm" data-edit-subject="${s.id}">تعديل</button>
                <button class="btn btn-ghost btn-sm" data-archive-subject="${s.id}">${s.is_archived ? 'استعادة' : 'أرشفة'}</button>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    ` : emptyStateHtml({ icon: 'book', title: 'لا توجد مواد دراسية', message: 'أضف أول مادة دراسية لتبدأ بناء منهجك التعليمي.' })}
  `;

  document.getElementById('btn-new-subject').onclick = () => openSubjectModal();
  document.getElementById('chk-archived').onchange = (e) => { showArchived = e.target.checked; refresh(); };
  root.querySelectorAll('[data-open-subject]').forEach((b) => b.onclick = () => {
    selectedSubjectId = b.dataset.openSubject;
    history.replaceState(null, '', `subjects.html?id=${selectedSubjectId}`);
    render();
  });
  root.querySelectorAll('[data-edit-subject]').forEach((b) => b.onclick = () => openSubjectModal(subjects.find((s) => s.id === b.dataset.editSubject)));
  root.querySelectorAll('[data-archive-subject]').forEach((b) => b.onclick = async () => {
    const s = subjects.find((x) => x.id === b.dataset.archiveSubject);
    await saveSubject({ ...s, is_archived: !s.is_archived }, s.id);
    toast(s.is_archived ? 'تمت استعادة المادة.' : 'تمت أرشفة المادة.', 'success');
    refresh();
  });
}

function openSubjectModal(subject = null) {
  const { el, close } = openModal({
    title: subject ? 'تعديل المادة' : 'إضافة مادة دراسية جديدة',
    bodyHtml: `
      <form id="sub-form">
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">اسم المادة (بالعربية) *</label>
            <input name="name_ar" class="form-control" value="${escapeHtml(subject?.name_ar || '')}" required />
          </div>
          <div class="form-group">
            <label class="form-label">الاسم (بالإنجليزية)</label>
            <input name="name_en" class="form-control" value="${escapeHtml(subject?.name_en || '')}" dir="ltr" />
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">الرمز المختصر</label>
            <input name="code" class="form-control" value="${escapeHtml(subject?.code || '')}" placeholder="CHEM" dir="ltr" />
          </div>
          <div class="form-group">
            <label class="form-label">اللون</label>
            <input name="color" type="color" class="form-control" style="height:42px;padding:4px" value="${escapeHtml(subject?.color || '#438CE8')}" />
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">ترتيب العرض</label>
            <input name="display_order" type="number" class="form-control" value="${subject?.display_order ?? subjects.length + 1}" />
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">الوصف</label>
          <textarea name="description" class="form-textarea">${escapeHtml(subject?.description || '')}</textarea>
        </div>
      </form>
    `,
    footerHtml: `
      <button class="btn btn-secondary" data-close-modal>إلغاء</button>
      <button class="btn btn-primary" id="btn-save-sub">حفظ المادة</button>
    `,
  });
  el.querySelector('#btn-save-sub').onclick = async () => {
    const fd = new FormData(el.querySelector('#sub-form'));
    const payload = Object.fromEntries(fd.entries());
    if (!payload.name_ar.trim()) return toast('اسم المادة مطلوب.', 'warning');
    try {
      await saveSubject(payload, subject?.id || null);
      toast('تم حفظ المادة بنجاح.', 'success');
      close();
      refresh();
    } catch (err) { toast(err.message, 'error'); }
  };
}

function openChapterModal(subjectId, chapter = null) {
  const { el, close } = openModal({
    title: chapter ? 'تعديل الفصل' : 'إضافة فصل جديد',
    bodyHtml: `
      <form id="ch-form">
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">عنوان الفصل *</label>
            <input name="title" class="form-control" value="${escapeHtml(chapter?.title || '')}" required />
          </div>
          <div class="form-group">
            <label class="form-label">رقم الفصل</label>
            <input name="chapter_number" type="number" min="1" class="form-control" value="${chapter?.chapter_number || 1}" />
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">الوصف</label>
          <textarea name="description" class="form-textarea">${escapeHtml(chapter?.description || '')}</textarea>
        </div>
      </form>
    `,
    footerHtml: `<button class="btn btn-secondary" data-close-modal>إلغاء</button><button class="btn btn-primary" id="btn-save-ch">حفظ الفصل</button>`,
  });
  el.querySelector('#btn-save-ch').onclick = async () => {
    const fd = new FormData(el.querySelector('#ch-form'));
    const payload = { ...Object.fromEntries(fd.entries()), subject_id: subjectId };
    if (!payload.title.trim()) return toast('عنوان الفصل مطلوب.', 'warning');
    try {
      await saveChapter(payload, chapter?.id || null);
      toast('تم حفظ الفصل بنجاح.', 'success');
      close();
      refresh();
    } catch (err) { toast(err.message, 'error'); }
  };
}

function openUnitModal(subjectId, chapterId, unit = null) {
  const { el, close } = openModal({
    title: unit ? 'تعديل الوحدة' : 'إضافة وحدة جديدة',
    bodyHtml: `
      <form id="u-form">
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">عنوان الوحدة *</label>
            <input name="title" class="form-control" value="${escapeHtml(unit?.title || '')}" required />
          </div>
          <div class="form-group">
            <label class="form-label">رقم الوحدة</label>
            <input name="unit_number" type="number" min="1" class="form-control" value="${unit?.unit_number || 1}" />
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">الوصف</label>
          <textarea name="description" class="form-textarea">${escapeHtml(unit?.description || '')}</textarea>
        </div>
      </form>
    `,
    footerHtml: `<button class="btn btn-secondary" data-close-modal>إلغاء</button><button class="btn btn-primary" id="btn-save-u">حفظ الوحدة</button>`,
  });
  el.querySelector('#btn-save-u').onclick = async () => {
    const fd = new FormData(el.querySelector('#u-form'));
    const payload = { ...Object.fromEntries(fd.entries()), subject_id: subjectId, chapter_id: chapterId };
    if (!payload.title.trim()) return toast('عنوان الوحدة مطلوب.', 'warning');
    try {
      await saveUnit(payload, unit?.id || null);
      toast('تم حفظ الوحدة بنجاح.', 'success');
      close();
      refresh();
    } catch (err) { toast(err.message, 'error'); }
  };
}

refresh();
