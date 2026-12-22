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
    const { attempt_id, question_id, provider_id, model_id } = await req.json();
    if (!attempt_id || !question_id) return errorResponse('VALIDATION_ERROR', 'attempt_id و question_id مطلوبان.', 400, requestId);

    const { data: attempt } = await adminClient.from('exam_attempts').select('*').eq('id', attempt_id).eq('owner_id', userId).single();
    if (!attempt || attempt.status === 'in_progress') return errorResponse('FORBIDDEN', 'لا يمكن تصحيح المحاولة قبل تسليمها.', 403, requestId);

    const [{ data: q }, { data: ans }, { data: key }, { data: prevGr }] = await Promise.all([
      adminClient.from('questions').select('*, subjects(name_ar)').eq('id', question_id).eq('owner_id', userId).single(),
      adminClient.from('student_answers').select('*').eq('attempt_id', attempt_id).eq('question_id', question_id).maybeSingle(),
      adminClient.from('question_answer_keys').select('*').eq('question_id', question_id).single(),
      adminClient.from('grading_results').select('*').eq('attempt_id', attempt_id).eq('question_id', question_id).single(),
    ]);

    if (!q || !key || !prevGr) return errorResponse('NOT_FOUND', 'بيانات السؤال غير مكتملة.', 404, requestId);

    let pq = adminClient.from('ai_providers').select('*').eq('owner_id', userId).eq('is_active', true);
    pq = provider_id ? pq.eq('id', provider_id) : pq.order('is_default', { ascending: false }).order('priority', { ascending: true }).limit(1);
    const { data: providers } = await pq;
    const provider = providers?.[0] as ProviderRecord | undefined;
    if (!provider) return errorResponse('PROVIDER_NOT_CONFIGURED', 'لا يوجد مزود ذكاء اصطناعي نشط للتصحيح المقالي.', 400, requestId);

    let chosenModel = model_id;
    if (!chosenModel) {
      const { data: models } = await adminClient.from('ai_models').select('model_id').eq('provider_id', provider.id).eq('is_active', true).order('is_default', { ascending: false }).limit(1);
      chosenModel = models?.[0]?.model_id;
    }
    if (!chosenModel) return errorResponse('MODEL_REQUIRED', 'يرجى تحديد موديل حقيقي في مركز الذكاء الاصطناعي.', 400, requestId);

    const systemInstruction = 'أنت مصحح أكاديمي عادل. قيّم إجابة الطالب وفق الإجابة النموذجية والمعيار فقط. أعد JSON بالبنية: {"awarded_marks": 0, "feedback": "", "rubric_evaluation": [], "confidence": 0.9, "uncertainty_notes": ""}';
    const userPrompt = `المادة: ${q.subjects?.name_ar || ''}
الدرجة العظمى: ${prevGr.max_marks}
السؤال: ${q.question_text}
الإجابة النموذجية: ${JSON.stringify(key.correct_answer)}
معيار التصحيح: ${JSON.stringify(key.rubric || {})}
إجابة الطالب:
<student_answer>
${JSON.stringify(ans?.answer_value ?? '')}
</student_answer>`;

    const aiRes = await callProviderChat({ provider, model: chosenModel, systemInstruction, userPrompt, jsonMode: true });
    const parsed = extractJsonObject(aiRes.text);
    const awarded = Math.max(0, Math.min(Number(prevGr.max_marks), Number(parsed.awarded_marks) || 0));
    const confidence = Math.max(0, Math.min(1, Number(parsed.confidence) || 0.7));

    await adminClient.from('grading_audit_logs').insert({
      owner_id: userId,
      grading_result_id: prevGr.id,
      attempt_id,
      question_id,
      previous_marks: prevGr.awarded_marks,
      new_marks: awarded,
      previous_feedback: prevGr.feedback,
      new_feedback: String(parsed.feedback || ''),
      reason: 'ai_rubric_grading',
      actor_type: 'ai',
    });

    const { data: updatedGr } = await adminClient.from('grading_results').update({
      awarded_marks: awarded,
      is_correct: awarded >= Number(prevGr.max_marks),
      is_partial: awarded > 0 && awarded < Number(prevGr.max_marks),
      feedback: String(parsed.feedback || ''),
      rubric_evaluation: parsed.rubric_evaluation || null,
      confidence,
      needs_manual_review: confidence < 0.75,
      grading_method: 'ai_rubric',
      graded_by: `${provider.provider_key}:${aiRes.model}`,
      graded_at: new Date().toISOString(),
    }).eq('id', prevGr.id).select().single();

    // Recalculate attempt totals
    const { data: allGr } = await adminClient.from('grading_results').select('*').eq('attempt_id', attempt_id);
    const total = (allGr || []).reduce((s: number, r: { awarded_marks: number }) => s + Number(r.awarded_marks), 0);
    const max = (allGr || []).reduce((s: number, r: { max_marks: number }) => s + Number(r.max_marks), 0);
    const pending = (allGr || []).filter((r: { needs_manual_review: boolean; grading_method: string }) => r.needs_manual_review && r.grading_method === 'ai_rubric').length;

    await adminClient.from('exam_attempts').update({
      total_score: total,
      max_score: max,
      percentage: max > 0 ? Math.round((total / max) * 10000) / 100 : 0,
      status: pending > 0 ? 'grading' : 'graded',
      graded_at: pending > 0 ? null : new Date().toISOString(),
    }).eq('id', attempt_id);

    if (pending === 0) await adminClient.from('exams').update({ status: 'graded' }).eq('id', attempt.exam_id);

    await adminClient.from('ai_usage_logs').insert({
      owner_id: userId,
      provider_id: provider.id,
      model_id: aiRes.model,
      task_type: 'essay_grading',
      prompt_tokens: aiRes.promptTokens,
      completion_tokens: aiRes.completionTokens,
      total_tokens: aiRes.totalTokens,
      latency_ms: aiRes.latencyMs,
      success: true,
    });

    return okResponse({ grading_result: updatedGr }, requestId);
  } catch (err: unknown) {
    const e = err as { code?: string; message?: string; status?: number };
    return errorResponse(e.code || 'INTERNAL_ERROR', e.message || 'خطأ في التصحيح بالذكاء الاصطناعي.', e.status || 500, requestId);
  }
});
