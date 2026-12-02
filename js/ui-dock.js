'use strict';
/* The Unsorted / Uncategorized pane of a board: resizable, with its own tile size, and dockable either as the
   first column (left) or as a full-width strip along the bottom (like the timeline in Premiere Pro). */

const POOL_LIMITS = { w: [160, 1600], h: [110, 2000] };
const TILE_SIZES = [['Tiny', 50], ['Small', 62], ['Medium', 74], ['Large', 96], ['Huge', 128]];
/** <option>s for a tile-size dropdown, with the size closest to `px` selected. */
function tileSizeOptions(px) {
  const near = TILE_SIZES.reduce((a, b) => Math.abs(b[1] - px) < Math.abs(a[1] - px) ? b : a)[1];
  return TILE_SIZES.map(([n, v]) => `<option value="${v}" ${v === near ? 'selected' : ''}>${n}</option>`).join('');
}
const poolDocked = () => prefs.poolDock === 'bottom';

/** Extra inline style for the pane's <section>. */
function poolStyle() {
  return `--tile:${prefs.poolTile}px;` + (poolDocked() ? `height:${prefs.poolHeight}px;` : `flex-basis:${prefs.poolWidth}px;`);
}
/** Tile-size dropdown, placed in the pane header. (Docking is done by dragging the header.) */
function poolControlsHTML() {
  return `<select class="sel sm pool-size" data-pool-zoom title="Tile size" aria-label="Tile size">${tileSizeOptions(prefs.poolTile)}</select>`;
}
function poolResizeHTML() {
  return `<div class="pool-resize" data-pool-resize title="Drag to resize · double-click to reset"></div>`;
}

/** Puts the pane and the other columns into the board, docked as chosen. Keeps the columns' sideways scroll. */
function renderBoardShell(el, poolHTML, colsHTML) {
  const d = poolDocked();
  const old = d ? $('.board-cols', el) : null;
  const sl = old ? old.scrollLeft : null;
  el.classList.toggle('pool-bottom', d);
  el.style.setProperty('--tile', prefs.tileSize + 'px');
  el.innerHTML = d ? `<div class="board-cols">${colsHTML}</div>${poolHTML}` : poolHTML + colsHTML;
  if (sl) $('.board-cols', el).scrollLeft = sl;
  applyColSizes(el); // saved column widths, the enlarged column, resize handles (js/ui-colsize.js)
}
/** The element that scrolls the columns sideways. */
function boardColsScroller() { return $('#board .board-cols') || $('#board'); }

function initDock() {
  const el = $('#board');
  el.addEventListener('change', e => {
    const z = e.target.closest('[data-pool-zoom]');
    if (!z) return;
    setPref('poolTile', +z.value);
    z.closest('.col')?.style.setProperty('--tile', z.value + 'px');
  });
  initDockDrag(el);
  el.addEventListener('dblclick', e => {
    if (!e.target.closest('[data-pool-resize]')) return;
    const d = poolDocked();
    setPref(d ? 'poolHeight' : 'poolWidth', PREF_DEFAULTS[d ? 'poolHeight' : 'poolWidth']);
    if (ui.colMax === POOL_KEY) ui.colMax = null;
    renderBoard();
  });
  el.addEventListener('pointerdown', e => {
    const h = e.target.closest('[data-pool-resize]');
    if (!h || e.button !== 0) return;
    e.preventDefault();
    const pane = h.closest('.col'), d = poolDocked();
    const start = d ? pane.offsetHeight : pane.offsetWidth, p0 = d ? e.clientY : e.clientX;
    const [lo, hi] = d ? POOL_LIMITS.h : POOL_LIMITS.w;
    // Leave room for the columns: at least ~140px of board above a docked pane, one column beside a left pane.
    const room = d ? el.clientHeight - 140 : el.clientWidth - 200;
    let size = start;
    h.setPointerCapture(e.pointerId);
    document.body.classList.add(d ? 'resizing-v' : 'resizing-h');
    const move = ev => {
      const delta = d ? p0 - ev.clientY : ev.clientX - p0; // docked: dragging up makes it taller
      size = Math.round(Math.max(lo, Math.min(hi, room, start + delta)));
      if (d) pane.style.height = size + 'px'; else pane.style.flexBasis = size + 'px';
    };
    const up = () => {
      h.removeEventListener('pointermove', move);
      h.removeEventListener('pointerup', up);
      h.removeEventListener('pointercancel', up);
      document.body.classList.remove('resizing-v', 'resizing-h');
      if (ui.colMax === POOL_KEY) { ui.colMax = null; pane.classList.remove('col-max'); }
      setPref(d ? 'poolHeight' : 'poolWidth', size);
    };
    h.addEventListener('pointermove', move);
    h.addEventListener('pointerup', up);
    h.addEventListener('pointercancel', up);
  });
}

/* ---------- drag the pane header to re-dock it (like moving an area in Blender) ---------- */

function initDockDrag(el) {
  let dd = null; // { x0, y0, header, target, preview, active }
  const targetAt = (x, y) => {
    const r = el.getBoundingClientRect();
    return y > r.top + r.height * 0.6 ? 'bottom' : 'left';
  };
  const placePreview = () => {
    const r = el.getBoundingClientRect(), pad = 14, p = dd.preview;
    const inner = { l: r.left + pad, t: r.top + 8, w: r.width - pad * 2, h: r.height - 8 - pad };
    if (dd.target === 'bottom') {
      const h = Math.min(prefs.poolHeight, inner.h - 140);
      Object.assign(p.style, { left: inner.l + 'px', top: inner.t + inner.h - h + 'px', width: inner.w + 'px', height: h + 'px' });
      p.textContent = 'Dock to the bottom';
    } else {
      Object.assign(p.style, { left: inner.l + 'px', top: inner.t + 'px', width: Math.min(prefs.poolWidth, inner.w - 200) + 'px', height: inner.h + 'px' });
      p.textContent = 'Dock as the first column';
    }
  };
  const finish = (apply) => {
    if (!dd) return;
    const { active, target, preview } = dd;
    dd = null;
    preview?.remove();
    document.body.classList.remove('dock-dragging');
    if (apply && active && target !== prefs.poolDock) { setPref('poolDock', target); renderBoard(); }
  };
  el.addEventListener('pointerdown', e => {
    const h = e.target.closest('.col.unsorted > .col-h');
    if (!h || e.button !== 0 || e.target.closest('button, select, input')) return;
    dd = { x0: e.clientX, y0: e.clientY, target: prefs.poolDock, active: false, preview: null };
    h.setPointerCapture(e.pointerId);
    const move = ev => {
      if (!dd) return;
      if (!dd.active) {
        if (Math.hypot(ev.clientX - dd.x0, ev.clientY - dd.y0) < 6) return;
        dd.active = true;
        dd.preview = document.createElement('div');
        dd.preview.className = 'dock-preview';
        document.body.appendChild(dd.preview);
        document.body.classList.add('dock-dragging');
      }
      dd.target = targetAt(ev.clientX, ev.clientY);
      placePreview();
    };
    const end = ev => {
      h.removeEventListener('pointermove', move);
      h.removeEventListener('pointerup', end);
      h.removeEventListener('pointercancel', end);
      finish(ev.type === 'pointerup');
    };
    h.addEventListener('pointermove', move);
    h.addEventListener('pointerup', end);
    h.addEventListener('pointercancel', end);
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && dd) { e.stopPropagation(); finish(false); } }, true);
}
