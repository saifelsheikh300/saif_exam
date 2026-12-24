/**
 * Saif Exam — Pure SVG Animated Charts (Zero external library)
 */
import { escapeHtml } from '../utils/dom.js';

export function renderBarChart(container, data, { maxVal = 100, suffix = '%', emptyText = 'لا توجد بيانات كافية للرسم البياني.' } = {}) {
  if (!container) return;
  if (!data || !data.length) {
    container.innerHTML = `<div class="empty-state" style="padding:1.5rem"><p>${escapeHtml(emptyText)}</p></div>`;
    return;
  }

  const w = 520;
  const h = 210;
  const padL = 38;
  const padR = 16;
  const padT = 18;
  const padB = 46;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const peak = Math.max(maxVal, ...data.map((d) => Number(d.value) || 0), 1);
  const gap = 14;
  const barW = Math.max(18, Math.min(54, (plotW - gap * (data.length - 1)) / data.length));
  const totalBarsW = barW * data.length + gap * (data.length - 1);
  const startX = padL + (plotW - totalBarsW) / 2;

  const gridLines = [0, 0.25, 0.5, 0.75, 1].map((t) => {
    const y = padT + plotH * (1 - t);
    const val = Math.round(peak * t);
    return `
      <line x1="${padL}" y1="${y}" x2="${w - padR}" y2="${y}" stroke="rgba(148,163,184,0.12)" stroke-dasharray="3 3" />
      <text x="${padL - 8}" y="${y + 4}" fill="#64748B" font-size="10" text-anchor="end">${val}</text>
    `;
  }).join('');

  const bars = data.map((d, idx) => {
    const v = Math.max(0, Number(d.value) || 0);
    const bh = Math.max(2, (v / peak) * plotH);
    const x = startX + idx * (barW + gap);
    const y = padT + plotH - bh;
    const color = d.color || '#438CE8';
    const label = String(d.label || '').slice(0, 14);
    return `
      <g>
        <rect x="${x}" y="${y}" width="${barW}" height="${bh}" rx="6" fill="${escapeHtml(color)}" fill-opacity="0.88">
          <title>${escapeHtml(d.label)}: ${v}${escapeHtml(suffix)}</title>
        </rect>
        <text x="${x + barW / 2}" y="${y - 5}" fill="#E2E8F0" font-size="10.5" font-weight="600" text-anchor="middle">${v}${escapeHtml(suffix)}</text>
        <text x="${x + barW / 2}" y="${h - 20}" fill="#94A3B8" font-size="10.5" text-anchor="middle">${escapeHtml(label)}</text>
      </g>
    `;
  }).join('');

  container.innerHTML = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="bar chart">${gridLines}${bars}</svg>`;
}

export function renderLineChart(container, data, { suffix = '%', color = '#438CE8', emptyText = 'لا توجد محاولات مسجلة لعرض المنحنى.' } = {}) {
  if (!container) return;
  if (!data || !data.length) {
    container.innerHTML = `<div class="empty-state" style="padding:1.5rem"><p>${escapeHtml(emptyText)}</p></div>`;
    return;
  }

  const w = 520;
  const h = 210;
  const padL = 38;
  const padR = 20;
  const padT = 20;
  const padB = 42;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const maxVal = Math.max(100, ...data.map((d) => Number(d.value) || 0));

  const pts = data.map((d, i) => {
    const x = data.length === 1 ? padL + plotW / 2 : padL + (i / (data.length - 1)) * plotW;
    const y = padT + plotH * (1 - Math.max(0, Number(d.value) || 0) / maxVal);
    return { x, y, v: Number(d.value) || 0, label: String(d.label || '').slice(0, 10) };
  });

  const pathD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const areaD = `${pathD} L ${pts[pts.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${pts[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;

  const gridLines = [0, 50, 100].map((val) => {
    const y = padT + plotH * (1 - val / maxVal);
    return `
      <line x1="${padL}" y1="${y}" x2="${w - padR}" y2="${y}" stroke="rgba(148,163,184,0.12)" stroke-dasharray="3 3" />
      <text x="${padL - 8}" y="${y + 4}" fill="#64748B" font-size="10" text-anchor="end">${val}%</text>
    `;
  }).join('');

  const dots = pts.map((p) => `
    <g>
      <circle cx="${p.x}" cy="${p.y}" r="4.5" fill="${color}" stroke="#080D18" stroke-width="2">
        <title>${escapeHtml(p.label)}: ${p.v}${escapeHtml(suffix)}</title>
      </circle>
      <text x="${p.x}" y="${h - 18}" fill="#94A3B8" font-size="10" text-anchor="middle">${escapeHtml(p.label)}</text>
    </g>
  `).join('');

  container.innerHTML = `
    <svg viewBox="0 0 ${w} ${h}" role="img" aria-label="trend chart">
      <defs>
        <linearGradient id="saifLineArea" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${color}" stop-opacity="0.32" />
          <stop offset="100%" stop-color="${color}" stop-opacity="0.0" />
        </linearGradient>
      </defs>
      ${gridLines}
      ${pts.length > 1 ? `<path d="${areaD}" fill="url(#saifLineArea)" /><path d="${pathD}" fill="none" stroke="${color}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />` : ''}
      ${dots}
    </svg>
  `;
}

export function renderProgressRing(pct, size = 110, color = '#438CE8', label = '') {
  const safePct = Math.max(0, Math.min(100, Number(pct) || 0));
  const r = (size - 14) / 2;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - safePct / 100);
  return `
    <div style="position:relative;width:${size}px;height:${size}px;display:inline-flex;align-items:center;justify-content:center">
      <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" style="transform:rotate(-90deg)">
        <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="rgba(148,163,184,0.16)" stroke-width="10" />
        <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${escapeHtml(color)}" stroke-width="10"
          stroke-linecap="round" stroke-dasharray="${circ}" stroke-dashoffset="${offset}" style="transition:stroke-dashoffset 600ms ease" />
      </svg>
      <div style="position:absolute;text-align:center">
        <div class="font-bold num-tabular" style="font-size:1.15rem">${safePct.toFixed(0)}%</div>
        ${label ? `<div class="text-xs text-muted">${escapeHtml(label)}</div>` : ''}
      </div>
    </div>
  `;
}
