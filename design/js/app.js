// Page bootstrap for the design page: connects the screens to the real session and data.
import { getSupabase, getSession, signIn, signOut, invokeFunction } from './supa.js';
import { loadAll } from './data.js';
import * as write from './write.js';

// Real writes (write.js) and a reload of the member's rows after each write.
window.SAIF_write = write;
window.SAIF_loadFresh = async () => loadAll(await getSession());

// Exposed to the page script (index.html). Nothing here holds a password or key.
// Sign-in returns the signed-in member's own rows, ready for the screens.
window.SAIF_signIn = async (email, password) => {
  const session = await signIn(email, password);
  try {
    return await loadAll(session);
  } catch {
    throw new Error('حصلت مشكلة في تحميل بياناتك. جرب تاني.');
  }
};

window.SAIF_signOut = async () => {
  await signOut();
};

// Connection check for an AI provider. The provider key stays on the server; only the result comes back.
window.SAIF_checkProvider = async (providerId) => invokeFunction('provider-health-check', { provider_id: providerId });

async function boot() {
  try {
    const session = await getSession();
    if (session && window.SAIF_enter) {
      window.SAIF_enter(await loadAll(session));
    }
  } catch {
    // Not signed in, or the data could not load: the login screen stays in place.
    if (window.SAIF_bootError) window.SAIF_bootError();
  }
  getSupabase().auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT' && window.SAIF_leave) window.SAIF_leave();
  });
}

boot();
