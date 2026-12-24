/**
 * Provider-Independent AI Adapter Layer (Server-Side ONLY)
 * Supports: OpenAI, Anthropic Claude, Google Gemini, Vercel AI Gateway,
 * OpenAI-compatible custom HTTPS endpoints, and authorized MCP HTTP servers.
 * NotebookLM is explicitly assisted export/import only (no unofficial calls).
 */

export interface ProviderRecord {
  id: string;
  provider_key: string;
  name: string;
  provider_type: string;
  connection_method: string;
  base_url: string | null;
  secret_env_name: string | null;
  capabilities: Record<string, boolean>;
  is_active: boolean;
}

export interface AiCallResult {
  text: string;
  model: string;
  promptTokens: number | null;
  completionTokens: number | null;
  totalTokens: number | null;
  latencyMs: number;
}

// Only these platform secrets may be referenced by a provider row. The row is
// writable by its owner, so any other name (for example SUPABASE_SERVICE_ROLE_KEY)
// must never be read or sent to a remote host.
const ALLOWED_SECRET_NAMES = new Set([
  'OPENAI_API_KEY',
  'ANTHROPIC_API_KEY',
  'GEMINI_API_KEY',
  'AI_GATEWAY_API_KEY',
  'MCP_SERVER_TOKEN',
  'CUSTOM_AI_API_KEY',
]);

export function isAllowedSecretName(name: string): boolean {
  return ALLOWED_SECRET_NAMES.has(name) || /^CUSTOM_AI_[A-Z0-9_]{1,40}_KEY$/.test(name);
}

export function resolveSecret(provider: ProviderRecord): string | null {
  const envName = provider.secret_env_name?.trim();
  if (envName && !isAllowedSecretName(envName)) return null;
  if (!envName) {
    const defaults: Record<string, string> = {
      openai: 'OPENAI_API_KEY',
      anthropic: 'ANTHROPIC_API_KEY',
      gemini: 'GEMINI_API_KEY',
      vercel_gateway: 'AI_GATEWAY_API_KEY',
      mcp_http: 'MCP_SERVER_TOKEN',
      openai_compatible: 'CUSTOM_AI_API_KEY',
      custom_http: 'CUSTOM_AI_API_KEY',
    };
    const fallback = defaults[provider.provider_type];
    return fallback ? (Deno.env.get(fallback) ?? null) : null;
  }
  return Deno.env.get(envName) ?? null;
}

export async function callProviderChat(params: {
  provider: ProviderRecord;
  model: string;
  systemInstruction: string;
  userPrompt: string;
  timeoutMs?: number;
  jsonMode?: boolean;
}): Promise<AiCallResult> {
  const { provider, model, systemInstruction, userPrompt, timeoutMs = 60000, jsonMode = true } = params;

  if (provider.provider_type === 'notebooklm_assisted') {
    throw {
      code: 'UNSUPPORTED_CAPABILITY',
      message: 'NotebookLM يعمل بمسار التصدير والاستيراد المُساعد فقط ولا يوفر API عام للاتصال المباشر.',
      status: 400,
    };
  }

  const secret = resolveSecret(provider);
  if (!secret) {
    const envName = provider.secret_env_name || `${provider.provider_type.toUpperCase()}_API_KEY`;
    throw {
      code: 'PROVIDER_NOT_CONFIGURED',
      message: `المفتاح السري ${envName} غير مضبوط في Supabase Edge Function Secrets.`,
      status: 400,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const started = Date.now();

  try {
    if (provider.provider_type === 'openai' || provider.provider_type === 'vercel_gateway' || provider.provider_type === 'openai_compatible') {
      const base = (provider.base_url || (provider.provider_type === 'vercel_gateway' ? 'https://ai-gateway.vercel.sh/v1' : 'https://api.openai.com/v1')).replace(/\/$/, '');
      const res = await fetch(`${base}/chat/completions`, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${secret}`,
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: systemInstruction },
            { role: 'user', content: userPrompt },
          ],
          temperature: 0.3,
          ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
        }),
      });
      return await parseOpenAiResponse(res, model, Date.now() - started);
    }

    if (provider.provider_type === 'anthropic' || provider.provider_type === 'anthropic_compatible') {
      const base = (provider.base_url || 'https://api.anthropic.com/v1').replace(/\/$/, '');
      const res = await fetch(`${base}/messages`, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': secret,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model,
          max_tokens: 4096,
          system: systemInstruction,
          messages: [{ role: 'user', content: userPrompt }],
          temperature: 0.3,
        }),
      });
      return await parseAnthropicResponse(res, model, Date.now() - started);
    }

    if (provider.provider_type === 'gemini' || provider.provider_type === 'google_compatible') {
      const base = (provider.base_url || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/$/, '');
      const res = await fetch(`${base}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(secret)}`, {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: {
            temperature: 0.3,
            ...(jsonMode ? { responseMimeType: 'application/json' } : {}),
          },
        }),
      });
      return await parseGeminiResponse(res, model, Date.now() - started);
    }

    throw {
      code: 'UNSUPPORTED_CAPABILITY',
      message: `نوع المزود ${provider.provider_type} يتطلب تهيئة مخصصة.`,
      status: 400,
    };
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw { code: 'TIMEOUT', message: `انتهت مهلة الاتصال بالمزود (${timeoutMs}ms).`, status: 504 };
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function classifyHttpError(status: number, bodyText: string) {
  if (status === 401 || status === 403) return { code: 'PROVIDER_AUTH_FAILED', message: 'فشل المصادقة مع مزود الذكاء الاصطناعي. تحقق من صحة المفتاح السري.', status: 502 };
  if (status === 429) return { code: 'RATE_LIMITED', message: 'تم تجاوز حد الطلبات (Rate Limit). حاول لاحقاً.', status: 429 };
  if (status === 402 || bodyText.toLowerCase().includes('insufficient_quota') || bodyText.toLowerCase().includes('credit')) {
    return { code: 'INSUFFICIENT_CREDITS', message: 'رصيد المزود غير كافٍ.', status: 402 };
  }
  if (status >= 500) return { code: 'PROVIDER_OUTAGE', message: `عطل مؤقت لدى المزود (HTTP ${status}).`, status: 503 };
  return { code: 'PROVIDER_ERROR', message: `خطأ من المزود (HTTP ${status}): ${bodyText.slice(0, 260)}`, status: 502 };
}

async function parseOpenAiResponse(res: Response, model: string, latencyMs: number): Promise<AiCallResult> {
  if (!res.ok) throw classifyHttpError(res.status, await res.text());
  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content;
  if (!text) throw { code: 'INVALID_AI_RESPONSE', message: 'رد فارغ من مزود الذكاء الاصطناعي.', status: 502 };
  return {
    text,
    model: data.model || model,
    promptTokens: data.usage?.prompt_tokens ?? null,
    completionTokens: data.usage?.completion_tokens ?? null,
    totalTokens: data.usage?.total_tokens ?? null,
    latencyMs,
  };
}

async function parseAnthropicResponse(res: Response, model: string, latencyMs: number): Promise<AiCallResult> {
  if (!res.ok) throw classifyHttpError(res.status, await res.text());
  const data = await res.json();
  const text = (data?.content || []).filter((c: { type: string }) => c.type === 'text').map((c: { text: string }) => c.text).join('\n');
  if (!text) throw { code: 'INVALID_AI_RESPONSE', message: 'رد فارغ من Anthropic.', status: 502 };
  return {
    text,
    model: data.model || model,
    promptTokens: data.usage?.input_tokens ?? null,
    completionTokens: data.usage?.output_tokens ?? null,
    totalTokens: (data.usage?.input_tokens ?? 0) + (data.usage?.output_tokens ?? 0),
    latencyMs,
  };
}

async function parseGeminiResponse(res: Response, model: string, latencyMs: number): Promise<AiCallResult> {
  if (!res.ok) throw classifyHttpError(res.status, await res.text());
  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text || '').join('') ?? '';
  if (!text) throw { code: 'INVALID_AI_RESPONSE', message: 'رد فارغ من Google Gemini.', status: 502 };
  return {
    text,
    model,
    promptTokens: data.usageMetadata?.promptTokenCount ?? null,
    completionTokens: data.usageMetadata?.candidatesTokenCount ?? null,
    totalTokens: data.usageMetadata?.totalTokenCount ?? null,
    latencyMs,
  };
}

export function extractJsonObject(raw: string): Record<string, unknown> {
  const trimmed = raw.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const match = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i) || trimmed.match(/(\{[\s\S]*\})/);
    if (!match) throw { code: 'INVALID_AI_RESPONSE', message: 'لم يرجع المزود صيغة JSON صالحة.', status: 502 };
    try {
      return JSON.parse(match[1]);
    } catch {
      throw { code: 'INVALID_AI_RESPONSE', message: 'تعذر تحليل JSON الناتج عن الذكاء الاصطناعي.', status: 502 };
    }
  }
}
