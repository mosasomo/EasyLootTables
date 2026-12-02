'use strict';
/* Shared constants and small helpers. Classic script (no modules) so the app runs from file://. */

const APP_NAME = 'Easy Loot Tables';
const APP_VERSION = '2.1.1';

const KINDS = ['items', 'mobs', 'structures', 'biomes'];
const SOURCE_KINDS = ['structures', 'mobs'];
const KIND_LABEL = { items: 'Item', mobs: 'Mob', structures: 'Structure', biomes: 'Biome' };
const KIND_PLURAL = { items: 'Items', mobs: 'Mobs', structures: 'Structures', biomes: 'Biomes' };
const KIND_PREFIX = { items: 'item', mobs: 'mob', structures: 'struct', biomes: 'biome' };
const SOURCE_TYPE = { structures: 'structure', mobs: 'mob' };

/* Rarity is a friendly name for a range of weights. Weight is what drives probability. */
const RARITY_BANDS = [
  { name: 'Common', min: 50, max: null, def: 60 },
  { name: 'Uncommon', min: 20, max: 49, def: 30 },
  { name: 'Rare', min: 8, max: 19, def: 12 },
  { name: 'Epic', min: 3, max: 7, def: 5 },
  { name: 'Legendary', min: 0.0001, max: 2, def: 1 },
];
const DEFAULT_WEIGHT = 50;

function rarityOf(w) {
  w = Number(w) || 0;
  if (w <= 0) return 'Never';
  for (const b of RARITY_BANDS) if (w >= b.min) return b.name;
  return 'Legendary';
}
function bandByName(n) {
  const k = normName(n);
  return RARITY_BANDS.find(b => b.name.toLowerCase() === k) || null;
}
function bandRangeText(b) {
  if (b.name === 'Legendary') return 'above 0 up to 2';
  return b.max == null ? `${b.min} or more` : `${b.min}–${b.max}`;
}
/* The rarity slider is quadratic so the rare end (weights 1–20) gets most of the travel. */
function weightToSlider(w) { return Math.min(100, Math.round(Math.sqrt(Math.max(0, Number(w) || 0) * 100))); }
function sliderToWeight(p) { return Math.round((p * p) / 100); }

function uid(prefix) {
  return (prefix || 'id') + '_' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3);
}
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function str(v) { return v == null ? '' : String(v); }
function normName(s) { return String(s ?? '').trim().toLowerCase(); }
function clamp(n, a, b) { return Math.min(b, Math.max(a, n)); }
function round(n, d = 2) { const f = 10 ** d; return Math.round(n * f) / f; }
function deepClone(o) { return JSON.parse(JSON.stringify(o)); }
function debounce(fn, ms) {
  let t;
  const d = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  d.flush = (...a) => { clearTimeout(t); fn(...a); };
  d.cancel = () => clearTimeout(t);
  return d;
}

/* cyrb53 — fast non-crypto string hash, used to content-address images. */
function hashString(s) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0') + s.length.toString(36);
}

function fmtPct(n) {
  if (!isFinite(n)) return '—';
  if (n === 0) return '0%';
  if (n < 0.01) return '<0.01%';
  if (n < 10) return n.toFixed(2).replace(/\.?0+$/, '') + '%';
  return n.toFixed(1).replace(/\.0$/, '') + '%';
}
function fmtNum(n) { return Number.isInteger(n) ? String(n) : String(round(n, 3)); }
function fmtTime(ts) { return new Date(ts).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }); }
function relTime(ts) {
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 45) return 'just now';
  if (s < 3600) return Math.round(s / 60) + ' min ago';
  if (s < 86400) return Math.round(s / 3600) + ' h ago';
  return fmtTime(ts);
}
function hueFor(name) { let h = 0; for (const c of String(name)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; }
function initials(name) {
  const w = String(name || '?').trim().split(/\s+/).filter(Boolean);
  return ((w[0] || '?')[0] + (w[1] ? w[1][0] : (w[0] || '')[1] || '')).toUpperCase();
}
function validColor(c) { return typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c.trim()) ? c.trim() : null; }
function colorFor(name) {
  const h = hueFor(name);
  // HSL → hex so it works in <input type=color>
  const s = 0.55, l = 0.5, k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return '#' + [f(0), f(8), f(4)].map(x => Math.round(x * 255).toString(16).padStart(2, '0')).join('');
}
function copyName(list, name) {
  const taken = new Set(list.map(x => normName(x.name)));
  let n = `${name} (copy)`, i = 2;
  while (taken.has(normName(n))) n = `${name} (copy ${i++})`;
  return n;
}
function uniqueName(list, base) {
  const taken = new Set(list.map(x => normName(x.name)));
  if (!taken.has(normName(base))) return base;
  let i = 2;
  while (taken.has(normName(`${base} ${i}`))) i++;
  return `${base} ${i}`;
}
function plural(n, one, many) { return `${n} ${n === 1 ? one : (many || one + 's')}`; }
function safeFileName(s) { return String(s || 'project').replace(/[\\/:*?"<>|]+/g, '_').trim() || 'project'; }

/* Inline SVG icons (stroke style). */
const ICONS = {
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-4"/>',
  redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9a5 5 0 0 0 0 10h4"/>',
  save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8M7 3v5h8"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
  moon: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
  folder: '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>',
  history: '<path d="M3 3v5h5"/><path d="M3.05 13A9 9 0 1 0 6 5.3L3 8"/><path d="M12 7v5l4 2"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.35-4.35"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  alert: '<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><path d="M12 9v4M12 17h.01"/>',
  sliders: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  edit: '<path d="M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>',
  tag: '<path d="M20.59 13.41 13.42 20.58a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><path d="M7 7h.01"/>',
  scale: '<path d="M12 3v18M7 21h10M4 7h16M7 7l-3 7a3 3 0 0 0 6 0zM17 7l-3 7a3 3 0 0 0 6 0z"/>',
  hammer: '<path d="m15 12-8.5 8.5a2.12 2.12 0 1 1-3-3L12 9"/><path d="M17.64 15 22 10.64"/><path d="m20.91 11.7-1.25-1.25a2.4 2.4 0 0 1-.7-1.7V7.86L16.06 5a5.6 5.6 0 0 0-3.94-1.64H9l.92.82A6.18 6.18 0 0 1 12 8.4v1.56l2 2h2.47a2.4 2.4 0 0 1 1.7.7l1.23 1.25"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
  expand: '<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>',
  shrink: '<path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  keyboard: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M6 13h.01M18 13h.01M8 16h8M10 13h4"/>',
  spark: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
};
function icon(name, cls = '') {
  return `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
}

if (typeof module !== 'undefined') module.exports = {}; // allow loading in node tests
