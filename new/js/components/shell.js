/**
 * Saif Exam — Shared Application Shell (Sidebar, Topbar, Global Search, Notifications)
 */
import { escapeHtml, debounce } from '../utils/dom.js';
import { t, getLang, setLang, applyDocumentDirection, applyTheme } from '../utils/i18n.js';
import { formatDate } from '../utils/format.js';
import { requireAuth, getUserProfile, signOut } from '../auth/auth-service.js';
import { getSupabase } from '../api/supabase-client.js';
import { themeToggleHtml, bindThemeToggles } from './theme-toggle.js';
import { installSoftNav } from './soft-nav.js';

const SVG = {
  dashboard: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></svg>',
  subjects: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>',
  lectures: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2"/></svg>',
  scheduler: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>',
  library: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>',
  exams: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="9" y1="13" x2="15" y2="13"/><line x1="9" y1="17" x2="13" y2="17"/></svg>',
  questions: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
  ai: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M12 3l1.9 5.8a2 2 0 0 0 1.3 1.3L21 12l-5.8 1.9a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.8a2 2 0 0 0-1.3-1.3L3 12l5.8-1.9a2 2 0 0 0 1.3-1.3L12 3z"/></svg>',
  prompts: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>',
  mistakes: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>',
  analytics: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>',
  settings: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.77 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
  bell: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>',
  search: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>',
  menu: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="18" x2="21" y2="18"/></svg>',
  collapse: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="15 18 9 12 15 6"/></svg>',
  logout: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>',
};

const NAV_GROUPS = [
  {
    titleKey: 'navOverview',
    items: [
      { id: 'dashboard', href: 'dashboard.html', labelKey: 'navDashboard', icon: 'dashboard' },
    ],
  },
  {
    titleKey: 'navAcademic',
    items: [
      { id: 'subjects', href: 'subjects.html', labelKey: 'navSubjects', icon: 'subjects' },
      { id: 'lectures', href: 'lectures.html', labelKey: 'navLectures', icon: 'lectures' },
      { id: 'scheduler', href: 'scheduler.html', labelKey: 'navScheduler', icon: 'scheduler' },
      { id: 'library', href: 'library.html', labelKey: 'navLibrary', icon: 'library' },
    ],
  },
  {
    titleKey: 'navAiExams',
    items: [
      { id: 'exam-factory', href: 'exam-factory.html', labelKey: 'navExamFactory', icon: 'exams' },
      { id: 'question-bank', href: 'question-bank.html', labelKey: 'navQuestionBank', icon: 'questions' },
      { id: 'ai-hub', href: 'ai-hub.html', labelKey: 'navAiHub', icon: 'ai' },
      { id: 'prompt-studio', href: 'prompt-studio.html', labelKey: 'navPromptStudio', icon: 'prompts' },
    ],
  },
  {
    titleKey: 'navProgress',
    items: [
      { id: 'review-center', href: 'review-center.html', labelKey: 'navReviewCenter', icon: 'scheduler' },
      { id: 'mistake-bank', href: 'mistake-bank.html', labelKey: 'navMistakeBank', icon: 'mistakes' },
      { id: 'analytics', href: 'analytics.html', labelKey: 'navAnalytics', icon: 'analytics' },
      { id: 'settings', href: 'settings.html', labelKey: 'navSettings', icon: 'settings' },
    ],
  },
];

const ITEMS = NAV_GROUPS.flatMap((g) => g.items);

// Set once the shell is on screen. Later pages (soft navigation) reuse it.
let mounted = null;

function crumbsHtml(breadcrumbs, pageTitle) {
  return [
    `<a href="dashboard.html">Saif Exam</a>`,
    ...breadcrumbs.map((b) => `<span>/</span>${b.href ? `<a href="${b.href}">${escapeHtml(b.label)}</a>` : `<span class="crumb-current">${escapeHtml(b.label)}</span>`}`),
    ...(!breadcrumbs.length && pageTitle ? [`<span>/</span><span class="crumb-current">${escapeHtml(pageTitle)}</span>`] : []),
  ].join('');
}

// Soft navigation: only the active item, breadcrumbs and open panels change.
function updateChrome(activePage, breadcrumbs, pageTitle) {
  const activeHref = ITEMS.find((i) => i.id === activePage)?.href;
  document.querySelectorAll('#app-sidebar a.nav-item').forEach((a) => {
    a.classList.toggle('active', !!activeHref && a.getAttribute('href') === activeHref);
  });
  const crumbs = document.querySelector('.breadcrumbs');
  if (crumbs) crumbs.innerHTML = crumbsHtml(breadcrumbs, pageTitle);
  document.getElementById('notif-panel')?.classList.remove('open');
  document.getElementById('global-search-results')?.classList.remove('open');
}

export async function mountShell({ activePage, pageTitle, breadcrumbs = [] }) {
  applyDocumentDirection();
  applyTheme();

  const user = await requireAuth();
  if (!user) return null;

  if (mounted && document.querySelector('.app-shell')) {
    updateChrome(activePage, breadcrumbs, pageTitle);
    loadNotifications(user.id);
    installSoftNav();
    return { user, profile: mounted.profile, root: document.getElementById('page-root'), refreshNotifications: () => loadNotifications(user.id) };
  }

  // Draw the shell straight away from the session; the profile name fills in when it arrives.
  const profilePromise = getUserProfile().catch(() => null);
  const nameFromSession = user.user_metadata?.full_name || user.email?.split('@')[0] || 'سيف';
  let displayName = nameFromSession;
  let initials = String(displayName).trim().slice(0, 2).toUpperCase();

  document.body.classList.add('app-body');
  const existingContent = document.getElementById('page-root');
  const contentHtml = existingContent ? existingContent.innerHTML : '';

  const collapsed = localStorage.getItem('saif_sidebar_collapsed') === '1';

  const navHtml = NAV_GROUPS.map((g) => `
    <div class="nav-section-title">${escapeHtml(t(g.titleKey))}</div>
    ${g.items.map((item) => `
      <a class="nav-item ${item.id === activePage ? 'active' : ''}" href="${item.href}" title="${escapeHtml(t(item.labelKey))}">
        ${SVG[item.icon]}
        <span class="nav-label">${escapeHtml(t(item.labelKey))}</span>
      </a>
    `).join('')}
  `).join('');

  const crumbHtml = crumbsHtml(breadcrumbs, pageTitle);

  document.body.innerHTML = `
    <div class="sidebar-backdrop" id="sidebar-backdrop"></div>
    <div class="app-shell">
      <aside class="sidebar ${collapsed ? 'collapsed' : ''}" id="app-sidebar">
        <div class="sidebar-brand">
          <div class="brand-mark">S</div>
          <div class="brand-text">
            <span class="brand-name">Saif Exam</span>
            <span class="brand-tag">${escapeHtml(t('brandTag'))}</span>
          </div>
        </div>
        <nav class="sidebar-nav" aria-label="Main navigation">
          ${navHtml}
        </nav>
        <div class="sidebar-footer">
          <div class="sidebar-avatar">${escapeHtml(initials)}</div>
          <div class="sidebar-user-meta">
            <div class="sidebar-user-name">${escapeHtml(displayName)}</div>
            <div class="sidebar-user-role">${escapeHtml(user.email || '')}</div>
          </div>
          <button type="button" class="icon-btn" id="btn-logout" title="${escapeHtml(t('logout'))}" aria-label="${escapeHtml(t('logout'))}">
            ${SVG.logout}
          </button>
        </div>
      </aside>
      <div class="main-wrapper">
        <header class="topbar">
          <div class="topbar-start">
            <button type="button" class="icon-btn mobile-menu-btn" id="btn-mobile-menu" aria-label="menu">${SVG.menu}</button>
            <button type="button" class="icon-btn" id="btn-collapse-sidebar" title="طي القائمة" aria-label="toggle sidebar">${SVG.collapse}</button>
            <div class="breadcrumbs">${crumbHtml}</div>
          </div>
          <div class="topbar-end">
            <div class="global-search">
              <span class="global-search-icon">${SVG.search}</span>
              <input type="search" id="global-search-input" placeholder="${escapeHtml(t('searchPlaceholder'))}" autocomplete="off" />
              <div class="search-results-dropdown" id="global-search-results"></div>
            </div>
            ${themeToggleHtml()}
            <button type="button" class="btn btn-secondary btn-sm" id="btn-lang-toggle">${escapeHtml(t('langSwitch'))}</button>
            <div class="dropdown-anchor">
              <button type="button" class="icon-btn" id="btn-notifications" aria-label="notifications">
                ${SVG.bell}
                <span class="dot-badge" id="notif-badge" style="display:none">0</span>
              </button>
              <div class="dropdown-panel" id="notif-panel">
                <div style="display:flex;align-items:center;justify-content:space-between;padding:0.85rem 1rem;border-bottom:1px solid var(--border-subtle)">
                  <strong class="text-sm">الإشعارات</strong>
                  <button type="button" class="text-xs text-primary-accent" id="btn-mark-all-read">${escapeHtml(t('markAllRead'))}</button>
                </div>
                <div id="notif-list" style="padding:0.5rem"></div>
              </div>
            </div>
          </div>
        </header>
        <main class="page-content" id="page-root">${contentHtml}</main>
      </div>
    </div>
  `;

  // Event bindings
  bindThemeToggles();
  const sidebar = document.getElementById('app-sidebar');
  const backdrop = document.getElementById('sidebar-backdrop');

  document.getElementById('btn-collapse-sidebar')?.addEventListener('click', () => {
    const isCollapsed = sidebar.classList.toggle('collapsed');
    localStorage.setItem('saif_sidebar_collapsed', isCollapsed ? '1' : '0');
  });

  const menuBtn = document.getElementById('btn-mobile-menu');
  const setDrawer = (open) => {
    sidebar.classList.toggle('mobile-open', open);
    backdrop.classList.toggle('open', open);
    menuBtn?.setAttribute('aria-expanded', String(open));
    if (!open && menuBtn && menuBtn.offsetParent !== null && sidebar.contains(document.activeElement)) menuBtn.focus();
  };
  menuBtn?.setAttribute('aria-expanded', 'false');
  menuBtn?.setAttribute('aria-controls', 'app-sidebar');
  menuBtn?.addEventListener('click', () => setDrawer(!sidebar.classList.contains('mobile-open')));
  backdrop?.addEventListener('click', () => setDrawer(false));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && sidebar.classList.contains('mobile-open')) setDrawer(false);
  });
  sidebar.addEventListener('click', (e) => {
    if (e.target.closest('a[href]') && window.matchMedia('(max-width: 980px)').matches) setDrawer(false);
  });
  window.matchMedia('(min-width: 981px)').addEventListener('change', (e) => { if (e.matches) setDrawer(false); });

  document.getElementById('btn-logout')?.addEventListener('click', () => signOut());

  document.getElementById('btn-lang-toggle')?.addEventListener('click', async () => {
    const next = getLang() === 'ar' ? 'en' : 'ar';
    setLang(next);
    try {
      await getSupabase().from('user_preferences').update({ language: next, direction: next === 'ar' ? 'rtl' : 'ltr' }).eq('owner_id', user.id);
    } catch { /* non-fatal */ }
    window.location.reload();
  });

  // Notifications dropdown
  const notifBtn = document.getElementById('btn-notifications');
  const notifPanel = document.getElementById('notif-panel');
  notifBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    notifPanel.classList.toggle('open');
    if (notifPanel.classList.contains('open')) loadNotifications(user.id);
  });
  document.addEventListener('click', (e) => {
    if (!notifPanel?.contains(e.target) && e.target !== notifBtn) notifPanel?.classList.remove('open');
    if (!e.target.closest('.global-search')) document.getElementById('global-search-results')?.classList.remove('open');
  });

  document.getElementById('btn-mark-all-read')?.addEventListener('click', async () => {
    await getSupabase().from('notifications').update({ is_read: true }).eq('owner_id', user.id).eq('is_read', false);
    loadNotifications(user.id);
  });

  // Global search
  const searchInput = document.getElementById('global-search-input');
  const searchDrop = document.getElementById('global-search-results');
  searchInput?.addEventListener('input', debounce(async () => {
    const q = searchInput.value.trim();
    if (q.length < 2) {
      searchDrop.classList.remove('open');
      return;
    }
    const sb = getSupabase();
    const [{ data: subjects }, { data: lectures }, { data: exams }] = await Promise.all([
      sb.from('subjects').select('id,name_ar,name_en').ilike('name_ar', `%${q}%`).limit(4),
      sb.from('lectures').select('id,title').ilike('title', `%${q}%`).limit(5),
      sb.from('exams').select('id,title').ilike('title', `%${q}%`).limit(4),
    ]);
    const rows = [
      ...(subjects || []).map((s) => `<a class="mini-list-item" href="subjects.html?id=${s.id}"><span>${escapeHtml(s.name_ar)}</span><span class="badge badge-blue">مادة</span></a>`),
      ...(lectures || []).map((l) => `<a class="mini-list-item" href="lectures.html?id=${l.id}"><span>${escapeHtml(l.title)}</span><span class="badge badge-purple">محاضرة</span></a>`),
      ...(exams || []).map((e) => `<a class="mini-list-item" href="exam-factory.html?exam=${e.id}"><span>${escapeHtml(e.title)}</span><span class="badge badge-success">امتحان</span></a>`),
    ];
    searchDrop.innerHTML = rows.length ? `<div class="mini-list">${rows.join('')}</div>` : `<div class="text-xs text-muted" style="padding:0.75rem;text-align:center">لا توجد نتائج مطابقة</div>`;
    searchDrop.classList.add('open');
  }, 260));

  loadNotifications(user.id);

  const profile = await profilePromise;
  mounted = { profile };
  if (profile) {
    const name = profile.display_name || profile.full_name || nameFromSession;
    if (name !== displayName) {
      displayName = name;
      initials = String(displayName).trim().slice(0, 2).toUpperCase();
      const nameEl = document.querySelector('.sidebar-user-name');
      if (nameEl) nameEl.textContent = displayName;
      const avatarEl = document.querySelector('.sidebar-avatar');
      if (avatarEl) avatarEl.textContent = initials;
    }
  }
  installSoftNav();

  return {
    user,
    profile,
    root: document.getElementById('page-root'),
    refreshNotifications: () => loadNotifications(user.id),
  };
}

async function loadNotifications(userId) {
  const sb = getSupabase();
  const { data } = await sb
    .from('notifications')
    .select('*')
    .eq('owner_id', userId)
    .order('created_at', { ascending: false })
    .limit(12);

  const list = document.getElementById('notif-list');
  const badge = document.getElementById('notif-badge');
  const unread = (data || []).filter((n) => !n.is_read).length;

  if (badge) {
    badge.style.display = unread > 0 ? 'flex' : 'none';
    badge.textContent = unread > 9 ? '9+' : String(unread);
  }
  if (!list) return;

  if (!data || !data.length) {
    list.innerHTML = `<div class="text-xs text-muted" style="padding:1.25rem;text-align:center">${escapeHtml(t('noNotifications'))}</div>`;
    return;
  }

  list.innerHTML = data.map((n) => `
    <a href="${escapeHtml(n.action_url || '#')}" class="mini-list-item" style="flex-direction:column;align-items:flex-start;margin-bottom:0.35rem;${n.is_read ? 'opacity:.68' : 'border-color:rgba(67,140,232,0.35)'}" data-notif-id="${n.id}">
      <div class="flex items-center justify-between w-full">
        <strong class="text-xs">${escapeHtml(n.title)}</strong>
        <span class="text-xs text-muted">${escapeHtml(formatDate(n.created_at))}</span>
      </div>
      <div class="text-xs text-secondary">${escapeHtml(n.message)}</div>
    </a>
  `).join('');

  list.querySelectorAll('[data-notif-id]').forEach((el) => {
    el.addEventListener('click', async () => {
      await sb.from('notifications').update({ is_read: true }).eq('id', el.dataset.notifId);
    });
  });
}
