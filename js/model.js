'use strict';
/* Project data model. All functions here are pure (take the project state explicitly) so they can be tested. */

const DEFAULT_CATEGORIES = [
  ['Food', '#e0913a', 'Edible items that restore hunger or health.'],
  ['Potion', '#b05cd6', 'Drinkable consumables with temporary effects.'],
  ['Utility', '#3a9ad9', 'Tools and gadgets for non-combat tasks.'],
  ['Weapon', '#d64545', 'Items used to deal damage.'],
  ['Armor', '#6b7a8f', 'Wearable protection.'],
  ['Material', '#8d6e4f', 'Crafting ingredients and resources.'],
  ['Treasure', '#d4b020', 'Valuables, currency and rare collectibles.'],
];
const DEFAULT_COLUMNS = {
  items: [['Common', '#8f9bab'], ['Uncommon', '#3fae6a'], ['Rare', '#3a86d9'], ['Epic', '#9b59d0'], ['Legendary', '#e0a020']],
  mobs: [['Passive', '#3fae6a'], ['Neutral', '#d9a53a'], ['Hostile', '#d64545'], ['Boss', '#8e44ad']],
  structures: [['Small', '#3fae6a'], ['Medium', '#3a86d9'], ['Large', '#9b59d0'], ['Dungeon', '#d64545']],
  biomes: [['Early game', '#3fae6a'], ['Mid game', '#d9a53a'], ['Late game', '#d64545']],
};

function createEmptyProject(name) {
  const now = Date.now();
  return {
    schema: 1,
    id: uid('proj'),
    name: name || 'Untitled project',
    gameName: '',
    notes: '',
    createdAt: now,
    updatedAt: now,
    settings: { autoBackupKeep: 30 },
    categories: DEFAULT_CATEGORIES.map(([n, c, d]) => ({ id: uid('cat'), name: n, color: c, description: d })),
    columns: Object.fromEntries(KINDS.map(k => [k, DEFAULT_COLUMNS[k].map(([n, c]) => ({ id: uid('col'), name: n, color: c }))])),
    items: [], mobs: [], structures: [], biomes: [],
  };
}

function newEntity(s, kind, opts = {}) {
  const base = { id: uid(KIND_PREFIX[kind]), name: opts.name || uniqueName(s[kind], 'New ' + KIND_LABEL[kind]), imageId: opts.imageId || null, notes: '', columnId: opts.columnId || null };
  if (kind === 'items') { base.categoryId = opts.categoryId || null; base.recipe = null; }
  if (SOURCE_KINDS.includes(kind)) { base.biomeIds = opts.biomeIds ? [...opts.biomeIds] : []; base.loot = []; }
  return base;
}
function newEntry(itemId, o = {}) {
  return { id: uid('ent'), itemId, weight: o.weight ?? DEFAULT_WEIGHT, min: o.min ?? 1, max: o.max ?? 1, dropChance: o.dropChance ?? null, conditions: o.conditions || '' };
}

function createSampleProject() {
  const s = createEmptyProject('Sample project');
  s.gameName = 'My Survival Game';
  s.notes = 'A small example project. Feel free to edit or delete everything here.';
  const cat = n => s.categories.find(c => c.name === n).id;
  const col = (k, n) => s.columns[k].find(c => c.name === n).id;
  const add = (kind, name, extra) => { const e = Object.assign(newEntity(s, kind, { name }), extra); s[kind].push(e); return e; };
  const I = {};
  [
    ['Apple', 'Food', 'Common', 'A crunchy snack. Restores 2 hunger.'],
    ['Bread', 'Food', 'Common', 'Restores 5 hunger.'],
    ['Golden Apple', 'Food', 'Epic', 'Grants regeneration for 10 seconds.'],
    ['Healing Potion', 'Potion', 'Uncommon', 'Restores 8 health.'],
    ['Swiftness Potion', 'Potion', 'Rare', '+30% movement speed for 2 minutes.'],
    ['Torch', 'Utility', 'Common', ''],
    ['Rope', 'Utility', 'Common', ''],
    ['Lockpick', 'Utility', 'Rare', 'Opens locked chests.'],
    ['Iron Sword', 'Weapon', 'Uncommon', ''],
    ['Hunting Bow', 'Weapon', 'Uncommon', ''],
    ['Sunblade', 'Weapon', 'Legendary', 'Unique sword. Should only exist in desert temples.'],
    ['Leather Tunic', 'Armor', 'Common', ''],
    ['Bone', 'Material', 'Common', ''],
    ['Iron Ingot', 'Material', 'Uncommon', ''],
    ['Gold Coin', 'Treasure', 'Common', 'Currency.'],
    ['Ancient Relic', 'Treasure', 'Legendary', 'Sells for a lot.'],
  ].forEach(([n, c, t, notes]) => { I[n] = add('items', n, { categoryId: cat(c), columnId: col('items', t), notes }); });
  const B = {};
  [['Forest', 'Early game', 'Starting area. Mild and safe-ish.'], ['Desert', 'Mid game', 'Hot, few resources, rich ruins.'], ['Caves', 'Late game', 'Dark and dangerous underground network.']]
    .forEach(([n, t, notes]) => { B[n] = add('biomes', n, { columnId: col('biomes', t), notes }); });
  const L = (rows) => rows.map(([n, w, min, max, drop, cond]) => newEntry(I[n].id, { weight: w, min: min ?? 1, max: max ?? 1, dropChance: drop ?? null, conditions: cond || '' }));
  add('structures', 'Abandoned Cabin', { columnId: col('structures', 'Small'), biomeIds: [B.Forest.id], notes: 'One chest by the fireplace.', loot: L([
    ['Apple', 40, 1, 3], ['Bread', 30, 1, 2], ['Torch', 30, 1, 4], ['Rope', 20, 1, 2], ['Leather Tunic', 8], ['Lockpick', 5, 1, 1, null, 'Only in the locked chest'],
  ]) });
  add('structures', 'Desert Temple', { columnId: col('structures', 'Dungeon'), biomeIds: [B.Desert.id], notes: 'Four chests in the basement, trapped floor.', loot: L([
    ['Gold Coin', 50, 3, 12], ['Bone', 30, 1, 4], ['Iron Ingot', 20, 1, 3], ['Golden Apple', 4], ['Ancient Relic', 2], ['Sunblade', 1, 1, 1, 50, 'Hidden chamber only'],
  ]) });
  add('structures', 'Mine Shaft', { columnId: col('structures', 'Medium'), biomeIds: [B.Caves.id, B.Forest.id], loot: L([
    ['Iron Ingot', 40, 1, 5], ['Torch', 40, 2, 6], ['Rope', 20, 1, 3], ['Healing Potion', 6],
  ]) });
  add('mobs', 'Zombie', { columnId: col('mobs', 'Hostile'), biomeIds: [B.Forest.id, B.Caves.id], loot: L([
    ['Bone', 60, 0, 2], ['Apple', 20], ['Iron Ingot', 3, 1, 1, 25],
  ]) });
  add('mobs', 'Skeleton', { columnId: col('mobs', 'Hostile'), biomeIds: [B.Caves.id, B.Desert.id], loot: L([
    ['Bone', 50, 1, 3], ['Hunting Bow', 5, 1, 1, 10], ['Gold Coin', 15, 1, 2],
  ]) });
  add('mobs', 'Cave Spider', { columnId: col('mobs', 'Hostile'), biomeIds: [B.Caves.id], notes: 'Example: every entry has the same rarity.', loot: L([
    ['Rope', 30, 1, 2], ['Swiftness Potion', 30, 1, 1, 15],
  ]) });
  add('mobs', 'Sand Wraith', { columnId: col('mobs', 'Boss'), biomeIds: [B.Desert.id], notes: 'Example: one entry dominates the table.', loot: L([
    ['Gold Coin', 90, 10, 30, null, 'Boss kill only'], ['Ancient Relic', 10, 1, 1, null, 'Boss kill only'],
  ]) });
  add('mobs', 'Wolf', { columnId: col('mobs', 'Neutral'), biomeIds: [B.Forest.id], notes: 'Example: empty loot table.' });
  const R = (n, output, ings) => { I[n].recipe = { output, ingredients: ings.map(([m, qty]) => ({ itemId: I[m].id, qty })) }; };
  R('Iron Sword', 1, [['Iron Ingot', 2], ['Bone', 1]]);
  R('Golden Apple', 1, [['Apple', 1], ['Gold Coin', 8]]);
  R('Torch', 4, [['Bone', 1], ['Rope', 1]]);
  return s;
}

/* Repairs/fills a project object (from storage or a file) so the rest of the app can trust its shape. */
function normalizeState(raw) {
  raw = raw && typeof raw === 'object' ? raw : {};
  const s = createEmptyProject(str(raw.name) || 'Untitled project');
  if (typeof raw.id === 'string') s.id = raw.id;
  s.gameName = str(raw.gameName); s.notes = str(raw.notes);
  if (raw.createdAt) s.createdAt = +raw.createdAt || s.createdAt;
  if (raw.updatedAt) s.updatedAt = +raw.updatedAt || s.updatedAt;
  const keep = parseInt(raw.settings && raw.settings.autoBackupKeep, 10);
  s.settings = { autoBackupKeep: keep >= 1 ? Math.min(500, keep) : 30 };
  if (Array.isArray(raw.categories)) {
    s.categories = raw.categories.filter(c => c && c.id).map(c => ({ id: str(c.id), name: str(c.name) || 'Unnamed', color: validColor(c.color) || colorFor(str(c.name)), description: str(c.description) }));
  }
  if (raw.columns && typeof raw.columns === 'object') {
    for (const k of KINDS) if (Array.isArray(raw.columns[k])) {
      s.columns[k] = raw.columns[k].filter(c => c && c.id).map(c => ({ id: str(c.id), name: str(c.name) || 'Column', color: validColor(c.color) || '#8f9bab' }));
    }
  }
  const catIds = new Set(s.categories.map(c => c.id));
  for (const k of KINDS) {
    const colIds = new Set(s.columns[k].map(c => c.id));
    const seen = new Set();
    s[k] = (Array.isArray(raw[k]) ? raw[k] : []).filter(e => e && typeof e === 'object').map(e => {
      let id = typeof e.id === 'string' && e.id ? e.id : uid(KIND_PREFIX[k]);
      if (seen.has(id)) id = uid(KIND_PREFIX[k]);
      seen.add(id);
      const o = { id, name: str(e.name) || 'Unnamed', imageId: typeof e.imageId === 'string' ? e.imageId : null, notes: str(e.notes), columnId: colIds.has(e.columnId) ? e.columnId : null };
      if (k === 'items') { o.categoryId = catIds.has(e.categoryId) ? e.categoryId : null; o.recipe = e.recipe && typeof e.recipe === 'object' ? e.recipe : null; }
      if (SOURCE_KINDS.includes(k)) { o.biomeIds = Array.isArray(e.biomeIds) ? e.biomeIds.map(String) : []; o.loot = Array.isArray(e.loot) ? e.loot : []; }
      return o;
    });
  }
  const itemIds = new Set(s.items.map(i => i.id));
  for (const it of s.items) it.recipe = normalizeRecipe(it.recipe, itemIds, it.id);
  const biomeIds = new Set(s.biomes.map(b => b.id));
  for (const k of SOURCE_KINDS) for (const src of s[k]) {
    src.biomeIds = [...new Set(src.biomeIds.filter(id => biomeIds.has(id)))];
    src.loot = src.loot.filter(en => en && itemIds.has(en.itemId)).map(normalizeEntry);
  }
  return s;
}
function normalizeEntry(en) {
  const num = (v, d) => { const n = Number(v); return isFinite(n) ? n : d; };
  const min = Math.max(0, Math.round(num(en.min, 1)));
  const max = Math.max(0, Math.round(num(en.max, min)));
  const dc = en.dropChance == null || en.dropChance === '' ? null : clamp(num(en.dropChance, 100), 0, 100);
  return { id: typeof en.id === 'string' && en.id ? en.id : uid('ent'), itemId: en.itemId, weight: Math.max(0, num(en.weight, DEFAULT_WEIGHT)), min, max, dropChance: dc, conditions: str(en.conditions) };
}

/* Crafting recipe of an item: { output: how many it makes, ingredients: [{ itemId, qty }] }, or null. */
function normalizeRecipe(r, itemIds, selfId) {
  if (!r || typeof r !== 'object') return null;
  const seen = new Set();
  const ingredients = (Array.isArray(r.ingredients) ? r.ingredients : []).filter(g => g && itemIds.has(g.itemId) && g.itemId !== selfId && !seen.has(g.itemId) && seen.add(g.itemId))
    .map(g => ({ itemId: g.itemId, qty: Math.max(1, Math.round(Number(g.qty) || 1)) }));
  const output = Math.max(1, Math.round(Number(r.output) || 1));
  return ingredients.length || output > 1 ? { output, ingredients } : null;
}
function newRecipe() { return { output: 1, ingredients: [] }; }
/* Items whose recipe uses itemId as an ingredient. */
function recipesUsing(s, itemId) { return s.items.filter(i => i.recipe && i.recipe.ingredients.some(g => g.itemId === itemId)); }

function buildIndex(s) {
  const ix = { byId: {}, usage: new Map(), cat: new Map(s.categories.map(c => [c.id, c])), col: {} };
  for (const k of KINDS) {
    ix.byId[k] = new Map(s[k].map(e => [e.id, e]));
    ix.col[k] = new Map(s.columns[k].map(c => [c.id, c]));
  }
  for (const k of SOURCE_KINDS) for (const src of s[k]) for (const en of src.loot) {
    if (!ix.usage.has(en.itemId)) ix.usage.set(en.itemId, []);
    ix.usage.get(en.itemId).push({ kind: k, source: src, entry: en });
  }
  return ix;
}

const LEVEL_RANK = { info: 0, warn: 1, error: 2 };
function computeBalance(src, ix) {
  const rows = src.loot.map(en => ({ entry: en, item: ix.byId.items.get(en.itemId), weight: Math.max(0, Number(en.weight) || 0) }));
  const total = rows.reduce((a, r) => a + r.weight, 0);
  for (const r of rows) {
    r.pct = total > 0 ? (r.weight / total) * 100 : 0;
    r.eff = r.entry.dropChance == null ? r.pct : (r.pct * r.entry.dropChance) / 100;
  }
  const warnings = [];
  const W = (level, msg) => warnings.push({ level, msg });
  const nm = r => (r.item ? r.item.name : '(missing item)');
  if (!rows.length) W('warn', 'This loot table is empty — nothing can drop.');
  else if (total === 0) W('error', 'Every entry has a weight of 0 — nothing can drop.');
  for (const r of rows) {
    if (!r.item) W('error', 'An entry points to an item that no longer exists.');
    if (r.weight === 0 && total > 0) W('warn', `"${nm(r)}" has a rarity/weight of 0 and will never be picked.`);
    if (rows.length > 1 && r.pct > 80) W('warn', `"${nm(r)}" takes ${fmtPct(r.pct)} of the table (over 80%).`);
    if (r.entry.dropChance === 0) W('warn', `"${nm(r)}" has a 0% drop chance and will never drop.`);
    if (r.entry.min > r.entry.max) W('error', `"${nm(r)}": minimum quantity (${r.entry.min}) is larger than maximum (${r.entry.max}).`);
    if (r.entry.max === 0) W('warn', `"${nm(r)}": maximum quantity is 0, so it drops nothing.`);
  }
  if (rows.length === 1 && total > 0) W('info', 'Only one entry — it is picked 100% of the time.');
  if (rows.length >= 2 && total > 0 && rows.every(r => r.weight === rows[0].weight)) {
    W('warn', `All ${rows.length} entries have the same rarity (weight ${fmtNum(rows[0].weight)}) — every item is equally likely.`);
  }
  const counts = new Map();
  for (const r of rows) counts.set(r.entry.itemId, (counts.get(r.entry.itemId) || 0) + 1);
  for (const [id, n] of counts) if (n > 1) W('info', `"${ix.byId.items.get(id)?.name || '?'}" appears ${n} times in this table.`);
  const level = warnings.reduce((m, w) => (LEVEL_RANK[w.level] > LEVEL_RANK[m] ? w.level : m), 'info');
  const problemCount = warnings.filter(w => w.level !== 'info').length;
  return { rows, total, warnings, level: problemCount ? level : 'ok', problemCount };
}

function findEntity(s, kind, id) { return s[kind].find(e => e.id === id) || null; }
function findSource(s, id) {
  for (const k of SOURCE_KINDS) { const e = s[k].find(x => x.id === id); if (e) return { kind: k, source: e }; }
  return null;
}
function allSources(s) { return [...s.structures, ...s.mobs]; }

function moveEntity(s, kind, id, columnId, beforeId) {
  const list = s[kind];
  const i = list.findIndex(e => e.id === id);
  if (i < 0) return;
  const [e] = list.splice(i, 1);
  e.columnId = columnId || null;
  if (beforeId && beforeId !== id) {
    const j = list.findIndex(x => x.id === beforeId);
    if (j >= 0) { list.splice(j, 0, e); return; }
  }
  let last = -1;
  list.forEach((x, k) => { if ((x.columnId || null) === (columnId || null)) last = k; });
  list.splice(last >= 0 ? last + 1 : list.length, 0, e);
}

function duplicateEntity(s, kind, id) {
  const list = s[kind];
  const i = list.findIndex(e => e.id === id);
  if (i < 0) return null;
  const c = deepClone(list[i]);
  c.id = uid(KIND_PREFIX[kind]);
  c.name = copyName(list, list[i].name);
  if (c.loot) c.loot = c.loot.map(en => ({ ...en, id: uid('ent') }));
  list.splice(i + 1, 0, c);
  return c.id;
}

function deleteEntity(s, kind, id) {
  s[kind] = s[kind].filter(e => e.id !== id);
  if (kind === 'items') {
    for (const src of allSources(s)) src.loot = src.loot.filter(en => en.itemId !== id);
    for (const it of s.items) if (it.recipe) it.recipe.ingredients = it.recipe.ingredients.filter(g => g.itemId !== id);
  }
  if (kind === 'biomes') for (const src of allSources(s)) src.biomeIds = src.biomeIds.filter(b => b !== id);
}

function itemUsages(s, itemId) {
  const out = [];
  for (const k of SOURCE_KINDS) for (const src of s[k]) {
    const ens = src.loot.filter(en => en.itemId === itemId);
    if (ens.length) out.push({ kind: k, source: src, entries: ens });
  }
  return out;
}
function sourcesInBiome(s, biomeId) { return allSources(s).filter(src => src.biomeIds.includes(biomeId)); }

/* Filter value format: "biome:<id>", "structures:<id>" or "mobs:<id>". */
function sourcesForFilter(s, f) {
  if (!f) return null;
  const i = f.indexOf(':');
  const k = f.slice(0, i), id = f.slice(i + 1);
  if (k === 'biome') return sourcesInBiome(s, id);
  const src = (s[k] || []).find(x => x.id === id);
  return src ? [src] : [];
}

function referencedImageIds(s) {
  const set = new Set();
  for (const k of KINDS) for (const e of s[k]) if (e.imageId) set.add(e.imageId);
  return set;
}

function projectCounts(s) {
  return { items: s.items.length, recipes: s.items.filter(i => i.recipe && i.recipe.ingredients.length).length, mobs: s.mobs.length, structures: s.structures.length, biomes: s.biomes.length, entries: allSources(s).reduce((a, x) => a + x.loot.length, 0) };
}
