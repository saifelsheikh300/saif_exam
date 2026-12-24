import { applyTheme, getLang, getThemePref, resolveTheme } from '../utils/i18n.js';

const SUN = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>`;
const MOON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>`;

const LABELS = {
  ar: { toDark: 'تفعيل الوضع الداكن', toLight: 'تفعيل الوضع الفاتح' },
  en: { toDark: 'Switch to dark mode', toLight: 'Switch to light mode' },
};

function labelFor(current) {
  const l = LABELS[getLang()] || LABELS.ar;
  return current === 'dark' ? l.toLight : l.toDark;
}

/* Button markup. Shows the moon in light mode and the sun in dark mode. */
export function themeToggleHtml(extraClass = '') {
  const current = resolveTheme();
  const label = labelFor(current);
  return `<button type="button" class="icon-btn theme-toggle ${extraClass}" data-theme-toggle aria-label="${label}" title="${label}">
    <span class="theme-toggle-icon theme-toggle-moon" aria-hidden="true">${MOON}</span>
    <span class="theme-toggle-icon theme-toggle-sun" aria-hidden="true">${SUN}</span>
  </button>`;
}

function refreshLabels() {
  const current = resolveTheme();
  document.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
    const label = labelFor(current);
    btn.setAttribute('aria-label', label);
    btn.setAttribute('title', label);
  });
}

function switchWithTransition(next) {
  const root = document.documentElement;
  root.classList.add('theme-switching');
  applyTheme(next);
  refreshLabels();
  window.setTimeout(() => root.classList.remove('theme-switching'), 400);
}

/* Wires every [data-theme-toggle] button on the page. Safe to call more than once. */
export function bindThemeToggles(root = document) {
  root.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
    if (btn.dataset.themeBound === '1') return;
    btn.dataset.themeBound = '1';
    btn.addEventListener('click', () => {
      const next = resolveTheme() === 'dark' ? 'light' : 'dark';
      switchWithTransition(next);
    });
  });
  refreshLabels();
}

/* While no explicit choice is stored, follow the system setting live. */
if (window.matchMedia) {
  const query = window.matchMedia('(prefers-color-scheme: dark)');
  const onChange = () => {
    if (getThemePref() !== 'system') return;
    switchWithTransition(undefined);
  };
  if (query.addEventListener) query.addEventListener('change', onChange);
}
