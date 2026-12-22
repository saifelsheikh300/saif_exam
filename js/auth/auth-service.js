/**
 * Saif Exam — Authentication & Session Service
 */
import { getSupabase, normalizeError } from '../api/supabase-client.js';

let _cachedUser = null;
let _workspaceReady = false;

export async function getCurrentSession() {
  const sb = getSupabase();
  const { data, error } = await sb.auth.getSession();
  if (error) throw new Error(normalizeError(error));
  return data.session;
}

export async function getCurrentUser() {
  if (_cachedUser) return _cachedUser;
  const session = await getCurrentSession();
  _cachedUser = session?.user || null;
  return _cachedUser;
}

export async function requireAuth() {
  const session = await getCurrentSession();
  if (!session?.user) {
    const next = encodeURIComponent(window.location.pathname + window.location.search);
    window.location.replace(`login.html?next=${next}`);
    return null;
  }
  _cachedUser = session.user;

  if (!_workspaceReady) {
    _workspaceReady = true;
    // Idempotent initialization guard in case user was created before trigger
    try {
      await getSupabase().rpc('initialize_user_workspace', {
        p_user_id: session.user.id,
        p_email: session.user.email || null,
        p_name: session.user.user_metadata?.full_name || null,
      });
    } catch {
      // Non-fatal if already initialized
    }
  }
  return session.user;
}

export async function signInWithEmail(email, password) {
  const sb = getSupabase();
  const { data, error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw new Error(normalizeError(error));
  _cachedUser = data.user;
  return data;
}

export async function signUpWithEmail(email, password, fullName) {
  const sb = getSupabase();
  const { data, error } = await sb.auth.signUp({
    email: email.trim(),
    password,
    options: {
      data: { full_name: fullName?.trim() || 'طالب سيف' },
      // After the user clicks the confirmation email, return to the app login page.
      emailRedirectTo: new URL('login.html', window.location.href).toString(),
    },
  });
  if (error) throw new Error(normalizeError(error));
  _cachedUser = data.user || null;
  return data;
}

export async function signOut() {
  const sb = getSupabase();
  await sb.auth.signOut();
  _cachedUser = null;
  _workspaceReady = false;
  window.location.replace('login.html');
}

export async function getUserProfile() {
  const user = await getCurrentUser();
  if (!user) return null;
  const { data } = await getSupabase().from('profiles').select('*').eq('id', user.id).maybeSingle();
  return data || { id: user.id, email: user.email, display_name: user.user_metadata?.full_name || user.email };
}

export async function getUserPreferences() {
  const user = await getCurrentUser();
  if (!user) return null;
  const { data } = await getSupabase().from('user_preferences').select('*').eq('owner_id', user.id).maybeSingle();
  return data;
}
