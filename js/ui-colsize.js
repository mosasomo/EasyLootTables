'use strict';
/* Column widths on the boards (Items, Mobs, Structures, Biomes, Categorize).
   Drag a column's right edge to resize it (double-click the edge to reset); widths are saved per column in prefs.
   Double-click a column's header to enlarge it to almost the full board; double-click again (or Esc) to shrink it back.
   The Unsorted / Uncategorized pane has its own resize handle (js/ui-dock.js) but enlarges the same way. */

const COL_MIN_W = 160;
const COL_DEFAULT_W = 258;
const POOL_KEY = '__pool';

/** The key a column's width is saved under: its column / category id, or POOL_KEY for the Unsorted pane. */
function colKey(col) {
  if (col.classList.contains('unsorted')) return POOL_KEY;
  return col.dataset.col ?? col.dataset.cz ?? null;
}
function colWidths() { return prefs.colWidths && typeof prefs.colWidths === 'object' ? prefs.colWidths : {}; }

/** The size an enlarged column gets: the board's visible width (or height, for a pane docked at the bottom) minus a margin. */
function colMaxSize(col) {
  const board = $('#board');
  if (col.classList.contains('unsorted') && poolDocked()) return Math.max(200, board.clientHeight - 70);
  const sc = col.closest('.board-cols') || board;
  return Math.max(COL_MIN_W, sc.clientWidth - 60);
}

/** Applies saved widths and the enlarged column after the board renders, and adds the resize handles. */
function applyColSizes(el = $('#board')) {
  const widths = colWidths();
  for (const col of $$('.col', el)) {
    const k = colKey(col);
    if (k == null) continue;
    const pool = k === POOL_KEY;
    if (!pool && !$(':scope > .col-resize', col)) col.insertAdjacentHTML('beforeend', '<div class="col-resize" data-col-resize title="Drag to resize · double-click to reset"></div>');
    const max = ui.colMax === k;
    col.classList.toggle('col-max', max);
    if (max) {
      if (pool && poolDocked()) col.style.height = colMaxSize(col) + 'px';
      else col.style.flexBasis = colMaxSize(col) + 'px';
    } else if (pool) {
      col.style.flexBasis = poolDocked() ? '' : prefs.poolWidth + 'px';
      col.style.height = poolDocked() ? prefs.poolHeight + 'px' : '';
    } else {
      col.style.flexBasis = widths[k] ? widths[k] + 'px' : '';
    }
  }
}

/** Animate the next size change (enlarge / shrink), but not live resizing. */
function colAnimate(col) {
  col.classList.add('col-sizing');
  setTimeout(() => col.classList.remove('col-sizing'), 320);
}

function toggleColMax(col) {
  const k = colKey(col);
  if (k == null) return;
  ui.colMax = ui.colMax === k ? null : k;
  colAnimate(col);
  applyColSizes();
  if (ui.colMax === k) {
    // Bring the whole column into view once it has grown.
    setTimeout(() => { if (col.isConnected) col.scrollIntoView({ block: 'nearest', inline: 'center', behavior: reduceMotion.matches ? 'auto' : 'smooth' }); }, 300);
  }
}

function initColumnSize() {
  const board = $('#board');
  ui.colMax = null;

  board.addEventListener('dblclick', e => {
    if (e.target.closest('[data-col-resize]')) { // reset this column's width
      const col = e.target.closest('.col'), k = colKey(col);
      const w = { ...colWidths() };
      delete w[k];
      setPref('colWidths', w);
      if (ui.colMax === k) ui.colMax = null;
      colAnimate(col);
      applyColSizes();
      return;
    }
    const h = e.target.closest('.col > .col-h');
    if (!h || e.target.closest('button, select, input, a')) return;
    e.preventDefault();
    getSelection()?.removeAllRanges();
    toggleColMax(h.parentElement);
  });

  board.addEventListener('pointerdown', e => {
    const h = e.target.closest('[data-col-resize]');
    if (!h || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const col = h.parentElement, k = colKey(col);
    const start = col.getBoundingClientRect().width, x0 = e.clientX;
    let size = Math.round(start);
    h.setPointerCapture(e.pointerId);
    document.body.classList.add('resizing-h');
    const move = ev => {
      size = Math.round(Math.max(COL_MIN_W, start + ev.clientX - x0));
      col.style.flexBasis = size + 'px';
    };
    const up = () => {
      h.removeEventListener('pointermove', move);
      h.removeEventListener('pointerup', up);
      h.removeEventListener('pointercancel', up);
      document.body.classList.remove('resizing-h');
      if (ui.colMax === k) { ui.colMax = null; col.classList.remove('col-max'); }
      setPref('colWidths', { ...colWidths(), [k]: size });
    };
    h.addEventListener('pointermove', move);
    h.addEventListener('pointerup', up);
    h.addEventListener('pointercancel', up);
  });

  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !ui.colMax || isTyping(e.target) || document.querySelector('dialog[open]')) return;
    const col = $$('#board .col').find(c => colKey(c) === ui.colMax);
    ui.colMax = null;
    if (col) colAnimate(col);
    applyColSizes();
    e.stopImmediatePropagation(); // shrink first; the next Esc clears the selection
  }, true);

  addEventListener('resize', debounce(() => { if (ui.colMax) applyColSizes(); }, 100));
}
