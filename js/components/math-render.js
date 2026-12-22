/**
 * Saif Exam — Safe Mathematical / Chemical Rendering Helper
 * Loads KaTeX dynamically from CDN if present; falls back gracefully to escaped plain text.
 */
import { escapeHtml } from '../utils/dom.js';

let _katexPromise = null;

export function ensureKatex() {
  if (window.renderMathInElement) return Promise.resolve(true);
  if (_katexPromise) return _katexPromise;

  _katexPromise = new Promise((resolve) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css';
    document.head.appendChild(link);

    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js';
    script.onload = () => {
      const auto = document.createElement('script');
      auto.src = 'https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/contrib/auto-render.min.js';
      auto.onload = () => resolve(true);
      auto.onerror = () => resolve(false);
      document.head.appendChild(auto);
    };
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });

  return _katexPromise;
}

export async function renderMathIn(el) {
  if (!el) return;
  const text = el.textContent || '';
  if (!text.includes('$') && !text.includes('\\(') && !text.includes('\\[')) return;
  const ok = await ensureKatex();
  if (ok && window.renderMathInElement) {
    try {
      window.renderMathInElement(el, {
        delimiters: [
          { left: '$$', right: '$$', display: true },
          { left: '\\[', right: '\\]', display: true },
          { left: '$', right: '$', display: false },
          { left: '\\(', right: '\\)', display: false },
        ],
        throwOnError: false,
      });
    } catch {
      // Safe fallback to plain text
    }
  }
}

export function safeRichText(text) {
  return escapeHtml(text || '').replace(/\n/g, '<br>');
}
