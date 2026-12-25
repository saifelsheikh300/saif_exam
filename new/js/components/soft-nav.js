/**
 * Saif Exam — soft page navigation inside the app shell.
 *
 * A click on a link to another shell page keeps the sidebar and top bar on
 * screen. The new page's HTML is fetched (or was prefetched on hover), its
 * content area is swapped, its page module runs again, and the address is
 * updated with the history API. Unusual clicks (new tab, modifier keys,
 * downloads, outside links, hash-only links, login, the exam player) and any
 * failure fall back to a normal page load, so nothing gets stuck.
 */

const FULL_LOAD_PAGES = new Set(['login.html', 'index.html', 'help.html', 'exam-player.html']);
const LEAVE_MS = 120;
const STYLE_WAIT_MS = 3000;
const MODULE_WAIT_MS = 1500;
const MODULE_MAX_MS = 8000;

const pageCache = new Map(); // pathname -> Promise<{ title, styles, module } | null>
let installed = false;
let currentKey = '';
let latest = 0;
let moduleRuns = 0;
let queue = Promise.resolve();
let moduleBusy = Promise.resolve(true);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const reduceMotion = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

export function installSoftNav() {
  if (installed) return;
  installed = true;
  currentKey = location.pathname + location.search;
  window.addEventListener('click', onClick, true);
  window.addEventListener('pointerover', onPrefetch, { capture: true, passive: true });
  window.addEventListener('touchstart', onPrefetch, { capture: true, passive: true });
  window.addEventListener('focusin', onPrefetch, true);
  window.addEventListener('popstate', onPop);
}

// Returns the same-origin shell page URL for a link, or null when the browser should handle it.
function softUrl(anchor) {
  if (!anchor || !anchor.hasAttribute('href')) return null;
  if (anchor.hasAttribute('download') || anchor.hasAttribute('data-no-motion') || anchor.hasAttribute('data-no-soft')) return null;
  const target = (anchor.getAttribute('target') || '').toLowerCase();
  if (target && target !== '_self') return null;
  let url;
  try {
    url = new URL(anchor.href, location.href);
  } catch (err) {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (url.origin !== location.origin) return null;
  const file = url.pathname.split('/').pop() || '';
  if (!file.endsWith('.html') || FULL_LOAD_PAGES.has(file)) return null;
  // Same page, only a hash change: let the browser scroll.
  if (url.hash && url.pathname === location.pathname && url.search === location.search) return null;
  return url;
}

function linkFrom(e) {
  return e.target && e.target.closest ? e.target.closest('a[href]') : null;
}

function onClick(e) {
  if (e.defaultPrevented || e.button !== 0) return;
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const url = softUrl(linkFrom(e));
  if (!url) return;
  e.preventDefault();
  navigate(url, { push: true });
}

function onPrefetch(e) {
  const url = softUrl(linkFrom(e));
  if (url) loadPage(url).catch(() => {});
}

function onPop() {
  const key = location.pathname + location.search;
  if (key === currentKey) return;
  navigate(new URL(location.href), { pop: true });
}

function loadPage(url) {
  const key = url.pathname;
  let page = pageCache.get(key);
  if (!page) {
    page = fetchPage(url).catch((err) => {
      pageCache.delete(key);
      throw err;
    });
    pageCache.set(key, page);
  }
  return page;
}

async function fetchPage(url) {
  const res = await fetch(url.href, { credentials: 'same-origin' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const html = await res.text();
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const content = doc.getElementById('page-root');
  const script = doc.querySelector('script[type="module"][src*="js/modules/"]');
  if (!content || !script) return null;
  return {
    title: doc.title,
    styles: Array.from(doc.querySelectorAll('link[rel="stylesheet"][href]')).map((l) => new URL(l.getAttribute('href'), url.href).href),
    module: new URL(script.getAttribute('src'), url.href).href,
  };
}

// Navigations run one after another, so two page modules never write into the content area at once.
// A navigation that a newer click or back/forward has overtaken is skipped.
function navigate(url, opts) {
  const mine = ++latest;
  const job = queue.then(() => runNavigation(url, opts, mine));
  queue = job.catch(() => {});
  return job;
}

async function runNavigation(url, opts, mine) {
  if (mine !== latest) return;
  // Let the previous page module finish first, but never wait forever.
  await Promise.race([moduleBusy, sleep(MODULE_MAX_MS)]);
  if (mine !== latest) return;
  const key = url.pathname + url.search;
  const changed = key !== currentKey;
  let page = null;
  try {
    page = await loadPage(url);
  } catch (err) {
    page = null;
  }
  if (!page) return giveUp(url, opts, false);
  if (mine !== latest) return;

  if (opts.push && changed) history.pushState(null, '', url.href);
  try {
    await render(page, url, opts);
  } catch (err) {
    console.error('soft navigation failed, loading the page normally', err);
    return giveUp(url, opts, !!opts.push && changed);
  }
}

function giveUp(url, opts, pushed) {
  if (opts.pop) return location.reload();
  if (pushed) return location.replace(url.href);
  return location.assign(url.href);
}

async function render(page, url, opts) {
  await ensureStyles(page.styles);
  const root = document.getElementById('page-root');
  if (!root) throw new Error('page content area missing');

  const swap = async () => {
    document.title = page.title || document.title;
    // The old content goes at once, so the member never sees the wrong page's data.
    root.innerHTML = '<div class="skeleton" style="height:180px"></div>';
    await importPage(page.module);
    currentKey = url.pathname + url.search;
    if (opts.push) window.scrollTo(0, 0);
  };

  if (reduceMotion()) {
    await swap();
    return;
  }
  if (document.startViewTransition) {
    const transition = document.startViewTransition(() => swap());
    // A transition can be skipped or replaced by a newer click; its ready/finished promises then reject. The swap still runs, so only the error is silenced.
    transition.ready.catch(() => {});
    transition.finished.catch(() => {});
    await transition.updateCallbackDone;
    return;
  }
  root.classList.add('soft-out');
  await sleep(LEAVE_MS);
  try {
    await swap();
  } finally {
    root.classList.remove('soft-out');
  }
  root.classList.add('soft-in');
  setTimeout(() => root.classList.remove('soft-in'), 260);
}

// Runs the page's own module again. Shared code (shell, services, UI) stays loaded once.
async function importPage(moduleUrl) {
  moduleRuns += 1;
  const href = `${moduleUrl}${moduleUrl.indexOf('?') === -1 ? '?' : '&'}run=${moduleRuns}`;
  const pending = import(href).then(() => true, (err) => {
    console.error('page module failed', err);
    return false;
  });
  moduleBusy = pending;
  // A slow page keeps its skeleton on screen instead of holding the old page.
  await Promise.race([pending, sleep(MODULE_WAIT_MS)]);
}

function ensureStyles(hrefs) {
  const loaded = Array.from(document.querySelectorAll('link[rel="stylesheet"]')).map((l) => l.href);
  const waits = [];
  hrefs.forEach((href) => {
    if (loaded.indexOf(href) !== -1) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    waits.push(new Promise((resolve) => { link.onload = resolve; link.onerror = resolve; }));
    document.head.appendChild(link);
  });
  return Promise.race([Promise.all(waits), sleep(STYLE_WAIT_MS)]);
}
