import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { handleOptions } from '../_shared/cors.ts';
import { okResponse, errorResponse } from '../_shared/response.ts';
import { authenticateRequest } from '../_shared/auth.ts';
import { resolveSecret, type ProviderRecord } from '../_shared/providers.ts';

Deno.serve(async (req: Request) => {
  const opt = handleOptions(req);
  if (opt) return opt;
  const requestId = crypto.randomUUID();

  try {
    const { userId, adminClient } = await authenticateRequest(req);
    const body = await req.json();
    const providerId = body?.provider_id;
    if (!providerId) return errorResponse('VALIDATION_ERROR', 'provider_id مطلوب.', 400, requestId);

    const { data: provider, error } = await adminClient
      .from('ai_providers')
      .select('*')
      .eq('id', providerId)
      .eq('owner_id', userId)
      .single();

    if (error || !provider) return errorResponse('NOT_FOUND', 'المزود غير موجود.', 404, requestId);
    const p = provider as ProviderRecord;

    if (p.provider_type === 'notebooklm_assisted') {
      return okResponse({ status: 'assisted_only', message: 'مسار التصدير والاستيراد المُساعد متاح ويعمل بدون مفتاح API.' }, requestId);
    }

    const secret = resolveSecret(p);
    const nowIso = new Date().toISOString();
    if (!secret) {
      const envName = p.secret_env_name || `${p.provider_type.toUpperCase()}_API_KEY`;
      const msg = `المفتاح السري ${envName} غير مضبوط في Supabase Edge Function Secrets.`;
      await adminClient.from('ai_providers').update({ connection_status: 'unconfigured', last_checked_at: nowIso, last_error: msg }).eq('id', p.id);
      return okResponse({ status: 'unconfigured', secret_env_name: envName, message: msg }, requestId);
    }

    let ok = false;
    let modelsFound: string[] = [];
    let errMsg: string | null = null;

    try {
      if (p.provider_type === 'openai' || p.provider_type === 'vercel_gateway' || p.provider_type === 'openai_compatible') {
        const base = (p.base_url || (p.provider_type === 'vercel_gateway' ? 'https://ai-gateway.vercel.sh/v1' : 'https://api.openai.com/v1')).replace(/\/$/, '');
        const res = await fetch(`${base}/models`, { headers: { Authorization: `Bearer ${secret}` } });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        modelsFound = (json?.data || []).map((m: { id: string }) => m.id).slice(0, 20);
        ok = true;
      } else if (p.provider_type === 'gemini' || p.provider_type === 'google_compatible') {
        const base = (p.base_url || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/$/, '');
        const res = await fetch(`${base}/models?key=${encodeURIComponent(secret)}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        modelsFound = (json?.models || []).map((m: { name: string }) => String(m.name).replace(/^models\//, '')).slice(0, 20);
        ok = true;
      } else if (p.provider_type === 'anthropic' || p.provider_type === 'anthropic_compatible') {
        const base = (p.base_url || 'https://api.anthropic.com/v1').replace(/\/$/, '');
        const res = await fetch(`${base}/models`, { headers: { 'x-api-key': secret, 'anthropic-version': '2023-06-01' } });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        modelsFound = (json?.data || []).map((m: { id: string }) => m.id).slice(0, 20);
        ok = true;
      } else {
        errMsg = `فحص الاتصال التلقائي غير مدعوم للنوع ${p.provider_type}.`;
      }
    } catch (e: unknown) {
      errMsg = e instanceof Error ? e.message : String(e);
    }

    await adminClient.from('ai_providers').update({
      connection_status: ok ? 'connected' : 'error',
      last_checked_at: nowIso,
      ...(ok ? { last_success_at: nowIso, last_error: null } : { last_error: errMsg }),
    }).eq('id', p.id);

    // Sync real discovered model identifiers without inventing names
    if (ok && modelsFound.length > 0) {
      const modelRows = modelsFound.slice(0, 10).map((mid, i) => ({
        owner_id: userId,
        provider_id: p.id,
        model_id: mid,
        display_name: mid,
        is_default: i === 0,
        source: 'provider_api',
      }));
      await adminClient.from('ai_models').upsert(modelRows, { onConflict: 'provider_id,model_id' });
    }

    return okResponse({ status: ok ? 'connected' : 'error', models_discovered: modelsFound, error: errMsg }, requestId);
  } catch (err: unknown) {
    const e = err as { code?: string; message?: string; status?: number };
    return errorResponse(e.code || 'INTERNAL_ERROR', e.message || 'خطأ داخلي.', e.status || 500, requestId);
  }
});
