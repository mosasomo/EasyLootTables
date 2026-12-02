'use strict';
/* Multi-select on the boards (Items, Mobs, Structures, Biomes, Categorize).
   Ctrl+click adds or removes a tile; Shift+click selects every tile between the last clicked one and this one
   (in on-screen order; Ctrl+Shift+click adds that range to the selection); Ctrl+A selects every shown tile.
   ui.selected stays the "primary" tile, the one the side panel shows. ui.multi holds every selected id while more
   than one is selected. Dragging or throwing a selected tile moves them all; 0–9 / X and Del act on all of them. */

ui.multi = new Set();
ui.anchor = null; // id that Shift+click ranges start from

/** Ids of every selected tile (of the primary's kind), in project order. Just the primary unless several are selected. */
function selIds() {
  const p = ui.selected;
  if (!p) return [];
  if (ui.multi.size < 2 || !ui.multi.has(p.id) || !state[p.kind]) return [p.id];
  return state[p.kind].filter(e => ui.multi.has(e.id)).map(e => e.id);
}
function isSelected(id) {
  const p = ui.selected;
  return !!p && (p.id === id || (ui.multi.size > 1 && ui.multi.has(p.id) && ui.multi.has(id)));
}
/** What an action on this tile applies to: the whole selection if the tile is part of it, else just the tile. */
function groupFor(kind, id) { return ui.selected?.kind === kind && isSelected(id) ? selIds() : [id]; }
function clearMulti() { ui.multi = new Set(); }
/** Drop ids that no longer exist (after undo, delete, project switch). */
function pruneMulti() {
  const p = ui.selected;
  if (!p || !state[p.kind]) { clearMulti(); return; }
  if (!ui.multi.size) return;
  const live = new Set(state[p.kind].map(e => e.id));
  for (const id of [...ui.multi]) if (!live.has(id)) ui.multi.delete(id);
  if (ui.multi.size < 2 || !ui.multi.has(p.id)) clearMulti();
}

function setMulti(kind, primary, set) {
  ui.multi = set.size > 1 ? set : new Set();
  ui.selected = primary ? { kind, id: primary } : null;
  renderBoard();
  renderPanel();
}

/** A click on a board tile, with or without Ctrl / Shift. */
function selectClick(e, kind, id) {
  const add = e.ctrlKey || e.metaKey, range = e.shiftKey;
  if (!add && !range) { select(kind, id); return; }
  const same = ui.selected?.kind === kind;
  const cur = new Set(same ? selIds() : []);
  if (range) {
    const order = $$('#board .tile[data-kind]').map(t => t.dataset.id);
    const anchor = same ? (order.includes(ui.anchor) ? ui.anchor : ui.selected.id) : id;
    let a = order.indexOf(anchor), b = order.indexOf(id);
    if (a < 0) a = b;
    const next = add ? cur : new Set();
    for (const x of order.slice(Math.min(a, b), Math.max(a, b) + 1)) next.add(x);
    ui.anchor = anchor;
    setMulti(kind, id, next);
    return;
  }
  ui.anchor = id;
  if (cur.has(id)) {
    cur.delete(id);
    if (!cur.size) { select(null, null); return; }
    setMulti(kind, ui.selected.id === id ? [...cur].pop() : ui.selected.id, cur);
  } else {
    cur.add(id);
    setMulti(kind, id, cur);
  }
}

function selectAllShown() {
  const tiles = $$('#board .tile[data-kind]');
  if (!tiles.length) return false;
  const kind = tiles[0].dataset.kind;
  const p = ui.selected?.kind === kind && tiles.some(t => t.dataset.id === ui.selected.id) ? ui.selected.id : tiles[0].dataset.id;
  ui.anchor = p;
  setMulti(kind, p, new Set(tiles.map(t => t.dataset.id)));
  return true;
}

/** Move tiles to a board column (null = Unsorted), keeping their order; before beforeId, or at the end. */
function moveGroupToColumn(kind, ids, colId, beforeId = null) {
  const known = new Set(state.columns[kind].map(c => c.id));
  const ents = ids.map(id => findEntity(state, kind, id)).filter(Boolean);
  if (!ents.length) return;
  if (!beforeId && ents.every(e => (known.has(e.columnId) ? e.columnId : null) === colId)) return;
  const colName = state.columns[kind].find(c => c.id === colId)?.name || 'Unsorted';
  const what = ents.length === 1 ? `"${ents[0].name}"` : plural(ents.length, KIND_LABEL[kind].toLowerCase());
  act(`Move ${what} to ${colName}`, s => { for (const e of ents) moveEntity(s, kind, e.id, colId, beforeId); });
}

/** Delete several tiles at once (one confirmation, one undo step). */
async function requestDeleteGroup(kind, ids) {
  if (ids.length < 2) return requestDelete(kind, ids[0]);
  const ents = ids.map(id => findEntity(state, kind, id)).filter(Boolean);
  const label = plural(ents.length, KIND_LABEL[kind].toLowerCase());
  let note = '';
  if (kind === 'items') {
    const used = ents.filter(e => itemUsages(state, e.id).length).length;
    if (used) note = `<p>${used} of them ${used === 1 ? 'is' : 'are'} used in loot tables and will also be removed from those tables.</p>`;
  } else if (kind === 'biomes') {
    note = '<p>Structures and mobs in these biomes are not deleted, just removed from them.</p>';
  }
  const ok = await confirmDialog({
    title: `Delete ${label}?`,
    html: `<ul class="use-list">${ents.slice(0, 12).map(e => `<li>${miniPic(e)}<span>${esc(e.name)}</span></li>`).join('')}${ents.length > 12 ? `<li class="muted">…and ${ents.length - 12} more</li>` : ''}</ul>${note}<p class="muted small">You can undo this afterwards (Ctrl+Z).</p>`,
    okLabel: `Delete ${label}`, danger: true,
  });
  if (!ok) return;
  ui.selected = null;
  clearMulti();
  const token = act(`Delete ${label}`, s => { for (const e of ents) deleteEntity(s, kind, e.id); });
  toast(`Deleted ${label}.`, { action: { label: 'Undo', fn: () => undoStep(token) }, timeout: 8000 });
}

function initMultiSelect() {
  // Shift+click would otherwise select the page text between the two tiles.
  $('#board').addEventListener('mousedown', e => { if ((e.shiftKey || e.ctrlKey || e.metaKey) && e.target.closest('.tile[data-kind]')) e.preventDefault(); });
}
