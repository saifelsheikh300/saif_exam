/**
 * Saif Exam — Study Material Library Service
 * Uses private Supabase Storage bucket `study-materials` with signed URLs.
 * Performs client-side extraction ONLY for TXT/CSV/MD and flags PDF/DOCX/Images honestly.
 */
import { APP_CONFIG } from '../config.js';
import { getSupabase, normalizeError, invokeFunction } from '../api/supabase-client.js';
import { getCurrentUser } from '../auth/auth-service.js';
import { sha256File } from '../utils/dom.js';

export function detectSourceType(mime, filename = '') {
  const lower = filename.toLowerCase();
  if (mime === 'application/pdf' || lower.endsWith('.pdf')) return 'pdf';
  if (mime?.includes('wordprocessingml') || lower.endsWith('.docx')) return 'docx';
  if (mime === 'text/csv' || lower.endsWith('.csv')) return 'csv';
  if (mime?.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(lower)) return 'image';
  if (mime?.startsWith('text/') || /\.(txt|md)$/i.test(lower)) return 'txt';
  return 'other';
}

export function chunkText(text, maxChars = 1400) {
  if (!text || !text.trim()) return [];
  const paragraphs = text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const chunks = [];
  let buf = '';
  let idx = 0;

  for (const p of paragraphs) {
    if ((buf + '\n\n' + p).length > maxChars && buf.length > 0) {
      chunks.push({
        chunk_index: idx++,
        content: buf.trim(),
        content_type: buf.includes('=') || buf.includes('$') ? 'mixed' : 'paragraph',
        token_estimate: Math.ceil(buf.length / 4),
      });
      buf = p;
    } else {
      buf = buf ? `${buf}\n\n${p}` : p;
    }
  }
  if (buf.trim()) {
    chunks.push({
      chunk_index: idx++,
      content: buf.trim(),
      content_type: buf.includes('=') || buf.includes('$') ? 'mixed' : 'paragraph',
      token_estimate: Math.ceil(buf.length / 4),
    });
  }
  return chunks;
}

export async function listSources(filters = {}) {
  const sb = getSupabase();
  let q = sb
    .from('lecture_sources')
    .select('*, subjects(id,name_ar,color), lectures(id,title), current_version:source_versions!fk_lecture_sources_current_version(*)')
    .eq('is_active', true)
    .order('created_at', { ascending: false });
  if (filters.subjectId) q = q.eq('subject_id', filters.subjectId);
  if (filters.lectureId) q = q.eq('lecture_id', filters.lectureId);
  if (filters.approvalStatus) q = q.eq('approval_status', filters.approvalStatus);
  if (filters.search) q = q.ilike('title', `%${filters.search}%`);
  const { data, error } = await q;
  if (error) throw new Error(normalizeError(error));
  return data || [];
}

export async function uploadSourceFile({ file, title, description, subject_id, chapter_id, unit_id, lecture_id, existingSourceId = null, changeSummary = '' }) {
  if (!file) throw new Error('يرجى اختيار ملف أولاً.');
  if (file.size > APP_CONFIG.maxUploadBytes) {
    throw new Error('حجم الملف يتجاوز الحد المسموح به (25 ميجابايت).');
  }

  const sourceType = detectSourceType(file.type, file.name);
  const allowed = APP_CONFIG.allowedMimeTypes.includes(file.type) || ['txt', 'csv', 'pdf', 'docx', 'image'].includes(sourceType);
  if (!allowed) {
    throw new Error('نوع الملف غير مدعوم. الأنواع المدعومة: PDF, DOCX, TXT, CSV, MD, PNG, JPEG, WebP.');
  }

  const sb = getSupabase();
  const user = await getCurrentUser();
  const hash = await sha256File(file);
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');

  let sourceId = existingSourceId;
  let versionNumber = 1;

  if (existingSourceId) {
    const { data: prevVersions } = await sb
      .from('source_versions')
      .select('version_number')
      .eq('source_id', existingSourceId)
      .order('version_number', { ascending: false })
      .limit(1);
    versionNumber = (prevVersions?.[0]?.version_number || 0) + 1;
  } else {
    const { data: createdSource, error: srcErr } = await sb
      .from('lecture_sources')
      .insert({
        owner_id: user.id,
        subject_id,
        chapter_id: chapter_id || null,
        unit_id: unit_id || null,
        lecture_id: lecture_id || null,
        title: title?.trim() || file.name,
        description: description?.trim() || null,
        source_type: sourceType,
        processing_status: 'processing',
        approval_status: 'pending',
      })
      .select()
      .single();
    if (srcErr) throw new Error(normalizeError(srcErr));
    sourceId = createdSource.id;
  }

  const storagePath = `${user.id}/${sourceId}/v${versionNumber}_${Date.now()}_${safeName}`;
  const { error: upErr } = await sb.storage
    .from(APP_CONFIG.storageBucket)
    .upload(storagePath, file, { contentType: file.type || 'application/octet-stream', upsert: false });

  if (upErr) throw new Error(`فشل رفع الملف للتخزين الآمن: ${normalizeError(upErr)}`);

  // Honest extraction: only claim full extraction for plain text / CSV / MD files.
  let extractedText = null;
  let extractionMethod = 'none';
  let extractionStatus = 'needs_ocr';
  let extractionNotes = null;
  let processingStatus = 'needs_ocr';

  if (sourceType === 'txt' || sourceType === 'csv') {
    extractedText = await file.text();
    extractionMethod = sourceType === 'csv' ? 'client_csv' : 'client_text';
    extractionStatus = extractedText.trim() ? 'completed' : 'partial';
    processingStatus = extractedText.trim() ? 'extracted' : 'partial';
    extractionNotes = 'تم استخراج النص الكامل مباشرة من الملف النصي.';
  } else if (sourceType === 'pdf') {
    extractionNotes = 'تم حفظ ملف PDF بشكل آمن. يتطلب استخراج النص الكامل أو الصور تشغيل التحليل عبر مزود ذكاء اصطناعي يدعم الملفات أو لصق النص ومراجعته يدوياً.';
    extractionStatus = 'needs_ocr';
    processingStatus = 'needs_ocr';
  } else if (sourceType === 'docx') {
    extractionNotes = 'تم حفظ ملف DOCX بشكل آمن. يمكنك لصق النص المستخرج للمراجعة والاعتماد أو تشغيل التحليل المتاح.';
    extractionStatus = 'needs_ocr';
    processingStatus = 'needs_ocr';
  } else if (sourceType === 'image') {
    extractionNotes = 'تم حفظ الصورة بشكل آمن. يتطلب استخراج محتوى الصورة مزود OCR / Multimodal مُفعّل أو كتابة الملخص يدوياً.';
    extractionStatus = 'needs_ocr';
    processingStatus = 'needs_ocr';
  }

  const { data: version, error: verErr } = await sb
    .from('source_versions')
    .insert({
      owner_id: user.id,
      source_id: sourceId,
      version_number: versionNumber,
      storage_path: storagePath,
      original_filename: file.name,
      mime_type: file.type || 'application/octet-stream',
      file_size_bytes: file.size,
      sha256_hash: hash,
      extracted_text: extractedText,
      extraction_method: extractionMethod,
      extraction_status: extractionStatus,
      extraction_notes: extractionNotes,
      change_summary: changeSummary || (versionNumber === 1 ? 'الإصدار الأول' : `إصدار محدث v${versionNumber}`),
    })
    .select()
    .single();
  if (verErr) throw new Error(normalizeError(verErr));

  if (extractedText && extractedText.trim()) {
    const chunks = chunkText(extractedText).map((c) => ({
      ...c,
      owner_id: user.id,
      source_id: sourceId,
      version_id: version.id,
    }));
    if (chunks.length) {
      await sb.from('source_chunks').insert(chunks);
    }
  }

  // Update parent source metadata without silently overwriting old approved versions
  await sb
    .from('lecture_sources')
    .update({
      current_version_id: version.id,
      version_count: versionNumber,
      processing_status: processingStatus,
      approval_status: 'pending',
    })
    .eq('id', sourceId);

  return { sourceId, version };
}

export async function saveManualTextSource({ title, subject_id, chapter_id, unit_id, lecture_id, text, description = '' }) {
  const sb = getSupabase();
  const user = await getCurrentUser();
  if (!text?.trim()) throw new Error('يرجى إدخال نص المصدر التعليمي.');

  const { data: src, error: srcErr } = await sb
    .from('lecture_sources')
    .insert({
      owner_id: user.id,
      subject_id,
      chapter_id: chapter_id || null,
      unit_id: unit_id || null,
      lecture_id: lecture_id || null,
      title: title?.trim() || 'ملاحظات نصية',
      description: description?.trim() || null,
      source_type: 'notes',
      processing_status: 'extracted',
      approval_status: 'pending',
    })
    .select()
    .single();
  if (srcErr) throw new Error(normalizeError(srcErr));

  const { data: ver, error: verErr } = await sb
    .from('source_versions')
    .insert({
      owner_id: user.id,
      source_id: src.id,
      version_number: 1,
      extracted_text: text.trim(),
      extraction_method: 'manual',
      extraction_status: 'completed',
      extraction_notes: 'نص تعليمي مُدخل يدوياً وجاهز للمراجعة والاعتماد.',
      change_summary: 'إدخال نصي أولي',
    })
    .select()
    .single();
  if (verErr) throw new Error(normalizeError(verErr));

  const chunks = chunkText(text).map((c) => ({
    ...c,
    owner_id: user.id,
    source_id: src.id,
    version_id: ver.id,
  }));
  if (chunks.length) await sb.from('source_chunks').insert(chunks);

  await sb.from('lecture_sources').update({ current_version_id: ver.id }).eq('id', src.id);
  return { source: src, version: ver };
}

export async function updateVersionTextAndChunks(sourceId, versionId, extractedText) {
  const sb = getSupabase();
  const user = await getCurrentUser();
  const clean = (extractedText || '').trim();
  const { error } = await sb
    .from('source_versions')
    .update({
      extracted_text: clean,
      extraction_method: 'manual',
      extraction_status: clean ? 'completed' : 'pending',
      extraction_notes: clean ? 'تمت مراجعة وتحديث النص المستخرج يدوياً.' : 'النص فارغ.',
    })
    .eq('id', versionId);
  if (error) throw new Error(normalizeError(error));

  await sb.from('source_chunks').delete().eq('version_id', versionId);
  const chunks = chunkText(clean).map((c) => ({
    ...c,
    owner_id: user.id,
    source_id: sourceId,
    version_id: versionId,
  }));
  if (chunks.length) await sb.from('source_chunks').insert(chunks);

  await sb
    .from('lecture_sources')
    .update({ processing_status: clean ? 'extracted' : 'needs_ocr' })
    .eq('id', sourceId);
}

export async function setSourceApproval(sourceId, versionId, status) {
  const sb = getSupabase();
  const nowIso = new Date().toISOString();
  const { error } = await sb
    .from('lecture_sources')
    .update({
      approval_status: status,
      approved_at: status === 'approved' ? nowIso : null,
    })
    .eq('id', sourceId);
  if (error) throw new Error(normalizeError(error));

  if (versionId && (status === 'approved' || status === 'rejected' || status === 'outdated')) {
    await sb
      .from('source_versions')
      .update({ is_approved: status === 'approved', approved_at: status === 'approved' ? nowIso : null })
      .eq('id', versionId);
  }
}

export async function getSignedFileUrl(storagePath, expiresSeconds = 300) {
  if (!storagePath) return null;
  const { data, error } = await getSupabase().storage
    .from(APP_CONFIG.storageBucket)
    .createSignedUrl(storagePath, expiresSeconds);
  if (error) throw new Error(normalizeError(error));
  return data?.signedUrl || null;
}

export async function listSourceVersions(sourceId) {
  const { data, error } = await getSupabase()
    .from('source_versions')
    .select('*')
    .eq('source_id', sourceId)
    .order('version_number', { ascending: false });
  if (error) throw new Error(normalizeError(error));
  return data || [];
}

export async function analyzeSourceWithAI(sourceId, versionId, providerId = null) {
  return invokeFunction(APP_CONFIG.edgeFunctions.analyzeSource, {
    source_id: sourceId,
    version_id: versionId,
    provider_id: providerId,
  });
}
