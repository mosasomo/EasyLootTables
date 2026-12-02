'use strict';
/* Right-hand detail panel: edit the selected item/mob/structure/biome, its loot table and balance. */

function preserveFocus(fn) {
  const a = document.activeElement;
  const key = a && a.dataset ? a.dataset.fk : null;
  let s0 = null, s1 = null;
  try { s0 = a.selectionStart; s1 = a.selectionEnd; } catch {}
  fn();
  if (key) {
    const n = document.querySelector(`[data-fk="${CSS.escape(key)}"]`);
    if (n) { n.focus({ preventScroll: true }); try { if (s0 != null) n.setSelectionRange(s0, s1); } catch {} }
  }
}

function selectedEntity() { return ui.selected ? findEntity(state, ui.selected.kind, ui.selected.id) : null; }

function renderPanel() {
  const el = $('#panel');
  const e = selectedEntity();
  const show = !!e && !prefs.panelHidden;
  document.body.classList.toggle('panel-open', show);
  el.classList.toggle('wide', ui.panelWide);
  const st = el.scrollTop;
  preserveFocus(() => { el.innerHTML = show ? panelHTML(ui.selected.kind, e) : ''; });
  el.scrollTop = st;
  // Hidden panel: a slim tab on the right edge brings it back.
  const peek = $('#panelPeek');
  peek.hidden = !e || show;
  if (e && !show) peek.innerHTML = `${icon('left')}<span>${esc(e.name)}</span>`;
}

/** Hide or show the details panel (remembered). Selecting tiles keeps working while it is hidden. */
function togglePanelHidden() {
  setPref('panelHidden', !prefs.panelHidden);
  renderPanel();
  if (ui.colMax) requestAnimationFrame(() => applyColSizes()); // the board changed width
}


function optionList(list, selId, emptyLabel) {
  return `<option value="">${esc(emptyLabel)}</option>` + list.map(x => `<option value="${esc(x.id)}" ${x.id === selId ? 'selected' : ''}>${esc(x.name)}</option>`).join('');
}

function panelHTML(kind, e) {
  const url = imgUrl(e.imageId);
  const pic = url ? `<img src="${url}" alt="">` : `<span class="ini" style="--h:${hueFor(e.name)}">${esc(initials(e.name))}</span>`;
  let h = `<div class="p-head">
    <div class="p-pic" data-action="pick-image" data-droppic="1" title="Click to choose a picture, or drop one here" tabindex="0" role="button" aria-label="Change picture">${pic}<span class="p-pic-edit">${icon('image')}</span></div>
    <div class="p-title"><div class="kind-label">${KIND_LABEL[kind]}</div>
      <input class="title-input" data-f="name" data-fk="name:${esc(e.id)}" value="${esc(e.name)}" aria-label="Name" spellcheck="false">
      <div class="fld-warn" id="nameWarn">${nameWarning(kind, e.id, e.name)}</div></div>
    <div class="p-head-actions">
      <button class="icon-btn" data-action="hide-panel" title="Hide this panel (I)">${icon('right')}</button>
      <button class="icon-btn" data-action="toggle-wide" title="${ui.panelWide ? 'Narrow panel' : 'Wider panel'}">${icon(ui.panelWide ? 'shrink' : 'expand')}</button>
      <button class="icon-btn" data-action="close" title="Close (Esc)">${icon('x')}</button></div>
  </div>
  <div class="p-actions">
    <button class="btn sm" data-action="duplicate" title="Ctrl+D">${icon('copy')}Duplicate</button>
    ${e.imageId ? `<button class="btn sm" data-action="remove-image">${icon('image')}Remove picture</button>` : ''}
    <span class="spacer"></span>
    <button class="btn sm danger" data-action="delete" title="Delete key">${icon('trash')}Delete</button>
  </div>
  <div class="p-fields">`;
  if (kind === 'items') {
    h += `<label class="fld"><span>Category</span><select class="sel" data-f="categoryId">${optionList(state.categories, e.categoryId, 'Uncategorized')}</select></label>`;
  }
  h += `<label class="fld"><span>Column</span><select class="sel" data-f="columnId">${optionList(state.columns[kind], e.columnId, 'Unsorted')}</select></label>`;
  if (SOURCE_KINDS.includes(kind)) {
    h += `<div class="fld full"><span>Found in biomes</span><div class="chips">${state.biomes.length ? state.biomes.map(b => {
      const on = e.biomeIds.includes(b.id);
      return `<button class="chip ${on ? 'on' : ''}" data-action="toggle-biome" data-id="${esc(b.id)}" aria-pressed="${on}">${on ? icon('check') : ''}${esc(b.name)}</button>`;
    }).join('') : '<span class="muted small">No biomes yet — add some on the Biomes tab.</span>'}</div></div>`;
  }
  // Notes / description: collapsible (remembered in prefs); collapsed, it shows the first line as a preview.
  const notesOpen = prefs.notesOpen, firstLine = (e.notes || '').trim().split('\n')[0];
  h += `<div class="fld full notes-fld ${notesOpen ? 'open' : ''}">
    <button type="button" class="notes-toggle" data-action="toggle-notes" aria-expanded="${notesOpen}" title="${notesOpen ? 'Hide' : 'Show'} the notes">${icon(notesOpen ? 'down' : 'right')}<span>Notes / description</span>${!notesOpen && firstLine ? `<span class="notes-peek">${esc(firstLine)}</span>` : ''}</button>
    ${notesOpen ? `<textarea data-f="notes" data-fk="notes:${esc(e.id)}" rows="3" placeholder="Anything worth remembering. Included in exports." aria-label="Notes / description">${esc(e.notes)}</textarea>` : ''}</div></div>`;

  if (kind === 'items') h += itemUsageHTML(e) + itemRecipeHTML(e);
  if (SOURCE_KINDS.includes(kind)) h += lootEditorHTML(kind, e);
  if (kind === 'biomes') h += biomeContentsHTML(e);
  return h;
}

function nameWarning(kind, id, name) {
  if (!String(name).trim()) return `${icon('alert')}Give it a name.`;
  const dup = state[kind].some(x => x.id !== id && normName(x.name) === normName(name));
  if (!dup) return '';
  return kind === 'items'
    ? `${icon('alert')}Another item has this name. Item names should be unique — exports refer to items by name.`
    : `${icon('alert')}Another ${KIND_LABEL[kind].toLowerCase()} has this name.`;
}
function updateNameWarning(kind, id, v) { const w = $('#nameWarn'); if (w) w.innerHTML = nameWarning(kind, id, v); }

function itemUsageHTML(item) {
  const us = itemUsages(state, item.id);
  let h = `<section class="p-sec"><div class="sec-h"><h3>Used in ${plural(us.length, 'loot table')}</h3>
    <div class="sec-actions"><button class="btn sm" data-action="add-to-sources">${icon('plus')}Add to loot tables…</button></div></div>`;
  if (!us.length) return h + `<p class="muted small">This item isn't dropped anywhere yet.</p></section>`;
  h += `<div class="table-wrap"><table class="grid compact"><thead><tr><th>Source</th><th class="r">Weight</th><th>Rarity</th><th class="r">Chance</th><th>Qty</th><th>Drop</th></tr></thead><tbody>`;
  for (const u of us) {
    const b = computeBalance(u.source, ix());
    for (const en of u.entries) {
      const r = b.rows.find(x => x.entry.id === en.id);
      h += `<tr><td><button class="link" data-action="goto" data-kind="${u.kind}" data-id="${esc(u.source.id)}">${esc(u.source.name)}</button> <span class="muted small">${KIND_LABEL[u.kind]}</span></td>
        <td class="r">${fmtNum(r.weight)}</td><td><span class="rar-tag r-${rarityOf(r.weight).toLowerCase()}">${rarityOf(r.weight)}</span></td><td class="r">${fmtPct(r.pct)}</td>
        <td>${en.min === en.max ? en.min : `${en.min}–${en.max}`}</td><td>${en.dropChance == null ? '—' : en.dropChance + '%'}</td></tr>`;
      if (en.conditions) h += `<tr class="sub"><td colspan="6" class="muted small">Conditions: ${esc(en.conditions)}</td></tr>`;
    }
  }
  return h + `</tbody></table></div></section>`;
}

function itemRecipeHTML(item) {
  const r = item.recipe && item.recipe.ingredients.length ? item.recipe : null;
  const usedIn = recipesUsing(state, item.id);
  let h = `<section class="p-sec"><div class="sec-h"><h3>Crafting</h3>
    <div class="sec-actions"><button class="btn sm" data-action="edit-recipe">${icon('hammer')}${r ? 'Edit recipe' : 'Add recipe'}</button></div></div>`;
  h += r ? `<div class="recipe-line">${r.output > 1 ? `<span class="muted">Makes ${r.output} from</span>` : ''}${r.ingredients.map(g => { const it = ix().byId.items.get(g.itemId); return it ? `<button class="chip" data-action="goto" data-kind="items" data-id="${esc(it.id)}">${miniPic(it)}${g.qty}× ${esc(it.name)}</button>` : ''; }).join('')}</div>`
    : `<p class="muted small">No crafting recipe.</p>`;
  if (usedIn.length) h += `<p class="muted small">Ingredient of: ${usedIn.map(u => `<button class="link" data-action="goto" data-kind="items" data-id="${esc(u.id)}">${esc(u.name)}</button>`).join(', ')}</p>`;
  return h + `</section>`;
}

function biomeContentsHTML(b) {
  const st = state.structures.filter(x => x.biomeIds.includes(b.id)), mb = state.mobs.filter(x => x.biomeIds.includes(b.id));
  const itemIds = new Set([...st, ...mb].flatMap(x => x.loot.map(en => en.itemId)));
  const list = (kind, arr) => `<div class="fld full"><span>${KIND_PLURAL[kind]} (${arr.length})</span><div class="ent-list">${arr.map(x => {
    const bal = computeBalance(x, ix());
    return `<div class="ent-row"><button class="link" data-action="goto" data-kind="${kind}" data-id="${esc(x.id)}">${miniPic(x)}${esc(x.name)}</button>
      <span class="muted small">${plural(x.loot.length, 'entry', 'entries')}</span>${bal.problemCount ? `<span class="badge ${bal.level}" title="Needs attention">${icon('alert')}</span>` : ''}
      <button class="icon-btn" data-action="biome-remove-source" data-kind="${kind}" data-id="${esc(x.id)}" title="Remove from this biome">${icon('x')}</button></div>`;
  }).join('') || '<span class="muted small">None yet.</span>'}
    ${state[kind].filter(x => !x.biomeIds.includes(b.id)).length ? `<select class="sel sm" data-biome-add="${kind}"><option value="">+ Add existing ${KIND_LABEL[kind].toLowerCase()}…</option>${state[kind].filter(x => !x.biomeIds.includes(b.id)).map(x => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('')}</select>` : ''}</div>`;
  return `<section class="p-sec"><div class="sec-h"><h3>In this biome</h3>
    <div class="sec-actions"><button class="btn sm" data-action="filter-items-biome" title="Show the items that can drop in this biome">${icon('search')}${plural(itemIds.size, 'item')} drop here</button></div></div>
    ${list('structures', st)}${list('mobs', mb)}</section>`;
}

function lootEditorHTML(kind, src) {
  const b = computeBalance(src, ix());
  const byId = new Map(b.rows.map(r => [r.entry.id, r]));
  return `<section class="p-sec loot" data-loot-drop="1">
    <div class="sec-h"><h3>Loot table</h3><span class="muted small" id="lootMeta">${plural(src.loot.length, 'entry', 'entries')} · total weight ${fmtNum(b.total)}</span>
      <div class="sec-actions">
        <button class="btn sm primary" data-action="add-entries">${icon('plus')}Add items</button>
        <button class="btn sm" data-action="copy-loot" title="Copy entries from another structure or mob">${icon('copy')}Copy from…</button>
        ${src.loot.length > 1 ? `<button class="btn sm ghost" data-action="sort-loot" title="Sort entries from most to least likely">Sort</button>` : ''}
        ${src.loot.length ? `<button class="btn sm ghost" data-action="clear-loot">Clear</button>` : ''}
      </div></div>
    <div class="dropzone">${icon('plus')}<span>Drag item tiles here — switch to the <b>Items</b> tab; this table stays open while you drag.</span></div>
    <div class="entries">${src.loot.map(en => entryHTML(en, byId.get(en.id))).join('')}</div>
  </section>
  <section class="p-sec" id="balanceBox">${balanceHTML(src, b)}</section>`;
}

function entryHTML(en, row) {
  const it = row.item;
  const w = row.weight, rar = rarityOf(w);
  const c = it ? ix().cat.get(it.categoryId) : null;
  const fk = f => `data-fk="${esc(en.id)}:${f}"`;
  return `<div class="entry" data-entry="${esc(en.id)}">
    <div class="e-top">${it ? miniPic(it) : ''}<button class="link e-name" data-action="goto" data-kind="items" data-id="${esc(en.itemId)}" title="Open item">${esc(it ? it.name : '(missing item)')}</button>
      <span class="cat-dot" style="--c:${esc(c ? c.color : '#8f9bab')}" title="${esc(c ? c.name : 'Uncategorized')}"></span>
      <span class="spacer"></span>
      <span class="e-pct" data-pct title="Chance to be picked on each roll of this table">${fmtPct(row.pct)}</span>
      <button class="icon-btn" data-action="dup-entry" title="Duplicate this entry">${icon('copy')}</button>
      <button class="icon-btn" data-action="remove-entry" title="Remove from this loot table">${icon('x')}</button></div>
    <div class="e-row"><span class="e-lbl">Rarity</span>
      <input type="range" class="rar-slider" min="0" max="100" step="1" value="${weightToSlider(w)}" data-ef="slider" ${fk('slider')} aria-label="Rarity slider for ${esc(it?.name)}">
      <input type="number" class="num" min="0" step="any" value="${fmtNum(w)}" data-ef="weight" ${fk('weight')} title="Weight (higher = more common)" aria-label="Weight">
      <span class="rar-tag r-${rar.toLowerCase()}" data-rar>${rar}</span></div>
    <div class="e-row"><span class="e-lbl">Quantity</span>
      <input type="number" class="num" min="0" step="1" value="${en.min}" data-ef="min" ${fk('min')} aria-label="Minimum quantity"><span class="muted">to</span>
      <input type="number" class="num" min="0" step="1" value="${en.max}" data-ef="max" ${fk('max')} aria-label="Maximum quantity"></div>
    <div class="e-row"><span class="e-lbl">Drop</span>
      <label class="check e-drop" title="Optional extra roll: after this entry is picked, it only drops this % of the time"><input type="checkbox" data-ef="dropOn" ${en.dropChance != null ? 'checked' : ''}>Drop chance</label>
      <input type="number" class="num" min="0" max="100" step="any" value="${en.dropChance ?? 100}" data-ef="dropChance" ${fk('drop')} ${en.dropChance == null ? 'disabled' : ''} aria-label="Drop chance percent"><span class="muted">%</span>
      <span class="muted small">${en.dropChance == null ? 'always drops when picked' : 'extra roll after being picked'}</span></div>
    <input type="text" class="cond" data-ef="conditions" ${fk('cond')} value="${esc(en.conditions)}" placeholder="Conditions (optional) — e.g. only at night, boss kill only" aria-label="Conditions">
  </div>`;
}

function balanceHTML(src, b) {
  const warn = b.warnings;
  let h = `<div class="sec-h"><h3>${icon('scale')}Balance</h3><span class="muted small">Total weight <b>${fmtNum(b.total)}</b></span></div>`;
  h += warn.length ? `<ul class="warn-list">${warn.map(w => `<li class="${w.level}">${icon(w.level === 'info' ? 'info' : 'alert')}${esc(w.msg)}</li>`).join('')}</ul>`
    : `<p class="ok-text">${icon('check')}No problems found.</p>`;
  if (!b.rows.length) return h;
  const rows = [...b.rows].sort((x, y) => y.pct - x.pct);
  const hasDrop = rows.some(r => r.entry.dropChance != null);
  h += `<div class="table-wrap"><table class="grid compact bal"><thead><tr><th>Item</th><th class="r">Weight</th><th>Rarity</th><th class="r">Chance</th>${hasDrop ? '<th class="r" title="Chance × drop chance">Overall</th>' : ''}<th>Qty</th></tr></thead><tbody>`;
  for (const r of rows) {
    h += `<tr class="${r.weight === 0 ? 'dim' : ''}"><td>${esc(r.item?.name || '(missing)')}</td><td class="r">${fmtNum(r.weight)}</td>
      <td><span class="rar-tag r-${rarityOf(r.weight).toLowerCase()}">${rarityOf(r.weight)}</span></td>
      <td class="r pct-cell"><span class="bar" style="width:${Math.min(100, r.pct).toFixed(1)}%"></span><span>${fmtPct(r.pct)}</span></td>
      ${hasDrop ? `<td class="r">${r.entry.dropChance == null ? fmtPct(r.pct) : fmtPct(r.eff)}</td>` : ''}
      <td>${r.entry.min === r.entry.max ? r.entry.min : `${r.entry.min}–${r.entry.max}`}</td></tr>`;
  }
  h += `</tbody><tfoot><tr><td>Total</td><td class="r">${fmtNum(b.total)}</td><td></td><td class="r">${b.total > 0 ? '100%' : '0%'}</td>${hasDrop ? '<td></td>' : ''}<td></td></tr></tfoot></table></div>
    <p class="muted small">Each roll picks one entry: chance = weight ÷ total weight.${hasDrop ? ' “Overall” also applies the entry’s drop chance.' : ''}</p>`;
  return h;
}

/* Update numbers in place while a slider is being dragged (no full re-render, so the drag isn't interrupted). */
function updateLootLive(src) {
  const b = computeBalance(src, ix());
  for (const r of b.rows) {
    const card = document.querySelector(`.entry[data-entry="${CSS.escape(r.entry.id)}"]`);
    if (!card) continue;
    card.querySelector('[data-pct]').textContent = fmtPct(r.pct);
    const rar = rarityOf(r.weight), tag = card.querySelector('[data-rar]');
    tag.textContent = rar; tag.className = 'rar-tag r-' + rar.toLowerCase();
  }
  const meta = $('#lootMeta');
  if (meta) meta.textContent = `${plural(src.loot.length, 'entry', 'entries')} · total weight ${fmtNum(b.total)}`;
  const box = $('#balanceBox');
  if (box) box.innerHTML = balanceHTML(src, b);
}

/* ---------- actions ---------- */

function duplicateSelected() {
  if (!ui.selected) return;
  const { kind, id } = ui.selected;
  const e = findEntity(state, kind, id);
  if (!e) return;
  let nid;
  act(`Duplicate "${e.name}"`, s => { nid = duplicateEntity(s, kind, id); }, { render: false });
  ui.selected = { kind, id: nid };
  render();
  toast(`Created "${findEntity(state, kind, nid).name}" — fully independent of the original.`, { type: 'ok', timeout: 2500 });
}

async function requestDelete(kind, id) {
  const e = findEntity(state, kind, id);
  if (!e) return;
  if (kind === 'items') {
    const us = itemUsages(state, id);
    if (us.length) {
      const ok = await confirmDialog({
        title: `Delete "${e.name}"?`,
        html: `<p>This item is used in <b>${plural(us.length, 'loot table')}</b>. Deleting it also removes it from:</p>
          <ul class="use-list">${us.map(u => `<li>${miniPic(u.source)}<span>${esc(u.source.name)}</span> <span class="muted small">${KIND_LABEL[u.kind]}${u.entries.length > 1 ? ` · ${u.entries.length} entries` : ''}</span></li>`).join('')}</ul>
          <p class="muted small">You can undo this afterwards (Ctrl+Z).</p>`,
        okLabel: 'Delete item', danger: true,
      });
      if (!ok) return;
    }
  } else if (kind === 'biomes') {
    const srcs = sourcesInBiome(state, id);
    if (srcs.length) {
      const ok = await confirmDialog({
        title: `Delete biome "${e.name}"?`,
        html: `<p>${plural(srcs.length, 'structure or mob', 'structures and mobs')} ${srcs.length === 1 ? 'is' : 'are'} in this biome. They won't be deleted — they are just removed from this biome:</p>
          <ul class="use-list">${srcs.map(s => `<li>${miniPic(s)}<span>${esc(s.name)}</span></li>`).join('')}</ul>`,
        okLabel: 'Delete biome', danger: true,
      });
      if (!ok) return;
    }
  }
  if (ui.selected && ui.selected.id === id) ui.selected = null;
  const token = act(`Delete ${KIND_LABEL[kind].toLowerCase()} "${e.name}"`, s => deleteEntity(s, kind, id));
  toast(`Deleted "${e.name}".`, { action: { label: 'Undo', fn: () => undoStep(token) }, timeout: 8000 });
}

function srcOf() {
  const e = selectedEntity();
  return e && SOURCE_KINDS.includes(ui.selected.kind) ? e : null;
}
function addEntriesToSource(srcId, itemIds) {
  const f = findSource(state, srcId);
  if (!f || !itemIds.length) return;
  act(`Add ${plural(itemIds.length, 'item')} to "${f.source.name}"`, s => {
    const src = findSource(s, srcId).source;
    for (const id of itemIds) src.loot.push(newEntry(id));
  });
}

function initPanel() {
  const el = $('#panel');
  el.addEventListener('click', async e => {
    const b = e.target.closest('[data-action]');
    if (!b) return;
    const a = b.dataset.action;
    const ent = selectedEntity();
    if (a === 'hide-panel') { togglePanelHidden(); return; }
    if (!ent && a !== 'close') return;
    const { kind, id } = ui.selected || {};
    const entryId = b.closest('[data-entry]')?.dataset.entry;
    switch (a) {
      case 'close': select(null, null); break;
      case 'toggle-wide': ui.panelWide = !ui.panelWide; renderPanel(); break;
      case 'toggle-notes':
        setPref('notesOpen', !prefs.notesOpen);
        renderPanel();
        if (prefs.notesOpen) $('#panel [data-f="notes"]')?.focus();
        break;
      case 'pick-image': pickFiles(false, files => setPictureFromFile(kind, id, files[0])); break;
      case 'remove-image': act(`Remove picture of "${ent.name}"`, s => { findEntity(s, kind, id).imageId = null; }); break;
      case 'duplicate': duplicateSelected(); break;
      case 'delete': requestDelete(kind, id); break;
      case 'toggle-biome': {
        const bid = b.dataset.id, on = ent.biomeIds.includes(bid), bn = findEntity(state, 'biomes', bid)?.name;
        act(`${on ? 'Remove' : 'Add'} "${ent.name}" ${on ? 'from' : 'to'} ${bn}`, s => {
          const x = findEntity(s, kind, id);
          x.biomeIds = on ? x.biomeIds.filter(v => v !== bid) : [...x.biomeIds, bid];
        });
        break;
      }
      case 'add-entries': openItemPicker(id); break;
      case 'copy-loot': openCopyLootDialog(id); break;
      case 'sort-loot': act(`Sort loot of "${ent.name}"`, s => { findEntity(s, kind, id).loot.sort((x, y) => (+y.weight || 0) - (+x.weight || 0)); }); break;
      case 'clear-loot': {
        const n = ent.loot.length;
        const token = act(`Clear loot table of "${ent.name}"`, s => { findEntity(s, kind, id).loot = []; });
        toast(`Removed ${plural(n, 'entry', 'entries')} from "${ent.name}".`, { action: { label: 'Undo', fn: () => undoStep(token) }, timeout: 8000 });
        break;
      }
      case 'remove-entry': {
        const en = ent.loot.find(x => x.id === entryId);
        const nm = findEntity(state, 'items', en?.itemId)?.name || 'entry';
        const token = act(`Remove "${nm}" from "${ent.name}"`, s => { const x = findEntity(s, kind, id); x.loot = x.loot.filter(v => v.id !== entryId); });
        toast(`Removed "${nm}" from "${ent.name}".`, { action: { label: 'Undo', fn: () => undoStep(token) }, timeout: 6000 });
        break;
      }
      case 'dup-entry':
        act(`Duplicate entry in "${ent.name}"`, s => {
          const x = findEntity(s, kind, id);
          const i = x.loot.findIndex(v => v.id === entryId);
          if (i >= 0) x.loot.splice(i + 1, 0, { ...x.loot[i], id: uid('ent') });
        });
        break;
      case 'goto': select(b.dataset.kind, b.dataset.id, { switchTab: true, scroll: true }); break;
      case 'add-to-sources': openAddToSourcesDialog(id); break;
      case 'edit-recipe': openCrafting(id); break;
      case 'biome-remove-source': {
        const sk = b.dataset.kind, sid = b.dataset.id, sn = findEntity(state, sk, sid)?.name;
        act(`Remove "${sn}" from ${ent.name}`, s => { const x = findEntity(s, sk, sid); x.biomeIds = x.biomeIds.filter(v => v !== id); });
        break;
      }
      case 'filter-items-biome':
        resetFilters(false);
        ui.filters.source = 'biome:' + id;
        setTab('items');
        break;
    }
  });

  el.addEventListener('input', e => {
    const t = e.target;
    const ent = selectedEntity();
    if (!ent) return;
    const { kind, id } = ui.selected;
    if (t.dataset.f === 'name' || t.dataset.f === 'notes') {
      const f = t.dataset.f, v = t.value;
      act(f === 'name' ? `Rename to "${v}"` : `Edit notes of "${ent.name}"`, s => { findEntity(s, kind, id)[f] = v; }, { coalesce: `f:${id}:${f}`, render: false });
      if (f === 'name') updateNameWarning(kind, id, v);
      return;
    }
    const ef = t.dataset.ef;
    if (!ef || ef === 'dropOn') return;
    const entryId = t.closest('[data-entry]').dataset.entry;
    const en = ent.loot.find(x => x.id === entryId);
    if (!en) return;
    let field, val;
    if (ef === 'slider') {
      field = 'weight'; val = sliderToWeight(+t.value);
      const num = t.parentElement.querySelector('[data-ef="weight"]');
      if (num) num.value = val;
    } else if (ef === 'weight') {
      const v = parseFloat(t.value);
      if (!isFinite(v) || v < 0) return;
      field = 'weight'; val = v;
      const sl = t.parentElement.querySelector('[data-ef="slider"]');
      if (sl) sl.value = weightToSlider(v);
    } else if (ef === 'min' || ef === 'max') {
      const v = parseInt(t.value, 10);
      if (!isFinite(v) || v < 0) return;
      field = ef; val = v;
    } else if (ef === 'dropChance') {
      const v = parseFloat(t.value);
      if (!isFinite(v)) return;
      field = 'dropChance'; val = clamp(v, 0, 100);
    } else if (ef === 'conditions') { field = 'conditions'; val = t.value; }
    if (en[field] === val) return;
    const nm = findEntity(state, 'items', en.itemId)?.name || 'entry';
    const labels = { weight: 'rarity', min: 'min quantity', max: 'max quantity', dropChance: 'drop chance', conditions: 'conditions' };
    act(`Change ${labels[field]} of "${nm}" in "${ent.name}"`, s => {
      const x = findEntity(s, kind, id).loot.find(v => v.id === entryId);
      x[field] = val;
    }, { coalesce: `e:${entryId}:${field}`, render: false });
    updateLootLive(selectedEntity());
  });

  el.addEventListener('change', e => {
    const t = e.target;
    const ent = selectedEntity();
    if (!ent) return;
    const { kind, id } = ui.selected;
    if (t.dataset.f === 'categoryId' || t.dataset.f === 'columnId') {
      const f = t.dataset.f, v = t.value || null;
      const lbl = f === 'categoryId' ? `Set category of "${ent.name}"` : `Move "${ent.name}" to ${state.columns[kind].find(c => c.id === v)?.name || 'Unsorted'}`;
      act(lbl, s => {
        if (f === 'columnId') moveEntity(s, kind, id, v, null);
        else findEntity(s, kind, id)[f] = v;
      });
      return;
    }
    if (t.dataset.f === 'name') { renderTabs(); renderBoard(); renderFilterbarDynamic(); return; }
    if (t.dataset.biomeAdd) {
      const sk = t.dataset.biomeAdd, sid = t.value;
      if (!sid) return;
      act(`Add "${findEntity(state, sk, sid)?.name}" to ${ent.name}`, s => { const x = findEntity(s, sk, sid); if (!x.biomeIds.includes(id)) x.biomeIds.push(id); });
      return;
    }
    if (t.dataset.ef === 'dropOn') {
      const entryId = t.closest('[data-entry]').dataset.entry;
      const numEl = t.closest('.entry').querySelector('[data-ef="dropChance"]');
      const prev = clamp(parseFloat(numEl?.value) || 100, 0, 100);
      act(`${t.checked ? 'Set' : 'Remove'} drop chance in "${ent.name}"`, s => {
        findEntity(s, kind, id).loot.find(v => v.id === entryId).dropChance = t.checked ? prev : null;
      });
      return;
    }
    if (t.dataset.ef) { renderBoard(); renderTabs(); }
  });

  el.addEventListener('keydown', e => {
    if (e.target.dataset?.action === 'pick-image' && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.target.click(); }
    if (e.key === 'Escape' && e.target.matches('input, textarea')) e.target.blur();
  });

  // Drop picture files onto the picture. (Item tiles dragged into the loot table: flingLootZone in js/fling.js.)
  el.addEventListener('dragover', e => {
    const pic = e.target.closest('[data-droppic]');
    if (pic && hasFiles(e)) { e.preventDefault(); pic.classList.add('drop-target'); }
  });
  el.addEventListener('dragleave', e => {
    const z = e.target.closest('[data-loot-drop], [data-droppic]');
    if (z && !z.contains(e.relatedTarget)) z.classList.remove('drop-target');
  });
  el.addEventListener('drop', e => {
    const pic = e.target.closest('[data-droppic]');
    if (pic && hasFiles(e)) { e.preventDefault(); setPictureFromFile(ui.selected.kind, ui.selected.id, e.dataTransfer.files[0]); }
  });
}
