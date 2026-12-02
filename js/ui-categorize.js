'use strict';
/* Categorize tab: one column per item category (plus Uncategorized). Drag item tiles between columns
   (drag a column header to reorder categories),
   or hover (or select) an item and press 1–9 to file it (0 / X = Uncategorized; handled in app.js). */

const CZ_NONE = 'none';
const czOn = () => ui.tab === 'categorize';

function czList() {
  const q = normName(ui.filters.q);
  return q ? state.items.filter(i => normName(i.name).includes(q)) : state.items;
}
function czCatOf(it) { return it.categoryId && ix().cat.has(it.categoryId) ? it.categoryId : CZ_NONE; }

function renderCategorize(el) {
  const scroll = {};
  $$('.col-body', el).forEach(b => { scroll[b.dataset.cz] = b.scrollTop; });
  const cols = [{ id: CZ_NONE, name: 'Uncategorized', color: '' }, ...state.categories];
  const byCat = new Map(cols.map(c => [c.id, []]));
  const total = new Map(cols.map(c => [c.id, 0]));
  for (const it of czList()) byCat.get(czCatOf(it)).push(it);
  for (const it of state.items) total.set(czCatOf(it), total.get(czCatOf(it)) + 1);
  const q = !!ui.filters.q;
  const parts = cols.map((c, i) => {
    const tiles = byCat.get(c.id);
    const real = c.id !== CZ_NONE;
    const key = real ? (i <= 9 ? i : null) : 0;
    const actions = real ? `
        <button class="icon-btn" data-cz-act="edit" title="Rename / recolor category">${icon('edit')}</button>
        <button class="icon-btn" data-cz-act="delete" title="Delete category (its items become Uncategorized)">${icon('trash')}</button>` : '';
    return `<section class="col ${real ? '' : 'unsorted'}" data-cz="${esc(c.id)}" style="--c:${esc(c.color || 'var(--muted)')};${real ? '' : poolStyle()}">${real ? '' : poolResizeHTML()}
      <header class="col-h">${key != null ? `<kbd class="cz-key" title="Hover an item and press ${key}${key ? '' : ' or X'} to move it here · drag the header to reorder">${key}</kbd>` : '<span class="swatch"></span>'}<span class="col-name" title="${esc(c.name)}${c.description ? '\n' + esc(c.description) : ''}">${esc(c.name)}</span>
        <span class="count">${q ? `${tiles.length}/${total.get(c.id)}` : tiles.length}</span>
        <span class="col-actions">${actions}${real ? '' : poolControlsHTML()}<button class="icon-btn" data-cz-act="add-item" title="Add an item to this category">${icon('plus')}</button></span></header>
      <div class="col-body" data-cz="${esc(c.id)}">${tiles.map(e => tileHTML('items', e)).join('')}${tiles.length ? '' : `<div class="col-empty">${q && total.get(c.id) ? 'No matches' : 'Drag items or drop pictures here'}</div>`}</div>
    </section>`;
  });
  renderBoardShell(el, parts[0], parts.slice(1).join('') + `<button class="add-col" data-cz-act="add-cat" title="Add a category">${icon('plus')}<span>Add category</span></button>`);
  $$('.col-body', el).forEach(b => { if (scroll[b.dataset.cz]) b.scrollTop = scroll[b.dataset.cz]; });
  if (!state.items.length) {
    el.insertAdjacentHTML('beforeend', `<div class="board-empty"><h2>No items yet</h2><p>Add items on the <b>Items</b> tab, or drop picture files onto a category column — each picture becomes an item in that category.</p></div>`);
  }
}

/* ---------- actions ---------- */

function czSetCategory(itemId, catId, advance = false) {
  const it = findEntity(state, 'items', itemId);
  const to = catId === CZ_NONE ? null : catId;
  if (!it || (it.categoryId || null) === to) return;
  const wasUncat = czCatOf(it) === CZ_NONE;
  // When filing an uncategorized item from the keyboard, move the selection on to the next uncategorized one.
  let next = null;
  if (advance && wasUncat) {
    const un = czList().filter(i => czCatOf(i) === CZ_NONE);
    const k = un.findIndex(i => i.id === itemId);
    next = un[k + 1] || un[k - 1] || null;
  }
  const name = to ? ix().cat.get(to).name : 'Uncategorized';
  act(`Move "${it.name}" to ${name}`, s => { findEntity(s, 'items', itemId).categoryId = to; });
  if (next) select('items', next.id, { scroll: true });
}

function czAddCategory() {
  promptDialog({ title: 'New category', label: 'Category name', value: '', color: colorFor(String(Date.now())), okLabel: 'Add category' }).then(r => {
    if (!r || !r.value.trim()) return;
    act(`Add category "${r.value.trim()}"`, s => { s.categories.push({ id: uid('cat'), name: uniqueName(s.categories, r.value.trim()), color: r.color, description: '' }); });
    requestAnimationFrame(() => { const b = boardColsScroller(); b.scrollLeft = b.scrollWidth; });
  });
}
function czEditCategory(id) {
  const c = state.categories.find(x => x.id === id);
  if (!c) return;
  promptDialog({ title: 'Edit category', label: 'Category name', value: c.name, color: c.color, okLabel: 'Save' }).then(r => {
    if (!r || !r.value.trim()) return;
    act(`Edit category "${c.name}"`, s => { const x = s.categories.find(x => x.id === id); x.name = r.value.trim(); x.color = r.color; });
  });
}
async function czDeleteCategory(id) {
  const c = state.categories.find(x => x.id === id);
  if (!c) return;
  const n = state.items.filter(it => it.categoryId === id).length;
  if (n && !(await confirmDialog({ title: `Delete category “${c.name}”?`, html: `<p>${plural(n, 'item')} ${n === 1 ? 'uses' : 'use'} this category. ${n === 1 ? 'It' : 'They'} will become <b>Uncategorized</b> (nothing else is deleted).</p>`, okLabel: 'Delete category', danger: true }))) return;
  const token = act(`Delete category "${c.name}"`, s => { s.categories = s.categories.filter(x => x.id !== id); for (const it of s.items) if (it.categoryId === id) it.categoryId = null; });
  toast(`Deleted category "${c.name}".`, { action: { label: 'Undo', fn: () => undoStep(token) }, timeout: 7000 });
}

/* ---------- wiring ---------- */

function initCategorize() {
  const el = $('#board');
  el.addEventListener('click', e => {
    if (!czOn()) return;
    const b = e.target.closest('[data-cz-act]');
    if (!b) return;
    const a = b.dataset.czAct, cat = b.closest('.col')?.dataset.cz;
    if (a === 'add-cat') czAddCategory();
    else if (a === 'add-item') addEntity('items', null, { categoryId: cat === CZ_NONE ? null : cat });
    else if (a === 'edit') czEditCategory(cat);
    else if (a === 'delete') czDeleteCategory(cat);
  });
  el.addEventListener('dragover', e => {
    if (!czOn()) return;
    const body = e.target.closest('.col-body');
    if (!body) return;
    if (hasFiles(e)) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      clearDropMarks();
      const tile = e.target.closest('.tile');
      (tile || body).classList.add(tile ? 'drop-target' : 'file-over');
    }
  });
  el.addEventListener('drop', e => {
    if (!czOn()) return;
    const body = e.target.closest('.col-body');
    if (!body) return;
    e.preventDefault();
    clearDropMarks();
    const cat = body.dataset.cz;
    if (hasFiles(e)) {
      const tile = e.target.closest('.tile'), files = e.dataTransfer.files;
      if (tile && files.length === 1) setPictureFromFile('items', tile.dataset.id, files[0]);
      else createFromFiles('items', files, null, { categoryId: cat === CZ_NONE ? null : cat });
    }
  });

  // Moving items between categories: pointer drag & throw (js/fling.js).
  flingRegister({
    tile: '.tile[data-kind="items"]',
    when: czOn,
    item: t => ({ kind: 'items', id: t.dataset.id }),
    tileFor: it => $(`#board .tile[data-id="${CSS.escape(it.id)}"]`),
    zoneAt(x, y, d, under) {
      const body = under.closest('#board .col-body[data-cz]');
      return body && { el: body, cat: body.dataset.cz };
    },
    mark(z) { clearDropMarks(); z.el.classList.add('drop-end'); },
    unmark: () => clearDropMarks(),
    throwZone(d, v) {
      const from = d.tile.closest('.col-body');
      const zones = $$('#board .col-body[data-cz]').filter(b => b !== from).map(el => ({ el, cat: el.dataset.cz }));
      const loot = flingLootZone(d);
      if (loot) zones.push(loot);
      return flingAim(d, v, zones);
    },
    // Land where the item will appear: a category lists its items in project order, so find its future neighbour.
    dest(z, d) {
      const list = czList().filter(i => i.id === d.item.id || czCatOf(i) === z.cat);
      const k = list.findIndex(i => i.id === d.item.id);
      const next = list.slice(k + 1).find(i => $(`.tile[data-id="${CSS.escape(i.id)}"]`, z.el));
      return boardSlotDest(z.el, next ? next.id : null, d);
    },
    commit: (z, d) => czSetCategory(d.item.id, z.cat),
    popEl: (z, d) => $(`#board .tile[data-id="${CSS.escape(d.item.id)}"]`),
  });
}
