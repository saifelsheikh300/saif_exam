import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { handleOptions } from '../_shared/cors.ts';
import { okResponse, errorResponse } from '../_shared/response.ts';
import { authenticateRequest } from '../_shared/auth.ts';
import { callProviderChat, extractJsonObject, type ProviderRecord } from '../_shared/providers.ts';

Deno.serve(async (req: Request) => {
  const opt = handleOptions(req);
  if (opt) return opt;
  const requestId = crypto.randomUUID();

  try {
    const { userId, adminClient } = await authenticateRequest(req);
    const { question_id, provider_id, model_id } = await req.json();
    if (!question_id) return errorResponse('VALIDATION_ERROR', 'question_id مطلوب.', 400, requestId);

    const [{ data: q }, { data: opts }, { data: key }, { data: qSrcs }] = await Promise.all([
      adminClient.from('questions').select('*, subjects(name_ar)').eq('id', question_id).eq('owner_id', userId).single(),
      adminClient.from('question_options').select('option_key,option_text').eq('question_id', question_id).order('display_order'),
      adminClient.from('question_answer_keys').select('*').eq('question_id', question_id).single(),
      adminClient.from('question_sources').select('source_id,excerpt').eq('question_id', question_id),
    ]);
    if (!q) return errorResponse('NOT_FOUND', 'السؤال غير موجود.', 404, requestId);

    // 1. Deterministic rule engine checks first
    const issues: string[] = [];
    if (!q.question_text?.trim()) issues.push('نص السؤال فارغ.');
    if (Number(q.marks) <= 0) issues.push('الدرجة غير صالحة.');
    if (q.question_type === 'mcq' && (opts || []).length < 2) issues.push('سؤال الاختيار من متعدد يجب أن يحتوي على خيارين على الأقل.');
    if (!key || key.correct_answer === null || key.correct_answer === undefined) issues.push('مفتاح الإجابة مفقود.');

    let passed = issues.length === 0;
    let confidence = passed ? 0.85 : 0.3;
    let validatorType: 'rule_engine' | 'ai' = 'rule_engine';

    // 2. Optional independent AI review if a configured provider exists
    let pq = adminClient.from('ai_providers').select('*').eq('owner_id', userId).eq('is_active', true);
    pq = provider_id ? pq.eq('id', provider_id) : pq.order('is_default', { ascending: false }).order('priority', { ascending: true }).limit(1);
    const { data: providers } = await pq;
    const provider = providers?.[0] as ProviderRecord | undefined;

    if (provider && provider.connection_status === 'connected') {
      const { data: models } = await adminClient.from('ai_models').select('model_id').eq('provider_id', provider.id).eq('is_active', true).order('is_default', { ascending: false }).limit(1);
      const chosenModel = model_id || models?.[0]?.model_id;
      if (chosenModel) {
        const aiRes = await callProviderChat({
          provider,
          model: chosenModel,
          systemInstruction: 'أنت مراجع جودة امتحانات مستقل. تحقق من وضوح السؤال وصحة مفتاح الإجابة وعدم وجود غموض. أعد JSON بالبنية: {"passed": true, "issues": [], "confidence": 0.9}',
          userPrompt: JSON.stringify({ question: q.question_text, type: q.question_type, options: opts, correct_answer: key?.correct_answer, explanation: key?.explanation, source_excerpts: (qSrcs || []).map((s: { excerpt?: string }) => s.excerpt) }),
          jsonMode: true,
        });
        const parsed = extractJsonObject(aiRes.text);
        validatorType = 'ai';
        passed = Boolean(parsed.passed) && issues.length === 0;
        if (Array.isArray(parsed.issues)) issues.push(...parsed.issues.map(String));
        confidence = Math.max(0, Math.min(1, Number(parsed.confidence) || 0.7));
      }
    }

    await adminClient.from('question_validation_logs').insert({
      owner_id: userId,
      question_id,
      validator_type: validatorType,
      passed,
      issues,
      confidence,
    });

    await adminClient.from('questions').update({
      validation_status: passed ? 'valid' : 'needs_review',
    }).eq('id', question_id);

    return okResponse({ passed, issues, confidence, validator_type: validatorType }, requestId);
  } catch (err: unknown) {
    const e = err as { code?: string; message?: string; status?: number };
    return errorResponse(e.code || 'INTERNAL_ERROR', e.message || 'خطأ في التحقق من السؤال.', e.status || 500, requestId);
  }
});
