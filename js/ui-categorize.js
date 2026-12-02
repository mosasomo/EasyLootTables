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
  for (const it of czList()) if (czCatOf(it) !== CZ_NONE) byCat.get(czCatOf(it)).push(it);
  byCat.set(CZ_NONE, czPool());
  for (const it of state.items) total.set(czCatOf(it), total.get(czCatOf(it)) + 1);
  const parts = cols.map((c, i) => {
    const tiles = byCat.get(c.id);
    const q = !!ui.filters.q || (c.id === CZ_NONE && czViewFiltered());
    const real = c.id !== CZ_NONE;
    const key = real ? (i <= 9 ? i : null) : 0;
    const actions = real ? `
        <button class="icon-btn" data-cz-act="edit" title="Rename / recolor category">${icon('edit')}</button>
        <button class="icon-btn" data-cz-act="delete" title="Delete category (its items become Uncategorized)">${icon('trash')}</button>` : '';
    return `<section class="col ${real ? '' : 'unsorted'}" data-cz="${esc(c.id)}" style="--c:${esc(c.color || 'var(--muted)')};${real ? '' : poolStyle()}">${real ? '' : poolResizeHTML()}
      <header class="col-h">${key != null ? `<kbd class="cz-key" title="Hover an item and press ${key}${key ? '' : ' or X'} to move it here · drag the header to reorder">${key}</kbd>` : '<span class="swatch"></span>'}<span class="col-name" title="${esc(c.name)}${c.description ? '\n' + esc(c.description) : ''}">${esc(c.name)}</span>
        <span class="count">${q ? `${tiles.length}/${total.get(c.id)}` : tiles.length}</span>
        <span class="col-actions">${actions}${real ? '' : poolControlsHTML()}<button class="icon-btn" data-cz-act="add-item" title="Add an item to this category">${icon('plus')}</button></span></header>
      ${real ? '' : czAiBarHTML()}<div class="col-body" data-cz="${esc(c.id)}">${tiles.map(e => tileHTML('items', e)).join('')}${tiles.length ? '' : `<div class="col-empty">${q && total.get(c.id) ? 'No matches' : 'Drag items or drop pictures here'}</div>`}</div>
    </section>`;
  });
  renderBoardShell(el, parts[0], parts.slice(1).join('') + `<button class="add-col" data-cz-act="add-cat" title="Add a category">${icon('plus')}<span>Add category</span></button>`);
  $$('.col-body', el).forEach(b => { if (scroll[b.dataset.cz]) b.scrollTop = scroll[b.dataset.cz]; });
  if (!state.items.length) {
    el.insertAdjacentHTML('beforeend', `<div class="board-empty"><h2>No items yet</h2><p>Add items on the <b>Items</b> tab, or drop picture files onto a category column — each picture becomes an item in that category.</p></div>`);
  }
}

/* ---------- AI suggestions (js/ai-suggest.js) ---------- */

/** The suggestion to show for an item, or null: only for items that are still uncategorized, into a category
    that still exists, and only when the model is at least as sure as the Settings threshold. */
function czSuggestion(it) {
  const g = prefs.aiSuggest && ui.czSuggest && ui.czSuggest.get(it.id);
  return g && czCatOf(it) === CZ_NONE && ix().cat.has(g.catId) && g.p * 100 >= prefs.aiMinConf ? g : null;
}
function czShownSuggestions() { return state.items.map(it => [it, czSuggestion(it)]).filter(([, g]) => g); }

/* Sorting and filtering the Uncategorized pane by the suggestions (only while there are suggestions to go by). */
const CZ_VIEW_DEFAULT = { sort: 'order', show: 'all', min: 0 };
function czResetView() { ui.czView = { ...CZ_VIEW_DEFAULT }; }
function czViewOn() { return !!(prefs.aiSuggest && ui.czSuggest && !ui.czAiBusy); }
function czViewFiltered() { return czViewOn() && (ui.czView.show !== 'all' || ui.czView.min > 0); }

/** The uncategorized items as the pane shows them: search, then the suggestion filter and sort.
    includeId: also place this item (not uncategorized yet) as if it were, to find where a dropped tile lands. */
function czPool(includeId = null) {
  let list = czList().filter(i => czCatOf(i) === CZ_NONE || i.id === includeId);
  if (!czViewOn()) return list;
  const v = ui.czView;
  const sug = new Map(list.map(it => [it.id, czSuggestion(it)]));
  if (v.show === 'sugg') list = list.filter(it => sug.get(it.id));
  else if (v.show === 'none') list = list.filter(it => !sug.get(it.id));
  else if (v.show !== 'all' && ix().cat.has(v.show)) list = list.filter(it => sug.get(it.id)?.catId === v.show);
  if (v.min > 0) list = list.filter(it => sug.get(it.id) && sug.get(it.id).p * 100 >= v.min);
  if (v.sort === 'order') return list;
  const catRank = new Map(state.categories.map((c, k) => [c.id, k]));
  const pos = new Map(list.map((it, k) => [it.id, k])); // ties keep project order
  const key = it => {
    const g = sug.get(it.id);
    if (!g) return [1, 0, 0]; // no suggestion: last
    if (v.sort === 'sure') return [0, 0, -g.p];
    if (v.sort === 'unsure') return [0, 0, g.p];
    return [0, catRank.get(g.catId), -g.p]; // 'cat': grouped by suggested category, surest first
  };
  return list.map(it => [it, key(it)]).sort(([a, x], [b, y]) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2] || pos.get(a.id) - pos.get(b.id)).map(([it]) => it);
}

function czViewHTML() {
  if (!czViewOn()) return '';
  const v = ui.czView, opt = (val, label, cur) => `<option value="${esc(val)}" ${String(cur) === String(val) ? 'selected' : ''}>${esc(label)}</option>`;
  const counts = new Map();
  for (const [, g] of czShownSuggestions()) counts.set(g.catId, (counts.get(g.catId) || 0) + 1);
  const mins = [0, 60, 70, 80, 90, 95].filter(x => !x || x > prefs.aiMinConf);
  return `<div class="cz-view">
    <select class="sel sm ${v.sort !== 'order' ? 'on' : ''}" data-cz-view="sort" title="Sort: project order, surest guesses first, least sure first, or grouped by suggested category" aria-label="Sort">
      ${opt('order', 'In order', v.sort)}${opt('sure', 'Surest', v.sort)}${opt('unsure', 'Least sure', v.sort)}${opt('cat', 'By category', v.sort)}</select>
    <select class="sel sm ${v.show !== 'all' ? 'on' : ''}" data-cz-view="show" title="Show: all items, only those with a suggestion, only those without, or only those suggested for one category" aria-label="Show">
      ${opt('all', 'All', v.show)}${opt('sugg', 'Suggested', v.show)}${opt('none', 'No guess', v.show)}
      ${state.categories.filter(c => counts.get(c.id) || c.id === v.show).map(c => opt(c.id, `→ ${c.name} (${counts.get(c.id) || 0})`, v.show)).join('')}</select>
    <select class="sel sm ${v.min ? 'on' : ''}" data-cz-view="min" title="Show only suggestions the AI is at least this sure about" aria-label="Minimum confidence">
      ${mins.map(x => opt(x, x ? `≥${x}%` : 'Any %', v.min)).join('')}</select>
  </div>`;
}

function czAiBarHTML() {
  if (!prefs.aiSuggest || !state.categories.length) return '';
  const n = ui.czAiBusy ? 0 : czAcceptList().length;
  const sel = czAcceptSelected(), filtered = czViewFiltered();
  const [label, what] = sel ? ['Accept selected', 'selected '] : filtered ? ['Accept shown', 'shown '] : ['Accept all', ''];
  return `<div class="cz-ai">
    <button class="btn sm" data-cz-act="suggest" ${ui.czAiBusy ? 'disabled' : ''} title="Let an AI model that runs in this browser guess a category for each uncategorized item. Nothing is moved until you accept.">${icon('spark')}<span class="cz-ai-label">${esc(ui.czAiBusy || (ui.czSuggest ? 'Suggest' : 'Suggest categories'))}</span></button>
    ${n ? `<button class="btn sm primary" data-cz-act="accept-all" title="File every ${what}suggested item into its suggested category (one undo step)">${label} (${n})</button>` : ''}
    ${ui.czSuggest && !ui.czAiBusy ? `<button class="icon-btn" data-cz-act="clear-sugg" title="Hide the suggestions">${icon('x')}</button>` : ''}
  </div>${czViewHTML()}`;
}
function czAiLabel(text) {
  ui.czAiBusy = text;
  const l = $('#board .cz-ai-label');
  if (l) l.textContent = text;
}

async function czRunSuggest() {
  if (ui.czAiBusy) return;
  const open = state.items.filter(it => czCatOf(it) === CZ_NONE).length;
  if (!open) { toast('Every item already has a category.', { timeout: 2500 }); return; }
  if (state.categories.length < 2) { toast('Add at least two categories for the AI to choose between.', { timeout: 4000 }); return; }
  if (prefs.aiConsent !== aiModel().id) {
    const key = await czPickModel();
    if (!key) return;
    setPref('aiModel', key);
    setPref('aiConsent', AI_MODELS[key].id);
  }
  const m = aiModel();
  czAiLabel('Loading AI…');
  renderBoard();
  // Work on a copy of the project as it is now: the user can keep editing (or switch projects) while the AI runs.
  const projectId = state.id;
  const snap = JSON.parse(JSON.stringify({ items: state.items, categories: state.categories }));
  try {
    await aiLoad(m, p => czAiLabel(`Downloading ${Math.round(p * 100)}%`));
    czAiLabel('Thinking…');
    const result = await aiSuggest(snap, m, (d, t) => czAiLabel(`Thinking ${d}/${t}`));
    ui.czAiBusy = null;
    if (!state || state.id !== projectId) return; // another project was opened meanwhile
    ui.czSuggest = result;
    const n = czShownSuggestions().length;
    toast(n ? `Suggested a category for ${plural(n, 'item')}. Click a suggestion on a tile to accept it.`
      : 'The AI was not sure about any item. Try lowering the confidence in Settings, or add descriptions to your categories.', { type: n ? 'ok' : '', timeout: 5000 });
  } catch (err) {
    console.error(err);
    if (_aiPipeModel === m.id && _aiPipe) toast('The AI suggestions failed. See the browser console for details.', { type: 'error', timeout: 6000 });
    else toast('Could not load the AI model. Check your internet connection and try again.', { type: 'error', timeout: 6000 });
  } finally {
    ui.czAiBusy = null;
    renderBoard();
  }
}

/** The selected items that have a suggestion, while several items are selected (Ctrl / Shift+click); else null. */
function czAcceptSelected() {
  if (ui.selected?.kind !== 'items') return null;
  const ids = selIds();
  if (ids.length < 2) return null;
  const list = ids.map(id => findEntity(state, 'items', id)).filter(Boolean).map(it => [it, czSuggestion(it)]).filter(([, g]) => g);
  return list.length ? list : null;
}
/** Before the first download: let the user pick which model to use (and download). Resolves to its key, or null. */
function czPickModel() {
  return new Promise(resolve => {
    const btn = ([k, m]) => `<button class="btn ${k === prefs.aiModel ? 'primary' : ''}" data-model="${k}">${icon('download')}${esc(m.label)} · ${m.mb} MB</button>`;
    openModal({
      title: 'Download an AI model?', cls: 'small',
      body: `<p>Suggestions use an AI model that runs <b>in this browser</b>. It downloads once from jsDelivr and Hugging Face; your browser keeps a copy.</p>
        <p><b>Fast</b> is smaller and quicker. <b>Accurate</b> makes better guesses.</p>
        <p class="muted small">Your items never leave this computer. You can change the model later in Settings.</p>`,
      footer: `<span class="spacer"></span><button class="btn" data-close>Cancel</button>${Object.entries(AI_MODELS).map(btn).join('')}`,
      onClick: (e, api) => { const b = e.target.closest('[data-model]'); if (b) api.close(b.dataset.model); },
      onClose: r => resolve(r || null),
    });
  });
}

/** What Accept all files: the selected items while several with suggestions are selected, else every suggestion,
    or only the shown ones while the pane is filtered. */
function czAcceptList() {
  const sel = czAcceptSelected();
  if (sel) return sel;
  if (!czViewFiltered() && !ui.filters.q) return czShownSuggestions();
  return czPool().map(it => [it, czSuggestion(it)]).filter(([, g]) => g);
}
function czAcceptAll() {
  const fromSel = !!czAcceptSelected();
  const list = czAcceptList();
  if (!list.length) return;
  if (fromSel) clearMulti(); // the selected items are filed: back to accepting all
  // Showing one suggested category: once all of it is filed, nothing would be left to show; go back to everything.
  if (ui.czView.show !== 'all' && ui.czView.show !== 'none' && ui.czView.show !== 'sugg') ui.czView.show = 'all';
  const token = act(`Accept ${plural(list.length, 'suggestion')}`, s => { for (const [it, g] of list) findEntity(s, 'items', it.id).categoryId = g.catId; });
  toast(`Filed ${plural(list.length, 'item')}.`, { action: { label: 'Undo', fn: () => undoStep(token) }, timeout: 7000 });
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
    const un = czPool();
    const k = un.findIndex(i => i.id === itemId);
    next = un[k + 1] || un[k - 1] || null;
  }
  const name = to ? ix().cat.get(to).name : 'Uncategorized';
  act(`Move "${it.name}" to ${name}`, s => { findEntity(s, 'items', itemId).categoryId = to; });
  if (next) select('items', next.id, { scroll: true });
}

/** File several items at once (one undo step). */
function czSetCategoryMany(ids, catId) {
  if (ids.length === 1) { czSetCategory(ids[0], catId); return; }
  const to = catId === CZ_NONE ? null : catId;
  const its = ids.map(id => findEntity(state, 'items', id)).filter(it => it && (it.categoryId || null) !== to);
  if (!its.length) return;
  const what = its.length === 1 ? `"${its[0].name}"` : plural(its.length, 'item');
  act(`Move ${what} to ${to ? ix().cat.get(to).name : 'Uncategorized'}`, s => { for (const it of its) findEntity(s, 'items', it.id).categoryId = to; });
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
  promptDialog({ title: 'Edit category', label: 'Category name', value: c.name, color: c.color, colorOwner: 'cat:' + id, okLabel: 'Save' }).then(r => {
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
    else if (a === 'suggest') czRunSuggest();
    else if (a === 'accept-all') czAcceptAll();
    else if (a === 'clear-sugg') { ui.czSuggest = null; czResetView(); renderBoard(); }
    else if (a === 'accept') {
      e.stopPropagation();
      const id = b.closest('.tile')?.dataset.id, it = id && findEntity(state, 'items', id), g = it && czSuggestion(it);
      if (g) czSetCategory(id, g.catId);
    }
  });
  el.addEventListener('change', e => {
    const s = czOn() && e.target.closest('[data-cz-view]');
    if (!s) return;
    const k = s.dataset.czView;
    ui.czView[k] = k === 'min' ? +s.value : s.value;
    renderBoard();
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
    group: it => groupFor('items', it.id), // dragging a selected tile moves the whole selection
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
    // Land where the item will appear: a category lists its items in project order (the Uncategorized pane in its
    // sorted order), so find its future neighbour.
    dest(z, d) {
      const list = z.cat === CZ_NONE ? czPool(d.item.id) : czList().filter(i => i.id === d.item.id || czCatOf(i) === z.cat);
      const k = list.findIndex(i => i.id === d.item.id);
      const next = list.slice(k + 1).find(i => $(`.tile[data-id="${CSS.escape(i.id)}"]`, z.el));
      return boardSlotDest(z.el, next ? next.id : null, d);
    },
    commit: (z, d) => czSetCategoryMany(d.group, z.cat),
    popEl: (z, d) => $(`#board .tile[data-id="${CSS.escape(d.item.id)}"]`),
  });
}
