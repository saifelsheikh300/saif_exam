/*
 * Saif Exam — page-to-page motion. Classic script, loaded in <head> of each page.
 *
 * Browsers with cross-document View Transitions already fade between pages
 * (see css/animations.css), so this does nothing there. Other browsers get:
 *   - a short fade-in of the page when it loads (pg-fallback on <html>),
 *   - a short fade-out (about 160 ms) when the member clicks an internal link.
 * The link is never cancelled: after 160 ms the page goes to the same address.
 * Modifier clicks, middle clicks, new-tab links, downloads, external links and
 * same-page hash links are left to the browser. A page restored from the
 * back/forward cache is never left faded out.
 */
(function () {
  'use strict';

  var root = document.documentElement;
  var LEAVE_MS = 160;
  var SAFETY_MS = 1500;
  var leaveTimer = 0;
  var safetyTimer = 0;

  try {
    // Native cross-document transitions expose pageswap/pagereveal events.
    if ('onpageswap' in window || 'onpagereveal' in window) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  } catch (err) {
    return;
  }

  root.classList.add('pg-fallback');

  function clearLeaving() {
    clearTimeout(leaveTimer);
    clearTimeout(safetyTimer);
    root.classList.remove('pg-leaving');
  }

  function internalUrl(anchor) {
    if (!anchor.hasAttribute('href') || anchor.hasAttribute('download') || anchor.hasAttribute('data-no-motion')) return null;
    var target = (anchor.getAttribute('target') || '').toLowerCase();
    if (target && target !== '_self') return null;
    var url;
    try {
      url = new URL(anchor.href, window.location.href);
    } catch (err) {
      return null;
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (url.origin !== window.location.origin) return null;
    // Same page, only a hash change: let the browser scroll.
    if (url.pathname === window.location.pathname && url.search === window.location.search) return null;
    return url;
  }

  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button !== 0) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var node = e.target;
    var anchor = node && node.closest ? node.closest('a[href]') : null;
    if (!anchor) return;
    var url = internalUrl(anchor);
    if (!url) return;

    e.preventDefault();
    root.classList.add('pg-leaving');
    clearTimeout(leaveTimer);
    clearTimeout(safetyTimer);
    var href = url.href;
    leaveTimer = setTimeout(function () {
      window.location.assign(href);
    }, LEAVE_MS);
    // If the navigation never happens, show the page again.
    safetyTimer = setTimeout(clearLeaving, SAFETY_MS);
  });

  window.addEventListener('pageshow', function (e) {
    if (e.persisted) clearLeaving();
  });
})();
