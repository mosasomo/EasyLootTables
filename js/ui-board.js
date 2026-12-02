'use strict';
/* Filter bar, tier-list board (columns of tiles, drag & drop) and the Balance overview tab. */

/* ---------- filters ---------- */

const RARITY_PRESETS = [
  { v: 'any', label: 'Any rarity', min: 0, max: null },
  ...RARITY_BANDS.map(b => ({ v: b.name, label: `${b.name} (${bandRangeText(b)})`, min: b.name === 'Legendary' ? 0.0001 : b.min, max: b.max })),
  { v: 'never', label: 'Never (weight 0)', min: 0, max: 0 },
];
function filtersActive() {
  const f = ui.filters;
  return !!(f.q || f.source || f.cats.size || f.wMin > 0 || f.wMax != null);
}
function resetFilters(doRender = true) {
  ui.filters = { cats: new Set(), q: '', source: '', wMin: 0, wMax: null };
  if (doRender) { renderFilterbar(); render(); }
}
function rarityFilterActive() { return ui.filters.wMin > 0 || ui.filters.wMax != null; }

function filteredList(kind) {
  const f = ui.filters, q = normName(f.q);
  let list = state[kind];
  if (q) list = list.filter(e => normName(e.name).includes(q));
  if (kind === 'items') {
    if (f.cats.size) list = list.filter(e => f.cats.has(e.categoryId || 'none'));
    const srcs = sourcesForFilter(state, f.source);
    if (srcs || rarityFilterActive()) {
      const ok = new Set();
      for (const src of srcs || allSources(state)) for (const en of src.loot) {
        const w = Number(en.weight) || 0;
        if (w >= f.wMin && (f.wMax == null || w <= f.wMax)) ok.add(en.itemId);
      }
      list = list.filter(e => ok.has(e.id));
    }
  } else if (SOURCE_KINDS.includes(kind) && f.source) {
    if (f.source.startsWith('biome:')) { const b = f.source.slice(6); list = list.filter(e => e.biomeIds.includes(b)); }
    else { const id = f.source.slice(f.source.indexOf(':') + 1); list = list.filter(e => e.id === id); }
  } else if (kind === 'biomes' && f.source) {
    if (f.source.startsWith('biome:')) list = list.filter(e => e.id === f.source.slice(6));
    else { const src = (sourcesForFilter(state, f.source) || [])[0]; list = src ? list.filter(e => src.biomeIds.includes(e.id)) : list; }
  }
  return list;
}

function renderFilterbar() {
  const el = $('#filterbar');
  if (!state) return;
  const t = ui.tab;
  if (t === 'crafting' || t === 'settings') { el.innerHTML = ''; return; }
  if (t === 'categorize') {
    el.innerHTML = `<div class="fb-row">
      <label class="search">${icon('search')}<input id="search" type="search" placeholder="Search items…" value="${esc(ui.filters.q)}" data-fk="search" aria-label="Search by name"><kbd>/</kbd></label>
      <span id="fCount" class="muted small"></span>
      <div id="tabBinds" class="tab-binds" aria-label="Number keys"></div>
      <span class="spacer"></span>
      <button class="btn" data-action="categories" title="Edit names, colors and descriptions of all categories">${icon('tag')}Edit descriptions</button>
      <button class="btn primary" data-action="add-category">${icon('plus')}Add category</button></div>`;
    renderFilterbarDynamic();
    return;
  }
  const what = t === 'balance' ? 'loot tables' : KIND_PLURAL[t].toLowerCase();
  let html = `<div class="fb-row">
    <label class="search">${icon('search')}<input id="search" type="search" placeholder="Search ${what}…" value="${esc(ui.filters.q)}" data-fk="search" aria-label="Search by name"><kbd>/</kbd></label>`;
  if (t !== 'balance') {
    html += `<select id="fSource" class="sel" aria-label="Filter by source"></select>`;
    if (t === 'items') {
      html += `<span class="fgroup" title="Only show items that appear with a weight in this range (in the selected source, or in any source)">
        <select id="fRarity" class="sel" aria-label="Filter by rarity">${RARITY_PRESETS.map(p => `<option value="${p.v}">${esc(p.label)}</option>`).join('')}<option value="custom">Custom weight range</option></select>
        <input id="fWMin" class="num" type="number" min="0" step="any" aria-label="Minimum weight" placeholder="min">–<input id="fWMax" class="num" type="number" min="0" step="any" aria-label="Maximum weight" placeholder="max"></span>`;
    }
  } else {
    html += `<label class="check"><input type="checkbox" id="fOnlyProblems" ${ui.balanceOnlyProblems ? 'checked' : ''}> Only tables that need attention</label>`;
  }
  html += `<button class="btn ghost" id="fReset">${icon('x')}Reset filters</button><span id="fCount" class="muted small"></span>`;
  if (t !== 'balance') html += `<div id="tabBinds" class="tab-binds" aria-label="Number keys"></div>`;
  html += `<span class="spacer"></span>`;
  if (t !== 'balance') {
    html += `<button class="btn primary" data-action="add">${icon('plus')}Add ${KIND_LABEL[t].toLowerCase()}</button>
      <button class="btn" data-action="add-images" title="Pick several pictures; one ${KIND_LABEL[t].toLowerCase()} is created per picture, named after the file">${icon('image')}From pictures…</button>`;
  }
  html += `</div>`;
  if (t === 'items') html += `<div class="fb-row chips" id="fCats" aria-label="Filter by category"></div>`;
  el.innerHTML = html;
  renderFilterbarDynamic();
}

function renderFilterbarDynamic() {
  if (!state) return;
  const t = ui.tab, f = ui.filters;
  const src = $('#fSource');
  if (src) {
    const opt = (v, l) => `<option value="${esc(v)}">${esc(l)}</option>`;
    let h;
    if (t === 'items') {
      h = opt('', 'All sources');
      if (state.biomes.length) h += `<optgroup label="In biome">${state.biomes.map(b => opt('biome:' + b.id, b.name)).join('')}</optgroup>`;
      if (state.structures.length) h += `<optgroup label="Dropped by structure">${state.structures.map(x => opt('structures:' + x.id, x.name)).join('')}</optgroup>`;
      if (state.mobs.length) h += `<optgroup label="Dropped by mob">${state.mobs.map(x => opt('mobs:' + x.id, x.name)).join('')}</optgroup>`;
    } else if (t === 'biomes') {
      h = opt('', 'All biomes');
      if (state.structures.length) h += `<optgroup label="Containing structure">${state.structures.map(x => opt('structures:' + x.id, x.name)).join('')}</optgroup>`;
      if (state.mobs.length) h += `<optgroup label="Containing mob">${state.mobs.map(x => opt('mobs:' + x.id, x.name)).join('')}</optgroup>`;
    } else {
      h = opt('', 'All biomes') + state.biomes.map(b => opt('biome:' + b.id, 'In ' + b.name)).join('');
    }
    src.innerHTML = h;
    src.value = [...src.options].some(o => o.value === f.source) ? f.source : '';
    src.classList.toggle('on', !!src.value);
  }
  const rs = $('#fRarity');
  if (rs) {
    const p = RARITY_PRESETS.find(p => p.min === f.wMin && p.max === f.wMax);
    rs.value = p ? p.v : 'custom';
    rs.classList.toggle('on', rarityFilterActive());
    const mi = $('#fWMin'), ma = $('#fWMax');
    if (document.activeElement !== mi) mi.value = f.wMin > 0 ? f.wMin : '';
    if (document.activeElement !== ma) ma.value = f.wMax == null ? '' : f.wMax;
  }
  const cats = $('#fCats');
  if (cats) {
    const n = id => state.items.filter(i => (i.categoryId || 'none') === id).length;
    cats.innerHTML = `<span class="muted small">Categories:</span>` +
      [...state.categories.map(c => [c.id, c.name, c.color]), ['none', 'Uncategorized', '#8f9bab']].map(([id, name, color]) =>
        `<button class="chip ${f.cats.has(id) ? 'on' : ''}" data-cat="${esc(id)}" style="--c:${esc(color)}" aria-pressed="${f.cats.has(id)}"><span class="dot"></span>${esc(name)} <span class="muted">${n(id)}</span></button>`).join('') +
      `<button class="chip ghost" data-action="categories" title="Add, rename, recolor and describe categories">${icon('tag')}Edit categories</button>`;
  }
  const cnt = $('#fCount');
  if (cnt) {
    if (t === 'balance') cnt.textContent = '';
    else if (t === 'categorize') { const shown = czList().length; cnt.textContent = ui.filters.q ? `Showing ${shown} of ${state.items.length}` : ''; }
    else { const shown = filteredList(t).length, total = state[t].length; cnt.textContent = filtersActive() ? `Showing ${shown} of ${total}` : ''; }
    const n = t !== 'balance' ? selIds().length : 0;
    if (n > 1) cnt.textContent += `${cnt.textContent ? ' · ' : ''}${n} selected (Esc to clear)`;
  }
  const rb = $('#fReset');
  if (rb) rb.disabled = !filtersActive();
  renderTabBinds();
}

function initFilterbar() {
  const el = $('#filterbar');
  const applyRender = () => { renderFilterbarDynamic(); renderBoard(); };
  el.addEventListener('input', e => {
    const id = e.target.id;
    if (id === 'search') { ui.filters.q = e.target.value; applyRender(); }
    else if (id === 'fWMin') { const v = parseFloat(e.target.value); ui.filters.wMin = isFinite(v) && v > 0 ? v : 0; applyRender(); }
    else if (id === 'fWMax') { const v = parseFloat(e.target.value); ui.filters.wMax = isFinite(v) && v >= 0 ? v : null; applyRender(); }
  });
  el.addEventListener('change', e => {
    const id = e.target.id;
    if (id === 'fSource') { ui.filters.source = e.target.value; applyRender(); }
    else if (id === 'fRarity') {
      const p = RARITY_PRESETS.find(p => p.v === e.target.value);
      if (p) { ui.filters.wMin = p.min; ui.filters.wMax = p.max; }
      else { $('#fWMin').focus(); }
      applyRender();
    } else if (id === 'fOnlyProblems') { ui.balanceOnlyProblems = e.target.checked; renderBoard(); }
  });
  el.addEventListener('click', e => {
    const bind = e.target.closest('[data-bind]');
    if (bind) { fileSelectionToBind(+bind.dataset.bind); return; }
    const chip = e.target.closest('[data-cat]');
    if (chip) {
      const c = chip.dataset.cat;
      ui.filters.cats.has(c) ? ui.filters.cats.delete(c) : ui.filters.cats.add(c);
      applyRender();
      return;
    }
    if (e.target.closest('#fReset')) { resetFilters(); return; }
    const b = e.target.closest('[data-action]');
    if (!b) return;
    if (b.dataset.action === 'add') addEntity(ui.tab, null);
    else if (b.dataset.action === 'add-images') pickFiles(true, files => createFromFiles(ui.tab, files, null));
    else if (b.dataset.action === 'categories') openCategoriesDialog();
    else if (b.dataset.action === 'add-category') czAddCategory();
  });
}

/* ---------- board ---------- */

function tileHTML(kind, e) {
  const sel = isSelected(e.id);
  const url = imgUrl(e.imageId);
  const pic = url ? `<img src="${url}" alt="" draggable="false" loading="lazy">` : `<span class="ini" style="--h:${hueFor(e.name)}">${esc(initials(e.name))}</span>`;
  let badges = '', sub = '';
  if (kind === 'items') {
    const c = ix().cat.get(e.categoryId);
    const uses = (ix().usage.get(e.id) || []).length;
    badges = `<span class="cat-dot" style="--c:${esc(c ? c.color : '#8f9bab')}" title="${esc(c ? c.name : 'Uncategorized')}"></span>`;
    if (!uses) badges += `<span class="badge muted" title="Not in any loot table">0</span>`;
    sub = `${esc(c ? c.name : 'Uncategorized')} · in ${plural(new Set((ix().usage.get(e.id) || []).map(u => u.source.id)).size, 'table')}`;
    const g = ui.tab === 'categorize' && czSuggestion(e);
    if (g) {
      const gc = ix().cat.get(g.catId), pct = Math.round(g.p * 100);
      sub += `\nAI suggests: ${gc.name} (${pct}% sure)`;
      badges += `<button class="sugg" data-cz-act="accept" style="--c:${esc(gc.color)}" title="AI suggests ${esc(gc.name)} (${pct}% sure). Click to accept.">${esc(gc.name)}</button>`;
    }
  } else if (SOURCE_KINDS.includes(kind)) {
    const b = computeBalance(e, ix());
    badges = b.problemCount ? `<span class="badge ${b.level}" title="${esc(b.warnings.filter(w => w.level !== 'info').map(w => w.msg).join('\n'))}">${icon('alert')}</span>` : '';
    sub = `${plural(e.loot.length, 'entry', 'entries')}${b.problemCount ? ' · needs attention' : ''}`;
  } else if (kind === 'biomes') {
    const n = sourcesInBiome(state, e.id).length;
    sub = plural(n, 'source');
  }
  return `<div class="tile ${sel ? 'is-sel' : ''}" draggable="false" data-id="${esc(e.id)}" data-kind="${kind}" tabindex="0" role="button" aria-pressed="${sel}" title="${esc(e.name)}\n${esc(sub)}">
    <div class="pic">${pic}</div><div class="tname">${esc(e.name)}</div>${badges}</div>`;
}

function renderBoard() {
  const el = $('#board');
  if (!state) return;
  renderFilterbarDynamic();
  if (ui.tab === 'balance') { el.className = 'board balance-view'; el.innerHTML = balanceViewHTML(); return; }
  if (ui.tab === 'crafting') { el.className = 'board craft-view'; renderCrafting(el); return; }
  if (ui.tab === 'categorize') { el.className = 'board'; renderCategorize(el); return; }
  if (ui.tab === 'settings') { el.className = 'board settings-view'; renderSettings(el); return; }
  el.className = 'board';
  const scroll = {};
  $$('.col-body', el).forEach(b => { scroll[b.dataset.col] = b.scrollTop; });
  const kind = ui.tab;
  const list = filteredList(kind);
  const cols = [{ id: null, name: 'Unsorted', color: '' }, ...state.columns[kind]];
  const known = new Set(state.columns[kind].map(c => c.id));
  const byCol = new Map(cols.map(c => [c.id, []]));
  for (const e of list) byCol.get(known.has(e.columnId) ? e.columnId : null).push(e);
  const totalBy = new Map(cols.map(c => [c.id, 0]));
  for (const e of state[kind]) totalBy.set(known.has(e.columnId) ? e.columnId : null, totalBy.get(known.has(e.columnId) ? e.columnId : null) + 1);
  const parts = cols.map((c, i) => {
    const tiles = byCol.get(c.id);
    const cid = c.id || '';
    const count = filtersActive() ? `${tiles.length}/${totalBy.get(c.id)}` : tiles.length;
    const actions = c.id ? `
        <button class="icon-btn" data-action="col-edit" title="Rename / recolor column">${icon('edit')}</button>
        <button class="icon-btn" data-action="col-delete" title="Delete column (its tiles move to Unsorted)">${icon('trash')}</button>` : '';
    return `<section class="col ${c.id ? '' : 'unsorted'}" data-col="${esc(cid)}" style="--c:${esc(c.color || 'var(--muted)')};${c.id ? '' : poolStyle()}">${c.id ? '' : poolResizeHTML()}
      <header class="col-h">${i <= 9 ? `<kbd class="cz-key" title="Hover a tile and press ${i}${i ? '' : ' or X'} to move it here">${i}</kbd>` : '<span class="swatch"></span>'}<span class="col-name" title="${esc(c.name)}">${esc(c.name)}</span><span class="count">${count}</span>
        <span class="col-actions">${actions}${c.id ? '' : poolControlsHTML()}<button class="icon-btn" data-action="add-in-col" title="Add ${KIND_LABEL[kind].toLowerCase()} to this column">${icon('plus')}</button></span></header>
      <div class="col-body" data-col="${esc(cid)}">${tiles.map(e => tileHTML(kind, e)).join('')}${tiles.length ? '' : `<div class="col-empty">${filtersActive() && totalBy.get(c.id) ? 'No matches' : 'Drag tiles or drop pictures here'}</div>`}</div>
    </section>`;
  });
  renderBoardShell(el, parts[0], parts.slice(1).join('') + `<button class="add-col" data-action="add-column" title="Add a column to this board">${icon('plus')}<span>Add column</span></button>`);
  $$('.col-body', el).forEach(b => { if (scroll[b.dataset.col]) b.scrollTop = scroll[b.dataset.col]; });
  if (!state[kind].length) {
    el.insertAdjacentHTML('beforeend', `<div class="board-empty"><h2>No ${KIND_PLURAL[kind].toLowerCase()} yet</h2><p>Click <b>Add ${KIND_LABEL[kind].toLowerCase()}</b>, or drop picture files onto a column — each picture becomes a ${KIND_LABEL[kind].toLowerCase()} named after the file.</p></div>`);
  }
}

function balanceViewHTML() {
  const q = normName(ui.filters.q);
  let rows = SOURCE_KINDS.flatMap(k => state[k].map(src => ({ kind: k, src, b: computeBalance(src, ix()) })));
  const totalTables = rows.length;
  if (q) rows = rows.filter(r => normName(r.src.name).includes(q));
  if (ui.balanceOnlyProblems) rows = rows.filter(r => r.b.problemCount);
  rows.sort((a, b) => b.b.problemCount - a.b.problemCount || a.src.name.localeCompare(b.src.name));
  const problems = SOURCE_KINDS.flatMap(k => state[k]).filter(s => computeBalance(s, ix()).problemCount).length;
  const head = `<div class="bal-summary">
    <div class="stat"><b>${totalTables}</b><span>loot tables</span></div>
    <div class="stat ${problems ? 'warn' : 'ok'}"><b>${problems}</b><span>need attention</span></div>
    <div class="stat"><b>${allSources(state).reduce((a, s) => a + s.loot.length, 0)}</b><span>loot entries</span></div>
    <div class="stat"><b>${state.items.filter(i => !ix().usage.has(i.id)).length}</b><span>items not in any table</span></div>
    <p class="muted small">Click a row to open and edit that loot table on the right. Chance = weight ÷ total weight of the table.</p></div>`;
  if (!rows.length) return head + `<div class="board-empty"><h2>${totalTables ? 'Nothing matches' : 'No loot tables yet'}</h2><p>${totalTables ? 'Try clearing the filters.' : 'Add a structure or a mob — each one owns a loot table.'}</p></div>`;
  return head + `<div class="table-wrap"><table class="grid bal-table">
    <thead><tr><th>Loot source</th><th>Type</th><th>Biomes</th><th class="r">Entries</th><th class="r">Total weight</th><th>Most likely drop</th><th>Status</th></tr></thead>
    <tbody>${rows.map(({ kind, src, b }) => {
      const top = [...b.rows].sort((x, y) => y.pct - x.pct)[0];
      const sel = ui.selected && ui.selected.id === src.id;
      const biomes = src.biomeIds.map(id => ix().byId.biomes.get(id)?.name).filter(Boolean).join(', ');
      const warn = b.warnings.filter(w => w.level !== 'info');
      return `<tr class="${sel ? 'is-sel' : ''}" data-select-kind="${kind}" data-select-id="${esc(src.id)}" tabindex="0">
        <td><span class="cell-ent">${miniPic(src)}${esc(src.name)}</span></td><td>${KIND_LABEL[kind]}</td><td class="muted">${esc(biomes) || '—'}</td>
        <td class="r">${b.rows.length}</td><td class="r">${fmtNum(b.total)}</td>
        <td>${top && top.item ? `${esc(top.item.name)} <span class="muted">${fmtPct(top.pct)}</span>` : '—'}</td>
        <td>${warn.length ? `<ul class="warn-list compact">${warn.map(w => `<li class="${w.level}">${icon('alert')}${esc(w.msg)}</li>`).join('')}</ul>` : `<span class="ok-text">${icon('check')}Looks fine</span>`}</td></tr>`;
    }).join('')}</tbody></table></div>`;
}
function miniPic(e, cls = '') {
  const u = imgUrl(e.imageId);
  return `<span class="mini ${cls}">${u ? `<img src="${u}" alt="">` : `<span class="ini" style="--h:${hueFor(e.name)}">${esc(initials(e.name))}</span>`}</span>`;
}

/* ---------- board actions ---------- */

function addEntity(kind, columnId, extra = null) {
  let id;
  const f = ui.filters;
  act(`Add ${KIND_LABEL[kind].toLowerCase()}`, s => {
    const opts = { columnId };
    if (kind === 'items' && f.cats.size === 1 && !f.cats.has('none')) opts.categoryId = [...f.cats][0];
    if (extra) Object.assign(opts, extra);
    if (SOURCE_KINDS.includes(kind) && f.source.startsWith('biome:')) opts.biomeIds = [f.source.slice(6)];
    const e = newEntity(s, kind, opts);
    s[kind].push(e);
    id = e.id;
  }, { render: false });
  if ((ui.tab === 'categorize' ? czList() : filteredList(kind)).every(e => e.id !== id)) { ui.filters.q = ''; renderFilterbar(); }
  ui.selected = { kind, id };
  render();
  requestAnimationFrame(() => {
    const t = $(`.tile[data-id="${CSS.escape(id)}"]`);
    if (t) t.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const n = $('#panel [data-f="name"]');
    if (n) { n.focus(); n.select(); }
  });
}

async function createFromFiles(kind, files, columnId, extra = null) {
  const imgs = [...files].filter(f => /^image\//.test(f.type));
  if (!imgs.length) { toast('Only picture files can be dropped here.', { type: 'warn' }); return; }
  const made = [];
  for (const f of imgs) {
    try { made.push({ name: nameFromFile(f.name), imageId: await addImageFromFile(f) }); }
    catch (e) { toast(e.message, { type: 'error' }); }
  }
  if (!made.length) return;
  const f = ui.filters;
  let lastId;
  act(`Add ${plural(made.length, KIND_LABEL[kind].toLowerCase())} from pictures`, s => {
    for (const m of made) {
      const opts = { name: uniqueName(s[kind], m.name), imageId: m.imageId, columnId };
      if (kind === 'items' && f.cats.size === 1 && !f.cats.has('none')) opts.categoryId = [...f.cats][0];
      if (SOURCE_KINDS.includes(kind) && f.source.startsWith('biome:')) opts.biomeIds = [f.source.slice(6)];
      if (extra) Object.assign(opts, extra);
      const e = newEntity(s, kind, opts);
      s[kind].push(e);
      lastId = e.id;
    }
  });
  if (made.length === 1) select(kind, lastId);
  toast(`Created ${plural(made.length, KIND_LABEL[kind].toLowerCase())} from pictures.`, { type: 'ok' });
}

async function setPictureFromFile(kind, id, file) {
  try {
    const imageId = await addImageFromFile(file);
    const e = findEntity(state, kind, id);
    if (!e) return;
    act(`Change picture of "${e.name}"`, s => { findEntity(s, kind, id).imageId = imageId; });
  } catch (err) { toast(err.message, { type: 'error' }); }
}

function pickFiles(multiple, cb, accept = 'image/*') {
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = accept; inp.multiple = multiple;
  inp.onchange = () => { if (inp.files.length) cb(inp.files); };
  inp.click();
}

function addColumn(kind) {
  promptDialog({ title: 'New column', label: 'Column name', value: '', color: colorFor(String(Date.now())), okLabel: 'Add column' }).then(r => {
    if (!r || !r.value.trim()) return;
    act(`Add column "${r.value.trim()}"`, s => { s.columns[kind].push({ id: uid('col'), name: r.value.trim(), color: r.color }); });
    requestAnimationFrame(() => { const b = boardColsScroller(); b.scrollLeft = b.scrollWidth; });
  });
}
function editColumn(kind, colId) {
  const c = state.columns[kind].find(x => x.id === colId);
  if (!c) return;
  promptDialog({ title: 'Edit column', label: 'Column name', value: c.name, color: c.color, colorOwner: 'col:' + colId, okLabel: 'Save' }).then(r => {
    if (!r || !r.value.trim()) return;
    act(`Edit column "${c.name}"`, s => { const x = s.columns[kind].find(x => x.id === colId); x.name = r.value.trim(); x.color = r.color; });
  });
}
function deleteColumn(kind, colId) {
  const c = state.columns[kind].find(x => x.id === colId);
  if (!c) return;
  const n = state[kind].filter(e => e.columnId === colId).length;
  const token = act(`Delete column "${c.name}"`, s => {
    s.columns[kind] = s.columns[kind].filter(x => x.id !== colId);
    for (const e of s[kind]) if (e.columnId === colId) e.columnId = null;
  });
  toast(`Deleted column "${c.name}"${n ? ` — ${plural(n, 'tile')} moved to Unsorted` : ''}.`, { action: { label: 'Undo', fn: () => undoStep(token) }, timeout: 7000 });
}

/* ---------- drag & drop ---------- */

let drag = null; // { kind, id }
function clearDropMarks() {
  $$('.drop-before').forEach(n => n.classList.remove('drop-before'));
  $$('.drop-end, .file-over, .drop-target').forEach(n => n.classList.remove('drop-end', 'file-over', 'drop-target'));
}
function hasFiles(e) { return !!e.dataTransfer && [...e.dataTransfer.types].includes('Files'); }
/* The dragged tile is usually re-rendered (detached) by the time 'dragend' fires, so that event never reaches
   our listeners. Clear drag state after every drop instead (capture phase, deferred until handlers have run). */
function endDrag() { drag = null; clearDropMarks(); $$('.dragging').forEach(n => n.classList.remove('dragging')); }
document.addEventListener('drop', () => setTimeout(endDrag, 0), true);
document.addEventListener('dragend', endDrag, true);
document.addEventListener('dragover', e => { if (hasFiles(e)) drag = null; }, true);
function dropBeforeTile(body, e, skipIds) {
  const skip = new Set([].concat(skipIds));
  for (const t of $$('.tile', body)) {
    if (skip.has(t.dataset.id)) continue;
    const r = t.getBoundingClientRect();
    if (e.clientY < r.top || (e.clientY <= r.bottom && e.clientX < r.left + r.width / 2)) return t;
  }
  return null;
}

/** Where a tile dropped into `body` will sit (before the tile with id beforeId, or at the end): a fling landing point. */
function boardSlotDest(body, beforeId, d) {
  const tiles = $$('.tile', body).filter(t => t.dataset.id !== d.item.id);
  const before = beforeId && tiles.find(t => t.dataset.id === beforeId);
  if (before) return flingDestAt(before, body, d.w);
  const br = body.getBoundingClientRect();
  const slot = { getBoundingClientRect() {
    const last = tiles[tiles.length - 1]?.getBoundingClientRect();
    if (!last) return new DOMRect(br.left + 8, br.top + 8, d.w, d.h);
    if (last.right + 6 + last.width <= br.right) return new DOMRect(last.right + 6, last.top, last.width, last.height);
    return new DOMRect(tiles[0].getBoundingClientRect().left, last.bottom + 6, last.width, last.height);
  } };
  return flingDestAt(slot, body, d.w);
}

/** Move a tile to the end of a column (null = Unsorted), e.g. from the number keys. */
function moveToColumn(kind, id, colId) {
  const ent = findEntity(state, kind, id);
  const known = state.columns[kind].some(c => c.id === ent?.columnId);
  if (!ent || (known ? ent.columnId : null) === colId) return;
  const colName = state.columns[kind].find(c => c.id === colId)?.name || 'Unsorted';
  act(`Move "${ent.name}" to ${colName}`, s => moveEntity(s, kind, id, colId, null));
}

function initBoard() {
  const el = $('#board');
  el.addEventListener('click', e => {
    if (e.target.closest('.sugg')) return; // AI suggestion chip: handled in ui-categorize.js
    const row = e.target.closest('[data-select-id]');
    if (row) { select(row.dataset.selectKind, row.dataset.selectId); return; }
    const b = e.target.closest('[data-action]');
    if (b) {
      const col = b.closest('.col')?.dataset.col || null;
      const a = b.dataset.action, kind = ui.tab;
      if (a === 'add-in-col') addEntity(kind, col);
      else if (a === 'add-column') addColumn(kind);
      else if (a === 'col-edit') editColumn(kind, col);
      else if (a === 'col-delete') deleteColumn(kind, col);
      return;
    }
    const t = e.target.closest('.tile');
    if (t) t.dataset.kind ? selectClick(e, t.dataset.kind, t.dataset.id) : select(t.dataset.kind, t.dataset.id); // Crafting tiles: single only
    else if (e.target.closest('.col-body') && !e.target.closest('.tile')) { /* click on empty space keeps selection */ }
  });
  // Double-click a tile to rename it. Detected from two quick clicks on the same item rather than 'dblclick',
  // because the first click may re-render the tile (Crafting tab) and browsers then never fire 'dblclick'.
  let lastClick = null;
  el.addEventListener('click', e => {
    const under = document.elementFromPoint(e.clientX, e.clientY);
    if (under?.closest('.sugg') || e.ctrlKey || e.metaKey || e.shiftKey) { lastClick = null; return; }
    const t = under?.closest('.tile') && entityOf(under);
    const now = Date.now();
    if (t && lastClick && lastClick.id === t.id && now - lastClick.time < 450 && Math.hypot(e.clientX - lastClick.x, e.clientY - lastClick.y) < 8) {
      lastClick = null;
      renameEntity(t.kind, t.id);
      return;
    }
    lastClick = t ? { id: t.id, time: now, x: e.clientX, y: e.clientY } : null;
  });
  el.addEventListener('keydown', e => {
    const t = !e.target.closest('.sugg') && e.target.closest('.tile, [data-select-id]');
    if (t && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); t.click(); }
  });
  // Moving tiles: pointer drag & throw (js/fling.js). Native drag & drop is only used for picture files.
  flingRegister({
    tile: '.tile[data-kind]',
    when: () => !['crafting', 'categorize', 'balance', 'settings'].includes(ui.tab),
    item: t => ({ kind: t.dataset.kind, id: t.dataset.id }),
    group: it => groupFor(it.kind, it.id), // dragging a selected tile moves the whole selection
    tileFor: it => $(`#board .tile[data-id="${CSS.escape(it.id)}"]`),
    zoneAt(x, y, d, under) {
      const body = under.closest('#board .col-body');
      if (!body || d.item.kind !== ui.tab) return null;
      const before = dropBeforeTile(body, { clientX: x, clientY: y }, d.group);
      // Reordering inside the tile's own column is a plain move: no landing effects.
      return { el: body, key: before?.dataset.id || '', col: body.dataset.col || null, beforeId: before?.dataset.id || null, quiet: body === d.tile.closest('.col-body') };
    },
    mark(z) {
      clearDropMarks();
      const before = z.beforeId && $(`.tile[data-id="${CSS.escape(z.beforeId)}"]`, z.el);
      if (before) before.classList.add('drop-before'); else z.el.classList.add('drop-end');
    },
    unmark: () => clearDropMarks(),
    // A throw goes to the column (or the panel's loot table) it was aimed at, appended at the end.
    throwZone(d, v) {
      const from = d.tile.closest('.col-body');
      const zones = $$('#board .col-body').filter(b => b !== from).map(el => ({ el, col: el.dataset.col || null, beforeId: null }));
      const loot = flingLootZone(d);
      if (loot) zones.push(loot);
      return flingAim(d, v, zones);
    },
    dest: (z, d) => boardSlotDest(z.el, z.beforeId, d),
    commit: (z, d) => moveGroupToColumn(d.item.kind, d.group, z.col, z.beforeId),
    popEl: (z, d) => $(`#board .tile[data-id="${CSS.escape(d.item.id)}"]`),
  });
  el.addEventListener('dragover', e => {
    if (ui.tab === 'categorize') return; // handled in ui-categorize.js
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
  el.addEventListener('dragleave', e => { if (!el.contains(e.relatedTarget)) clearDropMarks(); });
  el.addEventListener('drop', e => {
    if (ui.tab === 'categorize') return; // handled in ui-categorize.js
    const body = e.target.closest('.col-body');
    if (!body) return;
    e.preventDefault();
    const col = body.dataset.col || null;
    if (hasFiles(e)) {
      clearDropMarks();
      const tile = e.target.closest('.tile');
      const files = e.dataTransfer.files;
      if (tile && files.length === 1) setPictureFromFile(tile.dataset.kind, tile.dataset.id, files[0]);
      else createFromFiles(ui.tab, files, col);
    }
  });
}
