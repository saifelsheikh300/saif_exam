/**
 * Saif Exam — AI Hub, Provider Registry, Prompt Studio & Assisted NotebookLM Service
 * SECURITY: Never sends or receives provider API secrets from the browser!
 */
import { APP_CONFIG } from '../config.js';
import { getSupabase, normalizeError, invokeFunction } from '../api/supabase-client.js';
import { getCurrentUser } from '../auth/auth-service.js';

export async function listProviders() {
  const { data, error } = await getSupabase()
    .from('ai_providers')
    .select('*, ai_models(*)')
    .order('priority', { ascending: true });
  if (error) throw new Error(normalizeError(error));
  return data || [];
}

export async function saveProvider(payload, id = null) {
  const sb = getSupabase();
  const user = await getCurrentUser();
  const row = {
    provider_key: payload.provider_key?.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_'),
    name: payload.name?.trim(),
    provider_type: payload.provider_type,
    connection_method: payload.connection_method || 'edge_secret',
    base_url: payload.base_url?.trim() || null,
    secret_env_name: payload.secret_env_name?.trim() || null,
    capabilities: payload.capabilities || {},
    priority: Number(payload.priority) || 10,
    is_default: Boolean(payload.is_default),
    is_active: payload.is_active !== false,
    setup_instructions: payload.setup_instructions?.trim() || null,
  };
  if (id) {
    const { data, error } = await sb.from('ai_providers').update(row).eq('id', id).select().single();
    if (error) throw new Error(normalizeError(error));
    return data;
  }
  const { data, error } = await sb.from('ai_providers').insert({ ...row, owner_id: user.id }).select().single();
  if (error) throw new Error(normalizeError(error));
  return data;
}

export async function addProviderModel(providerId, modelId, displayName) {
  const sb = getSupabase();
  const user = await getCurrentUser();
  const { data, error } = await sb
    .from('ai_models')
    .insert({
      owner_id: user.id,
      provider_id: providerId,
      model_id: modelId.trim(),
      display_name: displayName?.trim() || modelId.trim(),
      source: 'user_configured',
    })
    .select()
    .single();
  if (error) throw new Error(normalizeError(error));
  return data;
}

export async function checkProviderHealth(providerId) {
  return invokeFunction(APP_CONFIG.edgeFunctions.providerHealthCheck, { provider_id: providerId });
}

export async function listAiJobs(limit = 30) {
  const { data, error } = await getSupabase()
    .from('ai_jobs')
    .select('*, ai_providers(name,provider_type)')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw new Error(normalizeError(error));
  return data || [];
}

export async function listAiUsageLogs(limit = 40) {
  const { data, error } = await getSupabase()
    .from('ai_usage_logs')
    .select('*, ai_providers(name)')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw new Error(normalizeError(error));
  return data || [];
}

// Prompt Studio
export async function listPrompts() {
  const { data, error } = await getSupabase()
    .from('prompt_templates')
    .select('*, versions:prompt_versions!prompt_versions_template_id_fkey(*)')
    .order('is_system_default', { ascending: false })
    .order('created_at', { ascending: false });
  if (error) throw new Error(normalizeError(error));
  return (data || []).map((t) => ({
    ...t,
    versions: (t.versions || []).sort((a, b) => b.version_number - a.version_number),
  }));
}

export async function savePromptTemplate({ id = null, name, slug, category, description, system_instruction, user_template, change_notes = '' }) {
  const sb = getSupabase();
  const user = await getCurrentUser();
  const vars = Array.from(new Set([...(user_template.matchAll(/\{\{(\w+)\}\}/g))].map((m) => m[1])));

  if (!id) {
    const cleanSlug = (slug || name).trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_|_$/g, '') || `prompt_${Date.now()}`;
    const { data: tpl, error: tErr } = await sb
      .from('prompt_templates')
      .insert({ owner_id: user.id, name: name.trim(), slug: cleanSlug, category, description: description?.trim() || null })
      .select()
      .single();
    if (tErr) throw new Error(normalizeError(tErr));

    const { data: ver, error: vErr } = await sb
      .from('prompt_versions')
      .insert({
        owner_id: user.id,
        template_id: tpl.id,
        version_number: 1,
        system_instruction: system_instruction.trim(),
        user_template: user_template.trim(),
        variables: vars,
        change_notes: change_notes || 'الإصدار الأول',
      })
      .select()
      .single();
    if (vErr) throw new Error(normalizeError(vErr));

    await sb.from('prompt_templates').update({ active_version_id: ver.id }).eq('id', tpl.id);
    return { template: tpl, version: ver };
  }

  // New version (preserve history!)
  const { data: prev } = await sb
    .from('prompt_versions')
    .select('version_number')
    .eq('template_id', id)
    .order('version_number', { ascending: false })
    .limit(1);
  const nextVer = (prev?.[0]?.version_number || 0) + 1;

  const { data: ver, error: vErr } = await sb
    .from('prompt_versions')
    .insert({
      owner_id: user.id,
      template_id: id,
      version_number: nextVer,
      system_instruction: system_instruction.trim(),
      user_template: user_template.trim(),
      variables: vars,
      change_notes: change_notes || `تحديث إلى الإصدار v${nextVer}`,
    })
    .select()
    .single();
  if (vErr) throw new Error(normalizeError(vErr));

  await sb
    .from('prompt_templates')
    .update({ name: name.trim(), category, description: description?.trim() || null, active_version_id: ver.id })
    .eq('id', id);

  return { version: ver };
}

export async function togglePromptActive(id, isActive) {
  const { error } = await getSupabase().from('prompt_templates').update({ is_active: isActive }).eq('id', id);
  if (error) throw new Error(normalizeError(error));
}

export function buildNotebookLmExportPackage({ subjectName, lectures, sources }) {
  const sourceBlocks = sources.map((s, i) => `
--- SOURCE ${i + 1}: ${s.title} (${s.source_type}) ---
${s.current_version?.extracted_text || '[لا يوجد نص مستخرج — ارفع الملف نفسه إلى NotebookLM]'}
`).join('\n');

  const jsonContract = JSON.stringify({
    title: `امتحان ${subjectName}`,
    duration_minutes: 30,
    questions: [
      {
        question_type: 'mcq',
        question_text: 'نص السؤال هنا',
        options: [
          { option_key: 'A', option_text: 'الاختيار الأول' },
          { option_key: 'B', option_text: 'الاختيار الثاني' },
          { option_key: 'C', option_text: 'الاختيار الثالث' },
          { option_key: 'D', option_text: 'الاختيار الرابع' },
        ],
        correct_answer: 'A',
        explanation: 'شرح الإجابة مع الإشارة للمصدر',
        difficulty: 'medium',
        marks: 1,
        topic: 'اسم الموضوع',
      },
    ],
  }, null, 2);

  return `# Saif Exam — NotebookLM Assisted Source Package
المادة: ${subjectName}
المحاضرات المشمولة: ${lectures.map((l) => l.title).join(' | ') || '—'}

## التعليمات المطلوبة لإرسالها إلى NotebookLM
استخدم المصادر المرفقة أدناه فقط لتوليد أسئلة امتحان دقيقة دون اختراع محتوى خارج المنهج.
أعد الناتج بصيغة JSON مطابقة للنموذج التالي فقط:

\`\`\`json
${jsonContract}
\`\`\`

## المصادر المعتمدة
${sourceBlocks}
`;
}
