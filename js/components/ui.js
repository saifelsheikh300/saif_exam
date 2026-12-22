/**
 * Saif Exam — Reusable UI Feedback Components (Toast, Modal, Confirm, Skeleton, Empty)
 */
import { escapeHtml } from '../utils/dom.js';

let _toastRoot = null;
function ensureToastRoot() {
  if (!_toastRoot) {
    _toastRoot = document.createElement('div');
    _toastRoot.className = 'toast-container';
    _toastRoot.setAttribute('aria-live', 'polite');
    document.body.appendChild(_toastRoot);
  }
  return _toastRoot;
}

export function toast(message, type = 'info', duration = 3800) {
  const root = ensureToastRoot();
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.innerHTML = `<div style="flex:1">${escapeHtml(message)}</div><button type="button" aria-label="close" style="opacity:.65;font-size:1rem;line-height:1">&times;</button>`;
  el.querySelector('button').onclick = () => el.remove();
  root.appendChild(el);
  if (duration > 0) {
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 200ms';
      setTimeout(() => el.remove(), 220);
    }, duration);
  }
}

export function openModal({ title, bodyHtml, footerHtml = '', size = 'md', onOpen = null }) {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `
    <div class="modal-dialog ${size === 'lg' ? 'modal-lg' : ''}" role="dialog" aria-modal="true">
      <div class="modal-header">
        <h3 class="card-title">${escapeHtml(title)}</h3>
        <button type="button" class="icon-btn" data-close-modal aria-label="إغلاق">&times;</button>
      </div>
      <div class="modal-body">${bodyHtml}</div>
      ${footerHtml ? `<div class="modal-footer">${footerHtml}</div>` : ''}
    </div>
  `;

  const close = () => {
    overlay.classList.remove('open');
    document.removeEventListener('keydown', onEsc);
    setTimeout(() => overlay.remove(), 180);
  };
  const onEsc = (e) => { if (e.key === 'Escape') close(); };

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay || e.target.closest('[data-close-modal]')) close();
  });
  document.addEventListener('keydown', onEsc);
  document.body.appendChild(overlay);
  requestAnimationFrame(() => overlay.classList.add('open'));
  if (typeof onOpen === 'function') onOpen(overlay, close);
  return { el: overlay, close };
}

export function confirmDialog({ title = 'تأكيد العملية', message, confirmText = 'تأكيد', cancelText = 'إلغاء', danger = false }) {
  return new Promise((resolve) => {
    const { el, close } = openModal({
      title,
      bodyHtml: `<p class="text-secondary" style="line-height:1.7">${escapeHtml(message)}</p>`,
      footerHtml: `
        <button type="button" class="btn btn-secondary" data-cancel>${escapeHtml(cancelText)}</button>
        <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-confirm>${escapeHtml(confirmText)}</button>
      `,
    });
    el.querySelector('[data-cancel]').onclick = () => { close(); resolve(false); };
    el.querySelector('[data-confirm]').onclick = () => { close(); resolve(true); };
    el.addEventListener('click', (e) => {
      if (e.target === el || e.target.closest('[data-close-modal]')) resolve(false);
    });
  });
}

export function emptyStateHtml({ icon = 'inbox', title, message, actionHtml = '' }) {
  const icons = {
    inbox: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/></svg>',
    alert: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>',
    book: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>',
    sparkles: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3l1.9 5.8a2 2 0 0 0 1.3 1.3L21 12l-5.8 1.9a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.8a2 2 0 0 0-1.3-1.3L3 12l5.8-1.9a2 2 0 0 0 1.3-1.3L12 3z"/></svg>',
  };
  return `
    <div class="empty-state">
      <div class="empty-state-icon">${icons[icon] || icons.inbox}</div>
      <h3>${escapeHtml(title)}</h3>
      <p>${escapeHtml(message)}</p>
      ${actionHtml}
    </div>
  `;
}

export function skeletonCardsHtml(count = 4) {
  return `<div class="kpi-grid">${Array.from({ length: count }).map(() => '<div class="skeleton skeleton-card"></div>').join('')}</div>`;
}
