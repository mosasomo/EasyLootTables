'use strict';
/* Drag a column header to reorder columns (board tabs) or categories (Categorize tab).
   The column lifts into a tilted "ghost" that follows the pointer, its slot stays open as a placeholder,
   and the other columns glide out of the way (FLIP animation). Esc cancels. The Unsorted pane is not
   reorderable — dragging its header re-docks it instead (js/ui-dock.js). */

const COLDRAG_THRESHOLD = 6;   // px of movement before a press becomes a drag
const COLDRAG_EDGE = 70;       // px from the scroller edge where auto-scroll starts
const COLDRAG_MS = 220;

/** The id list being reordered on the current tab, and how to save a new order. */
function colDragModel() {
  if (ui.tab === 'categorize') return {
    attr: 'cz',
    ids: () => state.categories.map(c => c.id),
    commit: ids => act('Reorder categories', s => { const by = new Map(s.categories.map(c => [c.id, c])); s.categories = ids.map(id => by.get(id)); }),
  };
  const kind = ui.tab;
  if (!state?.columns?.[kind]) return null;
  return {
    attr: 'col',
    ids: () => state.columns[kind].map(c => c.id),
    commit: ids => act('Reorder columns', s => { const by = new Map(s.columns[kind].map(c => [c.id, c])); s.columns[kind] = ids.map(id => by.get(id)); }),
  };
}

function initColumnDrag() {
  const board = $('#board');
  let cd = null;

  // Layout x of an element, ignoring any FLIP transform currently applied to it.
  const layoutRect = el => {
    const r = el.getBoundingClientRect();
    const t = getComputedStyle(el).transform;
    const dx = t && t !== 'none' ? new DOMMatrixReadOnly(t).m41 : 0;
    return { left: r.left - dx, right: r.right - dx, mid: r.left - dx + r.width / 2 };
  };
  const siblings = () => [...cd.col.parentElement.children].filter(n => n.matches('.col:not(.unsorted), .add-col'));

  // Move the placeholder in the DOM and let every neighbour glide from where it was to where it now is.
  const flipMove = (doMove) => {
    const els = siblings().filter(n => n !== cd.col);
    const before = new Map(els.map(n => [n, n.getBoundingClientRect().left])); // visual, incl. in-flight transforms
    doMove();
    for (const n of els) {
      const dx = before.get(n) - layoutRect(n).left;
      if (Math.abs(dx) < 0.5) continue;
      n.style.transition = 'none';
      n.style.transform = `translateX(${dx}px)`;
      n.offsetWidth; // commit the inverted position before animating back to 0
      n.style.transition = '';
      n.style.transform = '';
    }
  };

  const place = () => {
    const g = cd.ghost.getBoundingClientRect();
    const center = g.left + g.width / 2;
    const others = siblings().filter(n => n !== cd.col && n.classList.contains('col'));
    // Insert before the first column whose midpoint is right of the ghost's centre (none → after the last).
    const before = others.find(n => center < layoutRect(n).mid) || null;
    let next = cd.col.nextElementSibling;
    while (next && !next.matches('.col:not(.unsorted)')) next = next.nextElementSibling;
    if (next === before) return;
    flipMove(() => before ? before.before(cd.col) : others[others.length - 1].after(cd.col));
  };

  const moveGhost = () => {
    cd.ghost.style.left = (cd.px - cd.grabX) + 'px';
    cd.ghost.style.top = (cd.top + Math.max(-14, Math.min(14, (cd.py - cd.y0) * 0.15))) + 'px';
  };

  // Auto-scroll sideways while the pointer is near the scroller's edge.
  const tick = () => {
    if (!cd?.active) return;
    const sc = cd.col.parentElement, r = sc.getBoundingClientRect();
    let v = 0;
    if (cd.px < r.left + COLDRAG_EDGE) v = -Math.ceil((r.left + COLDRAG_EDGE - cd.px) / 4);
    else if (cd.px > r.right - COLDRAG_EDGE) v = Math.ceil((cd.px - (r.right - COLDRAG_EDGE)) / 4);
    if (v) { const s0 = sc.scrollLeft; sc.scrollLeft += v; if (sc.scrollLeft !== s0) place(); }
    cd.raf = requestAnimationFrame(tick);
  };

  const lift = () => {
    const r = cd.col.getBoundingClientRect();
    cd.active = true;
    cd.grabX = cd.x0 - r.left;
    cd.top = r.top;
    const g = cd.col.cloneNode(true);
    g.classList.add('col-ghost');
    g.removeAttribute('data-cz'); g.removeAttribute('data-col');
    g.querySelectorAll('[data-cz],[data-col]').forEach(n => { n.removeAttribute('data-cz'); n.removeAttribute('data-col'); });
    Object.assign(g.style, { width: r.width + 'px', height: r.height + 'px', left: r.left + 'px', top: r.top + 'px' });
    document.body.appendChild(g);
    cd.ghost = g;
    cd.col.classList.add('col-placeholder');
    board.classList.add('col-reordering');
    document.body.classList.add('col-dragging');
    requestAnimationFrame(() => g.classList.add('lifted'));
    cd.raf = requestAnimationFrame(tick);
  };

  const finish = (apply) => {
    const c = cd;
    cd = null;
    if (!c) return;
    cancelAnimationFrame(c.raf);
    c.header.releasePointerCapture?.(c.pointerId);
    if (!c.active) return;
    document.body.classList.remove('col-dragging');
    if (!c.col.isConnected) { // the board re-rendered mid-drag: drop it quietly
      c.ghost.remove();
      board.classList.remove('col-reordering');
      return;
    }
    const ids = [...c.col.parentElement.querySelectorAll(':scope > .col:not(.unsorted)')].map(n => n.dataset[c.model.attr]);
    const changed = apply && ids.join('\n') !== c.startIds.join('\n');
    if (!apply && c.col.isConnected) { cd = c; flipMove(() => c.col.parentElement.insertBefore(c.col, c.startNext)); cd = null; }
    // Settle the ghost into the (final) slot, then hand over to the real render.
    const target = c.col.getBoundingClientRect();
    const g = c.ghost;
    g.classList.remove('lifted');
    g.classList.add('settling');
    g.style.left = target.left + 'px';
    g.style.top = target.top + 'px';
    let done = false;
    const end = () => {
      if (done) return;
      done = true;
      g.remove();
      c.col.classList.remove('col-placeholder');
      board.classList.remove('col-reordering');
      if (changed) c.model.commit(ids);
    };
    g.addEventListener('transitionend', e => { if (e.target === g && e.propertyName === 'left') end(); });
    setTimeout(end, COLDRAG_MS + 80);
  };

  board.addEventListener('pointerdown', e => {
    if (cd || e.button !== 0) return;
    const header = e.target.closest('.col:not(.unsorted) > .col-h');
    if (!header || e.target.closest('button, select, input, a')) return;
    const model = colDragModel();
    if (!model) return;
    const col = header.parentElement;
    cd = {
      header, col, model, pointerId: e.pointerId, active: false,
      x0: e.clientX, y0: e.clientY, px: e.clientX, py: e.clientY,
      startIds: model.ids(), startNext: col.nextElementSibling,
    };
    e.preventDefault(); // no text selection while dragging
    header.setPointerCapture(e.pointerId);
  });
  board.addEventListener('pointermove', e => {
    if (!cd || e.pointerId !== cd.pointerId) return;
    if (!cd.col.isConnected) { finish(false); return; }
    cd.px = e.clientX; cd.py = e.clientY;
    if (!cd.active) {
      if (Math.hypot(cd.px - cd.x0, cd.py - cd.y0) < COLDRAG_THRESHOLD) return;
      lift();
    }
    e.preventDefault();
    moveGhost();
    place();
  });
  board.addEventListener('pointerup', e => { if (cd && e.pointerId === cd.pointerId) finish(true); });
  board.addEventListener('pointercancel', e => { if (cd && e.pointerId === cd.pointerId) finish(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && cd?.active) { e.stopPropagation(); e.preventDefault(); finish(false); } }, true);
}
