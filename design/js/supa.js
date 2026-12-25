// Supabase client and auth helpers for the design page.
// Same client setup as the live app (new/js/api/supabase-client.js).
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm';
import { APP_CONFIG } from './config.js';

let client = null;

export function getSupabase() {
  if (!client) {
    client = createClient(APP_CONFIG.supabaseUrl, APP_CONFIG.supabaseAnonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    });
  }
  return client;
}

// Messages shown to the member. Raw server errors never reach the page.
export function friendlyError(err) {
  const m = String(err?.message || err || '').toLowerCase();
  if (m.includes('invalid login credentials')) return 'البريد الإلكتروني أو كلمة المرور غير صحيحة.';
  if (m.includes('email not confirmed')) return 'لازم تأكد بريدك الإلكتروني الأول.';
  if (m.includes('too many requests') || m.includes('rate limit')) return 'محاولات كتير. استنى شوية وجرب تاني.';
  if (m.includes('failed to fetch') || m.includes('network')) return 'مفيش اتصال بالسيرفر دلوقتي. جرب تاني بعد شوية.';
  return 'حصلت مشكلة. جرب تاني.';
}

export async function getSession() {
  const { data, error } = await getSupabase().auth.getSession();
  if (error) throw new Error(friendlyError(error));
  return data.session || null;
}

export async function signIn(email, password) {
  const { data, error } = await getSupabase().auth.signInWithPassword({ email, password });
  if (error) throw new Error(friendlyError(error));
  return data.session;
}

export async function signOut() {
  await getSupabase().auth.signOut();
}

// Calls a server function. The session token is read from the client, never typed or stored by the page.
export async function invokeFunction(name, payload = {}) {
  const session = await getSession();
  if (!session) throw new Error('signed-out');
  const res = await fetch(`${APP_CONFIG.supabaseUrl}/functions/v1/${name}`, {
    method: 'POST',
    headers: {
      apikey: APP_CONFIG.supabaseAnonKey,
      Authorization: `Bearer ${session.access_token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  let body = null;
  try { body = await res.json(); } catch { body = null; }
  if (!res.ok || !body || body.success === false) {
    throw new Error(friendlyError({}));
  }
  return body.data;
}
