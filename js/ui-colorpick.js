'use strict';
/* Color picker for every <input type="color"> in the app (replaces the browser's own picker, which can't be extended).
   Saturation/brightness square, hue bar, eyedropper (where the browser has one), hex and RGB fields, plus:
   - Used colors: every color the project's categories and board columns use, as swatches (click one to take it).
   - Heatmap (toggle, remembered): shows where the used colors sit. On the square, a glow over each used color whose
     hue is near the current one (grays show at every hue); on the hue bar, a strip showing which hues are crowded.
     Helps pick a color that is easy to tell apart from the others.
   The input keeps working as before: it gets 'input' events while you pick and one 'change' when the picker closes.
   Inputs may carry data-color-owner="cat:<id>" / "col:<id>" so their own color isn't counted as "used". */

const CP_W = 240, CP_H = 150, CP_HUE_H = 8;
let cp = null; // { input, el, h, s, v, start, used }

function hexToRgb(hex) { const n = parseInt(hex.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
function rgbToHex(r, g, b) { return '#' + [r, g, b].map(x => clamp(Math.round(x), 0, 255).toString(16).padStart(2, '0')).join(''); }
function rgbToHsv(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d) {
    if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4;
    h *= 60; if (h < 0) h += 360;
  }
  return [h, mx ? d / mx : 0, mx];
}
function hsvToRgb(h, s, v) {
  const f = n => { const k = (n + h / 60) % 6; return (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255; };
  return [f(5), f(3), f(1)];
}
const cpGray = u => u.s < 0.12 || u.v < 0.12; // no real hue: shows at every hue
const hueDist = (a, b) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };

/** The colors in use where this picker is: the item categories when editing a category (or on the Categorize tab),
    else the columns of the current board. [{ hex, labels, h, s, v }], grouped by color, sorted by hue. */
function usedColors(owner) {
  const by = new Map();
  const add = (hex, label, key) => {
    const c = validColor(hex)?.toLowerCase();
    if (!c || key === owner) return;
    if (!by.has(c)) by.set(c, []);
    by.get(c).push(label);
  };
  const cats = owner ? owner.startsWith('cat:') : ui.tab === 'categorize';
  if (state && cats) for (const c of state.categories) add(c.color, `${c.name} (category)`, 'cat:' + c.id);
  else if (state && state.columns[ui.tab]) for (const c of state.columns[ui.tab]) add(c.color, `${c.name} (column)`, 'col:' + c.id);
  return [...by].map(([hex, labels]) => { const [h, s, v] = rgbToHsv(...hexToRgb(hex)); return { hex, labels, h, s, v }; })
    .sort((a, b) => cpGray(a) - cpGray(b) || a.h - b.h || b.v - a.v);
}

/* Heat colors: dark purple → magenta → orange → pale yellow, alpha rising with density. */
function cpHeatColor(t) {
  const stops = [[0, 40, 10, 90], [0.35, 190, 30, 160], [0.7, 255, 130, 20], [1, 255, 245, 170]];
  let i = 1;
  while (i < stops.length - 1 && t > stops[i][0]) i++;
  const [t0, ...a] = stops[i - 1], [t1, ...b] = stops[i], f = clamp((t - t0) / (t1 - t0), 0, 1);
  return a.map((x, k) => x + (b[k] - x) * f);
}
function cpPaint(canvas, acc, maxAlpha) {
  const g = canvas.getContext('2d'), img = g.createImageData(canvas.width, canvas.height);
  for (let i = 0; i < acc.length; i++) {
    if (acc[i] < 0.01) continue;
    const t = 1 - Math.exp(-acc[i] * 1.4), [r, gg, b] = cpHeatColor(t);
    img.data.set([r, gg, b, Math.round(255 * maxAlpha * Math.min(1, t * 1.3))], i * 4);
  }
  g.putImageData(img, 0, 0);
}

function cpDrawHeat() {
  const sq = $('.cp-heat', cp.el), strip = $('.cp-hue-heat', cp.el), on = prefs.colorHeat;
  sq.getContext('2d').clearRect(0, 0, CP_W, CP_H);
  strip.getContext('2d').clearRect(0, 0, CP_W, CP_HUE_H);
  $('.cp-dots', cp.el).innerHTML = '';
  cp.el.classList.toggle('heat-on', on);
  if (!on || !cp.used.length) return;
  // Square: a glow per used color, as strong as its hue is close to the current hue.
  const acc = new Float32Array(CP_W * CP_H), sig = 16, R = sig * 3;
  let dots = '';
  for (const u of cp.used) {
    const w = cpGray(u) ? 1 : Math.exp(-((hueDist(u.h, cp.h) / 24) ** 2));
    if (w < 0.04) continue;
    const px = u.s * (CP_W - 1), py = (1 - u.v) * (CP_H - 1);
    for (let y = Math.max(0, Math.floor(py - R)); y <= Math.min(CP_H - 1, py + R); y++)
      for (let x = Math.max(0, Math.floor(px - R)); x <= Math.min(CP_W - 1, px + R); x++)
        acc[y * CP_W + x] += w * Math.exp(-((x - px) ** 2 + (y - py) ** 2) / (2 * sig * sig));
    dots += `<span class="cp-dot" style="left:${px}px;top:${py}px;background:${u.hex};opacity:${Math.max(0.35, w).toFixed(2)}"></span>`;
  }
  cpPaint(sq, acc, 0.6);
  $('.cp-dots', cp.el).innerHTML = dots;
  // Hue strip: how crowded each hue is (grays have no hue and are left out).
  const hacc = new Float32Array(CP_W * CP_HUE_H);
  for (let x = 0; x < CP_W; x++) {
    const h = x / (CP_W - 1) * 360;
    let d = 0;
    for (const u of cp.used) if (!cpGray(u)) d += Math.exp(-((hueDist(u.h, h) / 10) ** 2));
    for (let y = 0; y < CP_HUE_H; y++) hacc[y * CP_W + x] = d;
  }
  cpPaint(strip, hacc, 0.95);
  $('.cp-hue-ticks', cp.el).innerHTML = cp.used.filter(u => !cpGray(u)).map(u => `<span style="left:${u.h / 360 * 100}%;background:${u.hex}"></span>`).join('');
}

function cpHex() { return rgbToHex(...hsvToRgb(cp.h, cp.s, cp.v)); }

/** Show the current color everywhere in the picker and hand it to the input. skip: the field being typed in. */
function cpUpdate(skip = null, hueChanged = true) {
  const hex = cpHex(), [r, g, b] = hexToRgb(hex), el = cp.el;
  $('.cp-sv', el).style.setProperty('--hue', `hsl(${cp.h} 100% 50%)`);
  Object.assign($('.cp-knob', el).style, { left: cp.s * 100 + '%', top: (1 - cp.v) * 100 + '%', background: hex });
  $('.cp-hknob', el).style.left = cp.h / 360 * 100 + '%';
  $('.cp-cur', el).style.background = hex;
  if (skip !== 'hex') $('.cp-hex', el).value = hex;
  $$('.cp-n', el).forEach((n, i) => { if (skip !== 'n' + i) n.value = [r, g, b][i]; });
  $$('.cp-sw', el).forEach(s => s.classList.toggle('on', s.dataset.hex === hex));
  // Nearest used color: warn when the pick is hard to tell apart from it.
  let near = null, nd = Infinity;
  for (const u of cp.used) { const [ur, ug, ub] = hexToRgb(u.hex), d = Math.hypot(ur - r, ug - g, ub - b); if (d < nd) { nd = d; near = u; } }
  const hint = $('.cp-hint', el);
  hint.innerHTML = near && nd < 60 ? `${icon('alert')}${nd < 1 ? 'Same as' : 'Close to'} ${esc(near.labels.join(', '))}` : '';
  if (hueChanged) cpDrawHeat();
  if (cp.input.value !== hex) {
    cp.input.value = hex;
    cp.input.dispatchEvent(new Event('input', { bubbles: true }));
  }
}

function cpSetHex(hex, skip) {
  const v = validColor(hex);
  if (!v) return;
  const [h, s, val] = rgbToHsv(...hexToRgb(v));
  const hueChanged = s > 0 && val > 0 && h !== cp.h;
  if (s > 0 && val > 0) cp.h = h; // grays keep the current hue, so the square doesn't jump
  cp.s = s; cp.v = val;
  cpUpdate(skip, hueChanged);
}

function cpHTML() {
  const sw = cp.used.map(u => `<button type="button" class="cp-sw" data-hex="${u.hex}" style="--c:${u.hex}" title="${esc(u.hex + '\n' + u.labels.join('\n'))}"></button>`).join('');
  return `<div class="cp-sv"><canvas class="cp-heat" width="${CP_W}" height="${CP_H}"></canvas><div class="cp-dots"></div><span class="cp-knob"></span></div>
    <div class="cp-row">
      ${window.EyeDropper ? `<button type="button" class="icon-btn cp-eye" title="Pick a color from the screen"><svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m2 22 1-1h3l9-9"/><path d="M3 21v-3l9-9"/><path d="m15 6 3.4-3.4a2.1 2.1 0 1 1 3 3L18 9l.4.4a2.1 2.1 0 1 1-3 3l-3.8-3.8a2.1 2.1 0 1 1 3-3l.4.4Z"/></svg></button>` : ''}
      <span class="cp-cur"></span>
      <div class="cp-hue"><div class="cp-hue-ticks"></div><canvas class="cp-hue-heat" width="${CP_W}" height="${CP_HUE_H}"></canvas><div class="cp-hue-bar"><span class="cp-hknob"></span></div></div>
    </div>
    <div class="cp-fields">
      <label class="cp-f hex"><input class="inp cp-hex" maxlength="7" spellcheck="false" aria-label="Hex color"><span>Hex</span></label>
      ${['R', 'G', 'B'].map((c, i) => `<label class="cp-f"><input class="inp cp-n" type="number" min="0" max="255" data-i="${i}" aria-label="${c}"><span>${c}</span></label>`).join('')}
    </div>
    <div class="cp-hint"></div>
    <div class="cp-used-h"><span>Used colors <span class="muted">${cp.used.length}</span></span>
      <label class="check" title="Show where the colors already in use sit, to pick one that stands out"><input type="checkbox" class="cp-heat-on" ${prefs.colorHeat ? 'checked' : ''}>Heatmap</label></div>
    <div class="cp-used">${sw || '<span class="muted small">No colors in use yet.</span>'}</div>`;
}

function cpOpen(input) {
  cpClose();
  const el = document.createElement('div');
  el.className = 'cp-pop';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'Choose a color');
  const start = validColor(input.value)?.toLowerCase() || '#000000';
  cp = { input, el, h: 0, s: 0, v: 0, start, used: usedColors(input.dataset.colorOwner) };
  el.innerHTML = cpHTML();
  // Inside an open modal <dialog> everything outside it is inert, so the picker lives in the dialog;
  // as a popover it still sits in the top layer, above everything.
  (input.closest('dialog[open]') || document.body).appendChild(el);
  if (el.showPopover) { el.popover = 'manual'; el.showPopover(); }
  const [h, s, v] = rgbToHsv(...hexToRgb(start));
  Object.assign(cp, { h, s, v });
  cpUpdate();
  cpPlace();
  cpWire(el);
  input.classList.add('cp-open');
}

function cpPlace() {
  const r = cp.input.getBoundingClientRect(), w = cp.el.offsetWidth, h = cp.el.offsetHeight;
  let left = clamp(r.left, 8, innerWidth - w - 8), top = r.bottom + 6;
  if (top + h > innerHeight - 8) top = Math.max(8, r.top - h - 6);
  Object.assign(cp.el.style, { left: left + 'px', top: top + 'px' });
}

function cpClose() {
  if (!cp) return;
  const { input, el, start } = cp;
  cp = null;
  el.remove();
  input.classList.remove('cp-open');
  if (input.isConnected && input.value.toLowerCase() !== start) input.dispatchEvent(new Event('change', { bubbles: true }));
}

function cpDrag(target, fn) {
  target.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    e.preventDefault();
    target.setPointerCapture(e.pointerId);
    const r = target.getBoundingClientRect();
    const at = ev => fn(clamp((ev.clientX - r.left) / r.width, 0, 1), clamp((ev.clientY - r.top) / r.height, 0, 1));
    at(e);
    const up = () => { target.removeEventListener('pointermove', at); target.removeEventListener('pointerup', up); target.removeEventListener('pointercancel', up); };
    target.addEventListener('pointermove', at);
    target.addEventListener('pointerup', up);
    target.addEventListener('pointercancel', up);
  });
}

function cpWire(el) {
  cpDrag($('.cp-sv', el), (x, y) => { cp.s = x; cp.v = 1 - y; cpUpdate(null, false); });
  cpDrag($('.cp-hue-bar', el), x => { cp.h = Math.min(359.9, x * 360); cpUpdate(); });
  el.addEventListener('click', async e => {
    const sw = e.target.closest('.cp-sw');
    if (sw) { cpSetHex(sw.dataset.hex); return; }
    if (e.target.closest('.cp-eye')) {
      try { const r = await new EyeDropper().open(); if (cp) cpSetHex(r.sRGBHex.startsWith('#') ? r.sRGBHex : rgbToHex(...r.sRGBHex.match(/\d+/g).map(Number))); }
      catch { /* cancelled */ }
    }
  });
  el.addEventListener('input', e => {
    const t = e.target;
    e.stopPropagation(); // the picker's own fields are not the input being edited
    if (t.classList.contains('cp-hex')) cpSetHex(t.value.trim().startsWith('#') ? t.value.trim() : '#' + t.value.trim(), 'hex');
    else if (t.classList.contains('cp-n')) {
      const rgb = hexToRgb(cpHex());
      const n = parseInt(t.value, 10);
      if (!isFinite(n)) return;
      rgb[+t.dataset.i] = clamp(n, 0, 255);
      cpSetHex(rgbToHex(...rgb), 'n' + t.dataset.i);
    } else if (t.classList.contains('cp-heat-on')) { setPref('colorHeat', t.checked); cpDrawHeat(); }
  });
  el.addEventListener('change', e => e.stopPropagation());
  el.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('.cp-hex, .cp-n')) { e.preventDefault(); cpClose(); } });
}

/* Open our picker instead of the browser's for every color input (mouse or keyboard). */
document.addEventListener('click', e => {
  const input = e.target.closest?.('input[type="color"]');
  if (!input || input.disabled) return;
  e.preventDefault();
  if (cp && cp.input === input) cpClose(); else cpOpen(input);
}, true);
document.addEventListener('pointerdown', e => {
  if (cp && !cp.el.contains(e.target) && e.target !== cp.input) cpClose();
}, true);
window.addEventListener('keydown', e => {
  if (!cp || e.key !== 'Escape') return;
  e.preventDefault(); // also stops the dialog underneath from closing
  e.stopImmediatePropagation();
  const input = cp.input; // Esc: put the color back as it was
  if (input.value.toLowerCase() !== cp.start) { input.value = cp.start; input.dispatchEvent(new Event('input', { bubbles: true })); }
  cpClose();
  input.focus();
}, true);
window.addEventListener('resize', () => cpClose());
document.addEventListener('scroll', e => { if (cp && !cp.el.contains(e.target)) cpPlace(); }, true);
