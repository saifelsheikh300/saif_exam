/**
 * Saif Exam — Centralized Supabase Client & Error Normalizer
 * Uses official @supabase/supabase-js ESM CDN build (zero build step).
 */
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm';
import { APP_CONFIG } from '../config.js';

let _client = null;

export function getSupabase() {
  if (!_client) {
    _client = createClient(APP_CONFIG.supabaseUrl, APP_CONFIG.supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  }
  return _client;
}

export function normalizeError(err) {
  if (!err) return 'حدث خطأ غير متوقع.';
  if (typeof err === 'string') return err;
  const msg = err.message || err.error_description || err.error || String(err);
  if (msg.includes('Invalid login credentials')) return 'البريد الإلكتروني أو كلمة المرور غير صحيحة.';
  if (msg.includes('Email not confirmed')) return 'يرجى تأكيد بريدك الإلكتروني أولاً أو تفعيل الدخول بدون تأكيد في Supabase Auth.';
  if (msg.includes('AUTH_REQUIRED')) return 'يجب تسجيل الدخول لتنفيذ هذه العملية.';
  if (msg.includes('EXAM_HAS_NO_QUESTIONS')) return 'لا يمكن بدء الامتحان لأنه لا يحتوي على أسئلة بعد.';
  if (msg.includes('ATTEMPT_NOT_SUBMITTED')) return 'لا يمكن عرض الإجابات أو النتائج قبل تسليم الامتحان.';
  if (msg.includes('duplicate key')) return 'هذا السجل موجود بالفعل.';
  if (msg.includes('Failed to fetch')) return 'تعذر الاتصال بالخادم. تحقق من اتصال الإنترنت.';
  return msg;
}

/**
 * Invoke a Supabase Edge Function with consistent response contract.
 */
export async function invokeFunction(functionName, payload = {}) {
  const sb = getSupabase();
  const { data: sessionData } = await sb.auth.getSession();
  const accessToken = sessionData?.session?.access_token;

  const res = await fetch(`${APP_CONFIG.supabaseUrl}/functions/v1/${functionName}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: APP_CONFIG.supabaseAnonKey,
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: JSON.stringify(payload),
  });

  let json = null;
  try {
    json = await res.json();
  } catch {
    json = { success: false, data: null, error: { code: 'INVALID_RESPONSE', message: `HTTP ${res.status}` } };
  }

  if (!res.ok || json?.success === false) {
    const errObj = json?.error || { code: `HTTP_${res.status}`, message: json?.message || 'فشل استدعاء الخادم.' };
    const err = new Error(typeof errObj === 'string' ? errObj : (errObj.message || 'فشل استدعاء الخادم.'));
    err.code = typeof errObj === 'object' ? errObj.code : 'FUNCTION_ERROR';
    err.requestId = json?.request_id || null;
    err.status = res.status;
    throw err;
  }

  return json;
}
