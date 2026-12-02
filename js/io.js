'use strict';
/* Export (JSON / CSV / Markdown), project files, and import (validate → align → merge → diff). */

const EXPORT_FORMAT = 'easy-loot-tables-export';
const PROJECT_FORMAT = 'easy-loot-tables-project';

const SCHEMA_DESCRIPTION = [
  'This file describes the loot system of a video game, exported from the Easy Loot Tables app.',
  'Structure: metadata (this block) → items (every item defined once) → biomes → each biome lists its "structures" and "mobs" (together called loot sources) → each source has a "lootTable" whose "entries" say which items it can drop and how often.',
  'An item is defined once in "items" and can appear in many loot tables. Each loot entry refers to an item by its exact "item" name and holds the settings for that item in that one source only (weight, quantity, drop chance, conditions).',
  'A structure or mob that exists in several biomes is listed in full under each of those biomes; the copies are identical. Which biomes a source belongs to is decided by where it is nested. "foundInBiomes" is a read-only convenience list.',
  'Sources that are not in any biome are listed under "sourcesWithoutBiome".',
  '"column" is the tier-list column the user sorted the thing into in the app (for example "Rare" or "Boss"). It is an organizational label and does not affect probability. "Unsorted" means no column.',
  'Read-only fields that are recalculated on import (you do not need to keep them correct when editing): rarity, chancePercent, effectiveChancePercent, totalWeight, entryCount, balanceWarnings, foundInBiomes, usedIn.',
  'An item’s optional "recipe" says how it is crafted: "makes" is how many of the item one craft produces, and each ingredient refers to another item by its exact "item" name with a "quantity". null means the item has no crafting recipe.',
  'To edit and re-import: change names, notes, categories, columns, weights, quantities, drop chances and conditions; add or remove entries, items, sources and biomes. Keep "id" fields unchanged on existing things (they let the app match them); leave "id" out for new things. Item names must be unique. Percentages are written as numbers from 0 to 100.',
];
const PROBABILITY_EXPLANATION = [
  'Each time a source (structure chest or mob) produces loot, the game picks ONE entry from its loot table at random, weighted by "weight".',
  'chancePercent = weight ÷ totalWeight × 100, where totalWeight is the sum of all weights in that same table. Weights are relative: doubling every weight in a table changes nothing.',
  'Rarity is just a friendly name for a weight range (see rarityLevels). A higher weight means more common. Weight 0 means the entry is never picked.',
  'dropChancePercent is optional and separate from rarity. If set, after an entry is picked it actually drops only that percent of the time (an extra independent roll). null means it always drops when picked.',
  'effectiveChancePercent = chancePercent × dropChancePercent ÷ 100 — the overall chance that one roll of the table produces this item.',
  'The quantity dropped is a whole number chosen uniformly between minQuantity and maxQuantity (inclusive).',
  '"conditions" is free text for the designer or programmer (e.g. "only at night", "boss kill only"). The app does not evaluate it.',
];

/* ---------- export ---------- */

function sourceLootSignature(entries) {
  return JSON.stringify(entries.map(e => [normName(e.item), +e.weight, +e.min, +e.max, e.drop == null ? null : +e.drop, str(e.conditions)]));
}

function buildExportObject(s, images, opts = {}) {
  const ix = buildIndex(s);
  const catName = id => ix.cat.get(id)?.name || 'Uncategorized';
  const colName = (k, id) => ix.col[k].get(id)?.name || 'Unsorted';
  const img = e => (opts.includeImages && e.imageId && images && images.get(e.imageId) ? { image: images.get(e.imageId) } : {});
  const biomeName = id => ix.byId.biomes.get(id)?.name;

  const sourceOut = (kind, src) => {
    const b = computeBalance(src, ix);
    return {
      id: src.id,
      name: src.name,
      type: SOURCE_TYPE[kind],
      column: colName(kind, src.columnId),
      notes: src.notes,
      foundInBiomes: src.biomeIds.map(biomeName).filter(Boolean),
      lootTable: {
        totalWeight: round(b.total, 3),
        entryCount: b.rows.length,
        entries: b.rows.map(r => ({
          item: r.item ? r.item.name : '(missing item)',
          itemId: r.entry.itemId,
          category: r.item ? catName(r.item.categoryId) : 'Uncategorized',
          weight: r.weight,
          rarity: rarityOf(r.weight),
          chancePercent: round(r.pct, 3),
          minQuantity: r.entry.min,
          maxQuantity: r.entry.max,
          dropChancePercent: r.entry.dropChance,
          effectiveChancePercent: round(r.eff, 3),
          conditions: r.entry.conditions,
          itemNotes: r.item ? r.item.notes : '',
        })),
        balanceWarnings: b.warnings.filter(w => w.level !== 'info').map(w => w.msg),
      },
      ...img(src),
    };
  };

  const counts = projectCounts(s);
  return {
    metadata: {
      formatName: EXPORT_FORMAT,
      formatVersion: 1,
      projectName: s.name,
      gameName: s.gameName,
      projectNotes: s.notes,
      exportDate: new Date().toISOString(),
      appName: APP_NAME,
      appVersion: APP_VERSION,
      schemaDescription: SCHEMA_DESCRIPTION,
      howProbabilityWorks: PROBABILITY_EXPLANATION,
      rarityLevels: RARITY_BANDS.map(b => ({ rarity: b.name, weightRange: bandRangeText(b), defaultWeight: b.def })),
      categoryDefinitions: s.categories.map(c => ({ name: c.name, description: c.description, color: c.color })),
      boardColumns: Object.fromEntries(KINDS.map(k => [k, s.columns[k].map(c => ({ name: c.name, color: c.color }))])),
      counts: { biomes: counts.biomes, structures: counts.structures, mobs: counts.mobs, items: counts.items, lootEntries: counts.entries, craftingRecipes: counts.recipes },
      imagesIncluded: !!opts.includeImages,
    },
    items: s.items.map(it => ({
      id: it.id,
      name: it.name,
      category: catName(it.categoryId),
      column: colName('items', it.columnId),
      notes: it.notes,
      usedIn: (ix.usage.get(it.id) || []).map(u => `${u.source.name} (${SOURCE_TYPE[u.kind]})`).filter((v, i, a) => a.indexOf(v) === i),
      recipe: it.recipe && it.recipe.ingredients.length ? { makes: it.recipe.output, ingredients: it.recipe.ingredients.map(g => ({ item: ix.byId.items.get(g.itemId)?.name || '(missing item)', quantity: g.qty })) } : null,
      ...img(it),
    })),
    biomes: s.biomes.map(b => ({
      id: b.id,
      name: b.name,
      column: colName('biomes', b.columnId),
      notes: b.notes,
      structures: s.structures.filter(x => x.biomeIds.includes(b.id)).map(x => sourceOut('structures', x)),
      mobs: s.mobs.filter(x => x.biomeIds.includes(b.id)).map(x => sourceOut('mobs', x)),
      ...img(b),
    })),
    sourcesWithoutBiome: {
      structures: s.structures.filter(x => !x.biomeIds.length).map(x => sourceOut('structures', x)),
      mobs: s.mobs.filter(x => !x.biomeIds.length).map(x => sourceOut('mobs', x)),
    },
  };
}
function exportJSON(s, images, opts) { return JSON.stringify(buildExportObject(s, images, opts), null, 2); }

function csvCell(v) {
  const t = v == null ? '' : String(v);
  return /[",\n\r]/.test(t) || /^[=+\-@]/.test(t) ? '"' + (/^[=+\-@]/.test(t) ? "'" : '') + t.replace(/"/g, '""') + '"' : t;
}
function exportCSV(s) {
  const ix = buildIndex(s);
  const head = ['Biomes', 'Source Type', 'Source', 'Source Column', 'Item', 'Category', 'Weight', 'Rarity', 'Chance %', 'Min Qty', 'Max Qty', 'Drop Chance %', 'Effective Chance %', 'Conditions', 'Item Notes', 'Source Notes'];
  const rows = [head];
  const catName = id => ix.cat.get(id)?.name || 'Uncategorized';
  for (const k of SOURCE_KINDS) for (const src of s[k]) {
    const biomes = src.biomeIds.map(id => ix.byId.biomes.get(id)?.name).filter(Boolean).join('; ');
    const col = ix.col[k].get(src.columnId)?.name || 'Unsorted';
    const b = computeBalance(src, ix);
    if (!b.rows.length) rows.push([biomes, SOURCE_TYPE[k], src.name, col, '(empty loot table)', '', '', '', '', '', '', '', '', '', '', src.notes]);
    for (const r of b.rows) {
      rows.push([biomes, SOURCE_TYPE[k], src.name, col, r.item?.name, catName(r.item?.categoryId), fmtNum(r.weight), rarityOf(r.weight), round(r.pct, 3), r.entry.min, r.entry.max,
        r.entry.dropChance == null ? '' : r.entry.dropChance, round(r.eff, 3), r.entry.conditions, r.item?.notes, src.notes]);
    }
  }
  for (const it of s.items) if (!ix.usage.has(it.id)) {
    rows.push(['', '', '(not in any loot table)', '', it.name, catName(it.categoryId), '', '', '', '', '', '', '', '', it.notes, '']);
  }
  return '﻿' + rows.map(r => r.map(csvCell).join(',')).join('\r\n');
}

function mdCell(v) { return String(v ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim(); }
function exportMarkdown(s) {
  const ix = buildIndex(s);
  const catName = id => ix.cat.get(id)?.name || 'Uncategorized';
  const L = [];
  L.push(`# ${s.name} — Loot Tables`, '');
  L.push(`> Exported from ${APP_NAME} ${APP_VERSION} on ${new Date().toISOString().slice(0, 10)}.` + (s.gameName ? ` Game: **${s.gameName}**.` : ''));
  if (s.notes) L.push('', s.notes);
  L.push('', '## How to read these tables', '');
  PROBABILITY_EXPLANATION.forEach(p => L.push('- ' + p));
  L.push('', '**Rarity levels:** ' + RARITY_BANDS.map(b => `${b.name} (weight ${bandRangeText(b)})`).join(', ') + '.', '');
  L.push('## Categories', '', '| Category | Description |', '|---|---|');
  s.categories.forEach(c => L.push(`| ${mdCell(c.name)} | ${mdCell(c.description)} |`));
  L.push('', `## Items (${s.items.length})`, '');
  const groups = [...s.categories.map(c => [c.id, c.name]), [null, 'Uncategorized']];
  for (const [cid, cname] of groups) {
    const its = s.items.filter(i => (i.categoryId || null) === cid);
    if (!its.length) continue;
    L.push(`### ${cname}`, '');
    for (const it of its) {
      const used = (ix.usage.get(it.id) || []).length;
      L.push(`- **${mdCell(it.name)}**` + (it.notes ? ` — ${mdCell(it.notes)}` : '') + (used ? '' : ' _(not in any loot table)_'));
    }
    L.push('');
  }
  const crafted = s.items.filter(i => i.recipe && i.recipe.ingredients.length);
  if (crafted.length) {
    L.push(`## Crafting recipes (${crafted.length})`, '', '| Item | Makes | Ingredients |', '|---|---:|---|');
    for (const it of crafted) L.push(`| ${mdCell(it.name)} | ${it.recipe.output} | ${it.recipe.ingredients.map(g => `${g.qty}× ${mdCell(ix.byId.items.get(g.itemId)?.name || '?')}`).join(', ')} |`);
    L.push('');
  }
  const printed = new Map();
  const source = (kind, src, here) => {
    const label = `${KIND_LABEL[kind]}: ${src.name}`;
    if (printed.has(src.id)) { L.push(`#### ${label}`, '', `_Same loot table as listed under ${printed.get(src.id)}._`, ''); return; }
    printed.set(src.id, here);
    const b = computeBalance(src, ix);
    const others = src.biomeIds.map(id => ix.byId.biomes.get(id)?.name).filter(n => n && n !== here);
    L.push(`#### ${label}`, '');
    if (others.length) L.push(`_Also found in: ${others.join(', ')}._`, '');
    if (src.notes) L.push(src.notes, '');
    if (!b.rows.length) { L.push('_Empty loot table._', ''); return; }
    L.push(`Total weight: ${fmtNum(b.total)}`, '');
    L.push('| Item | Category | Weight | Rarity | Chance | Quantity | Drop chance | Overall chance | Conditions |', '|---|---|---:|---|---:|---|---:|---:|---|');
    for (const r of [...b.rows].sort((a, c) => c.pct - a.pct)) {
      const q = r.entry.min === r.entry.max ? String(r.entry.min) : `${r.entry.min}–${r.entry.max}`;
      L.push(`| ${mdCell(r.item?.name)} | ${mdCell(catName(r.item?.categoryId))} | ${fmtNum(r.weight)} | ${rarityOf(r.weight)} | ${fmtPct(r.pct)} | ${q} | ${r.entry.dropChance == null ? '—' : r.entry.dropChance + '%'} | ${fmtPct(r.eff)} | ${mdCell(r.entry.conditions)} |`);
    }
    const warn = b.warnings.filter(w => w.level !== 'info');
    if (warn.length) { L.push(''); warn.forEach(w => L.push(`> ⚠ ${w.msg}`)); }
    L.push('');
  };
  L.push('## Biomes', '');
  for (const bm of s.biomes) {
    L.push(`### ${bm.name}`, '');
    if (bm.notes) L.push(bm.notes, '');
    const st = s.structures.filter(x => x.biomeIds.includes(bm.id)), mb = s.mobs.filter(x => x.biomeIds.includes(bm.id));
    if (!st.length && !mb.length) L.push('_No structures or mobs._', '');
    st.forEach(x => source('structures', x, bm.name));
    mb.forEach(x => source('mobs', x, bm.name));
  }
  const loose = [...s.structures.filter(x => !x.biomeIds.length).map(x => ['structures', x]), ...s.mobs.filter(x => !x.biomeIds.length).map(x => ['mobs', x])];
  if (loose.length) {
    L.push('## Sources without a biome', '');
    loose.forEach(([k, x]) => source(k, x, '(no biome)'));
  }
  return L.join('\n');
}

/* Full-fidelity project file (with embedded pictures). */
function buildProjectFile(s, images) {
  const imgs = {};
  for (const id of referencedImageIds(s)) if (images.get(id)) imgs[id] = images.get(id);
  return JSON.stringify({ format: PROJECT_FORMAT, formatVersion: 1, appName: APP_NAME, appVersion: APP_VERSION, savedAt: new Date().toISOString(), project: s, images: imgs });
}

/* ---------- import ---------- */

function parseImportText(text, current) {
  let o;
  try { o = JSON.parse(String(text).replace(/^﻿/, '')); } catch (e) {
    return { errors: [`This is not valid JSON: ${e.message}. Only the app's own JSON export or project file can be imported.`], warnings: [] };
  }
  if (!o || typeof o !== 'object' || Array.isArray(o)) return { errors: ['The file must contain a JSON object at the top level.'], warnings: [] };
  if (o.format === PROJECT_FORMAT) return parseProjectFile(o);
  if (o.metadata || o.biomes || o.items) return parseExportObject(o, current);
  return { errors: ['This JSON file does not look like an Easy Loot Tables export (no "metadata", "items" or "biomes" found).'], warnings: [] };
}

function parseProjectFile(o) {
  const errors = [], warnings = [];
  const p = o.project;
  if (!p || typeof p !== 'object') return { errors: ['Project file has no "project" section.'], warnings };
  for (const k of KINDS) if (p[k] != null && !Array.isArray(p[k])) errors.push(`"project.${k}" must be a list.`);
  if (errors.length) return { errors, warnings };
  const itemIds = new Set((p.items || []).map(i => i && i.id));
  const seenIds = new Set();
  (p.items || []).forEach((it, i) => {
    if (!it || typeof it !== 'object') { errors.push(`Item ${i + 1} is not an object.`); return; }
    if (seenIds.has(it.id)) errors.push(`Item "${it.name}" has the same id (${it.id}) as another item.`);
    seenIds.add(it.id);
  });
  for (const k of SOURCE_KINDS) (p[k] || []).forEach((src, i) => {
    if (src && src.loot != null && !Array.isArray(src.loot)) errors.push(`${KIND_LABEL[k]} "${src.name || '#' + (i + 1)}": "loot" must be a list.`);
    (src && Array.isArray(src.loot) ? src.loot : []).forEach((en, j) => {
      if (!en || !itemIds.has(en.itemId)) errors.push(`${KIND_LABEL[k]} "${src.name || '#' + (i + 1)}", entry ${j + 1} references an item that doesn't exist.`);
    });
  });
  const images = new Map();
  if (o.images && typeof o.images === 'object') for (const [id, d] of Object.entries(o.images)) if (typeof d === 'string' && d.startsWith('data:image/')) images.set(id, d);
  const incoming = normalizeState(p);
  for (const k of KINDS) for (const e of incoming[k]) if (e.imageId && !images.has(e.imageId)) warnings.push(`Picture for ${KIND_LABEL[k].toLowerCase()} "${e.name}" is missing from the file.`);
  return { format: 'project', incoming, images, errors, warnings };
}

function parseExportObject(o, current) {
  const errors = [], warnings = [];
  const md = o.metadata && typeof o.metadata === 'object' ? o.metadata : {};
  if (!o.metadata) warnings.push('No "metadata" block found — using defaults for categories and columns.');
  const st = createEmptyProject(str(md.projectName).trim() || 'Imported project');
  st.categories = [];
  st.columns = { items: [], mobs: [], structures: [], biomes: [] };
  st.gameName = str(md.gameName);
  st.notes = str(md.projectNotes);
  const images = new Map();

  // Categories
  const catByName = new Map();
  const addCat = (name, color, description) => { const c = { id: uid('cat'), name, color: validColor(color) || colorFor(name), description: str(description) }; st.categories.push(c); catByName.set(normName(name), c); return c; };
  if (md.categoryDefinitions != null && !Array.isArray(md.categoryDefinitions)) errors.push('"metadata.categoryDefinitions" must be a list.');
  (Array.isArray(md.categoryDefinitions) ? md.categoryDefinitions : (o.metadata ? [] : DEFAULT_CATEGORIES.map(([n, c, d]) => ({ name: n, color: c, description: d })))).forEach((c, i) => {
    const name = str(typeof c === 'string' ? c : c?.name).trim();
    if (!name) { errors.push(`Category definition ${i + 1} has no name.`); return; }
    if (normName(name) === 'uncategorized') return;
    if (catByName.has(normName(name))) { warnings.push(`Category "${name}" is defined twice; the first definition is used.`); return; }
    addCat(name, c?.color, c?.description);
  });
  const getCat = (name, where) => {
    name = str(name).trim();
    if (!name || normName(name) === 'uncategorized') return null;
    let c = catByName.get(normName(name));
    if (!c) { c = addCat(name); warnings.push(`${where} uses category "${name}", which is not in categoryDefinitions — it will be created.`); }
    return c.id;
  };

  // Board columns
  const bc = md.boardColumns && typeof md.boardColumns === 'object' ? md.boardColumns : {};
  const addCol = (k, name, color) => { const c = { id: uid('col'), name, color: validColor(color) || '#8f9bab' }; st.columns[k].push(c); return c; };
  for (const k of KINDS) (Array.isArray(bc[k]) ? bc[k] : []).forEach(c => {
    const name = str(typeof c === 'string' ? c : c?.name).trim();
    if (!name || normName(name) === 'unsorted' || st.columns[k].some(x => normName(x.name) === normName(name))) return;
    addCol(k, name, c?.color);
  });
  const getCol = (k, name, where) => {
    name = str(name).trim();
    if (!name || normName(name) === 'unsorted') return null;
    let c = st.columns[k].find(x => normName(x.name) === normName(name));
    if (!c) { c = addCol(k, name); warnings.push(`${where} is in column "${name}", which is not in boardColumns — it will be created.`); }
    return c.id;
  };

  const takeImage = e => {
    if (typeof e.image === 'string' && e.image.startsWith('data:image/')) { const id = 'img_' + hashString(e.image); images.set(id, e.image); return id; }
    return null;
  };
  const usedIds = new Set();
  const takeId = (id, prefix) => {
    id = typeof id === 'string' && id.trim() ? id.trim() : null;
    if (!id || usedIds.has(id)) id = uid(prefix);
    usedIds.add(id);
    return id;
  };
  const isObj = v => v && typeof v === 'object' && !Array.isArray(v);

  // Items
  const itemByName = new Map(), itemByOrigId = new Map();
  if (o.items != null && !Array.isArray(o.items)) errors.push('"items" must be a list.');
  (Array.isArray(o.items) ? o.items : []).forEach((it, i) => {
    const where = `Item ${i + 1}`;
    if (!isObj(it)) { errors.push(`${where} is not an object.`); return; }
    const name = str(it.name).trim();
    if (!name) { errors.push(`${where} has no name.`); return; }
    if (itemByName.has(normName(name))) { errors.push(`Item name "${name}" is used more than once (item ${i + 1}). Item names must be unique because loot entries refer to items by name.`); return; }
    const item = { id: takeId(it.id, 'item'), name, imageId: takeImage(it), notes: str(it.notes), columnId: getCol('items', it.column, `Item "${name}"`), categoryId: getCat(it.category, `Item "${name}"`) };
    st.items.push(item);
    itemByName.set(normName(name), item);
    if (typeof it.id === 'string') {
      if (itemByOrigId.has(it.id)) warnings.push(`Item "${name}" has the same id as "${itemByOrigId.get(it.id).name}"; it gets a new id. Loot entries should refer to items by name.`);
      else itemByOrigId.set(it.id, item);
    }
  });

  // Crafting recipes (ingredients refer to items by name)
  (Array.isArray(o.items) ? o.items : []).forEach(it => {
    if (!isObj(it) || it.recipe == null) return;
    const item = itemByName.get(normName(str(it.name).trim()));
    if (!item || item.recipe) return;
    const r = it.recipe, where = `Item "${item.name}" recipe`;
    if (!isObj(r)) { errors.push(`${where} must be an object with "makes" and "ingredients", or null.`); return; }
    if (r.ingredients != null && !Array.isArray(r.ingredients)) { errors.push(`${where}: "ingredients" must be a list.`); return; }
    const ingredients = [];
    (r.ingredients || []).forEach((g, j) => {
      const nm = str(isObj(g) ? g.item : g).trim();
      const ref = itemByName.get(normName(nm));
      if (!ref) { errors.push(`${where}, ingredient ${j + 1} refers to item "${nm}", which is not in "items".`); return; }
      if (ref === item) { warnings.push(`${where} lists the item itself as an ingredient; that ingredient is skipped.`); return; }
      if (ingredients.some(x => x.itemId === ref.id)) { warnings.push(`${where} lists "${ref.name}" twice; only the first is kept.`); return; }
      const q = Number(isObj(g) ? g.quantity : 1);
      ingredients.push({ itemId: ref.id, qty: isFinite(q) && q >= 1 ? Math.round(q) : 1 });
    });
    const out = Number(r.makes);
    item.recipe = { output: isFinite(out) && out >= 1 ? Math.round(out) : 1, ingredients };
  });

  // Biomes and the sources nested in them
  const groups = new Map(); // key -> { kind, copies: [{ raw, biomeId, where }] }
  const collect = (kind, list, biomeId, whereBase) => {
    if (list == null) return;
    if (!Array.isArray(list)) { errors.push(`${whereBase}: "${kind}" must be a list.`); return; }
    list.forEach((raw, i) => {
      const where = `${whereBase} › ${KIND_LABEL[kind]} ${i + 1}`;
      if (!isObj(raw)) { errors.push(`${where} is not an object.`); return; }
      const name = str(raw.name).trim();
      if (!name) { errors.push(`${where} has no name.`); return; }
      const key = kind + ':' + (typeof raw.id === 'string' && raw.id.trim() ? 'id:' + raw.id.trim() : 'name:' + normName(name));
      if (!groups.has(key)) groups.set(key, { kind, copies: [] });
      groups.get(key).copies.push({ raw, biomeId, where: `${whereBase} › ${KIND_LABEL[kind]} "${name}"` });
    });
  };
  const biomeNames = new Set();
  if (o.biomes != null && !Array.isArray(o.biomes)) errors.push('"biomes" must be a list.');
  (Array.isArray(o.biomes) ? o.biomes : []).forEach((b, i) => {
    if (!isObj(b)) { errors.push(`Biome ${i + 1} is not an object.`); return; }
    const name = str(b.name).trim();
    if (!name) { errors.push(`Biome ${i + 1} has no name.`); return; }
    if (biomeNames.has(normName(name))) errors.push(`Biome name "${name}" is used more than once.`);
    biomeNames.add(normName(name));
    const biome = { id: takeId(b.id, 'biome'), name, imageId: takeImage(b), notes: str(b.notes), columnId: getCol('biomes', b.column, `Biome "${name}"`) };
    st.biomes.push(biome);
    collect('structures', b.structures, biome.id, `Biome "${name}"`);
    collect('mobs', b.mobs, biome.id, `Biome "${name}"`);
  });
  const swb = o.sourcesWithoutBiome;
  if (swb != null) {
    if (!isObj(swb)) errors.push('"sourcesWithoutBiome" must be an object with "structures" and "mobs" lists.');
    else { collect('structures', swb.structures, null, 'Sources without biome'); collect('mobs', swb.mobs, null, 'Sources without biome'); }
  }

  const parseEntries = (raw, where) => {
    const lt = raw.lootTable;
    let list;
    if (lt == null) list = Array.isArray(raw.entries) ? raw.entries : [];
    else if (Array.isArray(lt)) list = lt;
    else if (isObj(lt) && (lt.entries == null || Array.isArray(lt.entries))) list = lt.entries || [];
    else { errors.push(`${where}: "lootTable.entries" must be a list.`); return []; }
    const out = [];
    list.forEach((e, i) => {
      const ew = `${where} › entry ${i + 1}`;
      if (!isObj(e)) { errors.push(`${ew} is not an object.`); return; }
      let item = null;
      if (e.item != null && str(e.item).trim()) item = itemByName.get(normName(e.item));
      if (!item && typeof e.itemId === 'string') item = itemByOrigId.get(e.itemId);
      if (!item) { errors.push(`${ew} references an item ${e.item != null ? `"${e.item}"` : `with id "${e.itemId}"`} that doesn't exist in the "items" list.`); return; }
      const label = `${ew} ("${item.name}")`;
      let w = e.weight;
      if (w == null || w === '') {
        const b = bandByName(e.rarity);
        if (b) { w = b.def; warnings.push(`${label} has no weight; using ${b.def} from its rarity "${b.name}".`); }
        else { errors.push(`${label} has no weight.`); return; }
      }
      w = Number(w);
      if (!isFinite(w) || w < 0) { errors.push(`${label}: weight must be a number of 0 or more (got ${JSON.stringify(e.weight)}).`); return; }
      const qty = (v, d) => (v == null || v === '' ? d : Number(v));
      const min = qty(e.minQuantity ?? e.min, 1), max = qty(e.maxQuantity ?? e.max, min);
      if (!Number.isInteger(min) || min < 0) { errors.push(`${label}: minQuantity must be a whole number of 0 or more.`); return; }
      if (!Number.isInteger(max) || max < 0) { errors.push(`${label}: maxQuantity must be a whole number of 0 or more.`); return; }
      if (min > max) { errors.push(`${label}: minQuantity (${min}) is larger than maxQuantity (${max}).`); return; }
      let dc = e.dropChancePercent ?? e.dropChance ?? null;
      if (dc === '') dc = null;
      if (dc != null) {
        dc = Number(String(dc).replace('%', '').trim());
        if (!isFinite(dc) || dc < 0 || dc > 100) { errors.push(`${label}: dropChancePercent must be between 0 and 100, or null.`); return; }
      }
      out.push({ id: uid('ent'), itemId: item.id, weight: w, min, max, dropChance: dc, conditions: str(e.conditions) });
    });
    return out;
  };

  // Resolve sources that appear in several biomes into one.
  const simple = entries => sourceLootSignature(entries.map(en => ({ item: st.items.find(i => i.id === en.itemId)?.name, weight: en.weight, min: en.min, max: en.max, drop: en.dropChance, conditions: en.conditions })));
  const curSig = (kind, raw) => {
    if (!current) return null;
    const cs = (typeof raw.id === 'string' && current[kind].find(x => x.id === raw.id)) || current[kind].find(x => normName(x.name) === normName(raw.name));
    if (!cs) return null;
    const cix = new Map(current.items.map(i => [i.id, i.name]));
    return JSON.stringify([str(cs.notes), sourceLootSignature(cs.loot.map(en => ({ item: cix.get(en.itemId), weight: en.weight, min: en.min, max: en.max, drop: en.dropChance, conditions: en.conditions })))]);
  };
  const namesSeen = { structures: new Map(), mobs: new Map() };
  for (const [, g] of groups) {
    const parsed = g.copies.map(c => {
      const ents = parseEntries(c.raw, c.where);
      return { ...c, entries: ents, sig: JSON.stringify([str(c.raw.notes), simple(ents)]) };
    });
    let chosen = parsed[0];
    const distinct = [...new Set(parsed.map(p => p.sig))];
    if (distinct.length > 1) {
      const cs = curSig(g.kind, parsed[0].raw);
      const changed = parsed.filter(p => p.sig !== cs);
      const changedDistinct = [...new Set(changed.map(p => p.sig))];
      chosen = changed.length ? changed[changed.length - 1] : parsed[0];
      warnings.push(`${KIND_LABEL[g.kind]} "${chosen.raw.name}" appears in several biomes with different contents. ` +
        (changedDistinct.length > 1 ? `The copies disagree with each other; using the one under ${chosen.where.split(' › ')[0]}.` : `Using the edited copy (${chosen.where.split(' › ')[0]}).`));
    }
    const raw = chosen.raw;
    const name = str(raw.name).trim();
    const nk = normName(name);
    if (namesSeen[g.kind].has(nk)) warnings.push(`Two different ${KIND_PLURAL[g.kind].toLowerCase()} are named "${name}". They are kept separate.`);
    namesSeen[g.kind].set(nk, true);
    const biomeIds = [...new Set(g.copies.map(c => c.biomeId).filter(Boolean))];
    const srcColumn = g.copies.map(c => c.raw.column).find(v => v != null);
    st[g.kind].push({
      id: takeId(raw.id, KIND_PREFIX[g.kind]), name, imageId: takeImage(raw) || g.copies.map(c => takeImage(c.raw)).find(Boolean) || null,
      notes: str(raw.notes), columnId: getCol(g.kind, srcColumn, `${KIND_LABEL[g.kind]} "${name}"`), biomeIds, loot: chosen.entries,
    });
  }
  if (!st.items.length && !st.biomes.length && !groups.size && !errors.length) warnings.push('The file contains no items, biomes, structures or mobs.');
  return { format: 'export', incoming: st, images, errors, warnings };
}

/* Re-map incoming ids onto the current project's ids when names match, so merge/replace keep pictures and identities. */
function alignIds(inc, cur) {
  const align = (incList, curList) => {
    const curIds = new Set(curList.map(x => x.id));
    const byName = new Map();
    curList.forEach(x => { if (!byName.has(normName(x.name))) byName.set(normName(x.name), x); });
    const claimed = new Set(incList.filter(x => curIds.has(x.id)).map(x => x.id));
    const m = new Map();
    for (const x of incList) {
      if (curIds.has(x.id)) continue;
      const c = byName.get(normName(x.name));
      if (c && !claimed.has(c.id)) { m.set(x.id, c.id); claimed.add(c.id); x.id = c.id; }
    }
    return m;
  };
  const re = (m, id) => (id != null && m.has(id) ? m.get(id) : id);
  const catMap = align(inc.categories, cur.categories);
  const colMaps = {};
  for (const k of KINDS) colMaps[k] = align(inc.columns[k], cur.columns[k]);
  const maps = {};
  for (const k of KINDS) maps[k] = align(inc[k], cur[k]);
  for (const k of KINDS) for (const e of inc[k]) e.columnId = re(colMaps[k], e.columnId);
  for (const it of inc.items) {
    it.categoryId = re(catMap, it.categoryId);
    if (it.recipe) for (const g of it.recipe.ingredients) g.itemId = re(maps.items, g.itemId);
  }
  for (const k of SOURCE_KINDS) for (const src of inc[k]) {
    src.biomeIds = src.biomeIds.map(id => re(maps.biomes, id));
    for (const en of src.loot) en.itemId = re(maps.items, en.itemId);
  }
  return inc;
}

function carryImages(out, cur) {
  for (const k of KINDS) {
    const m = new Map(cur[k].map(e => [e.id, e.imageId]));
    for (const e of out[k]) if (!e.imageId && m.get(e.id)) e.imageId = m.get(e.id);
  }
}

/* mode: 'replace' | 'merge' | 'new'. Returns a new project object; does not touch `cur`. */
function combineProjects(cur, incoming, mode) {
  const inc = alignIds(deepClone(incoming), cur);
  let out;
  if (mode === 'replace') {
    out = inc;
    out.id = cur.id; out.name = cur.name; out.createdAt = cur.createdAt; out.settings = deepClone(cur.settings);
    carryImages(out, cur);
  } else if (mode === 'new') {
    out = inc;
    out.id = uid('proj'); out.createdAt = Date.now();
    carryImages(out, cur);
  } else {
    out = deepClone(cur);
    const upsert = (list, x, keepImage) => {
      const ex = list.find(e => e.id === x.id);
      if (!ex) { list.push(x); return; }
      const img = ex.imageId;
      Object.assign(ex, x);
      if (keepImage && !x.imageId) ex.imageId = img;
    };
    for (const c of inc.categories) upsert(out.categories, c);
    for (const k of KINDS) for (const c of inc.columns[k]) upsert(out.columns[k], c);
    for (const k of KINDS) for (const e of inc[k]) upsert(out[k], e, true);
    if (inc.gameName) out.gameName = inc.gameName;
    if (inc.notes) out.notes = inc.notes;
  }
  out.updatedAt = Date.now();
  return normalizeState(out);
}

/* Human-readable list of differences between two projects (a = before, b = after). */
function diffProjects(a, b) {
  const res = { kinds: {}, categories: { added: [], removed: [], changed: [] }, project: [], total: 0 };
  if (a.name !== b.name) res.project.push(`project name “${a.name}” → “${b.name}”`);
  if (a.gameName !== b.gameName) res.project.push('game name changed');
  if (a.notes !== b.notes) res.project.push('project notes changed');
  for (const k of KINDS) {
    const cn = s => JSON.stringify(s.columns[k].map(c => [c.name, c.color]));
    if (cn(a) !== cn(b)) res.project.push(`${KIND_LABEL[k].toLowerCase()} board columns changed`);
  }
  res.total += res.project.length;
  const ixA = buildIndex(a), ixB = buildIndex(b);
  const catName = (ix, id) => ix.cat.get(id)?.name || 'Uncategorized';
  const colName = (ix, k, id) => ix.col[k].get(id)?.name || 'Unsorted';
  for (const k of KINDS) {
    const am = new Map(a[k].map(e => [e.id, e])), bm = new Map(b[k].map(e => [e.id, e]));
    const r = { added: b[k].filter(e => !am.has(e.id)).map(e => e.name), removed: a[k].filter(e => !bm.has(e.id)).map(e => e.name), changed: [] };
    for (const e of b[k]) {
      const o = am.get(e.id);
      if (!o) continue;
      const d = [];
      if (o.name !== e.name) d.push(`renamed from "${o.name}"`);
      if (o.notes !== e.notes) d.push('notes changed');
      if ((o.imageId || null) !== (e.imageId || null)) d.push('picture changed');
      if (colName(ixA, k, o.columnId) !== colName(ixB, k, e.columnId)) d.push(`column ${colName(ixA, k, o.columnId)} → ${colName(ixB, k, e.columnId)}`);
      if (k === 'items' && catName(ixA, o.categoryId) !== catName(ixB, e.categoryId)) d.push(`category ${catName(ixA, o.categoryId)} → ${catName(ixB, e.categoryId)}`);
      if (k === 'items') {
        const rs = (ix, it) => (it.recipe && it.recipe.ingredients.length ? JSON.stringify([it.recipe.output, it.recipe.ingredients.map(g => [ix.byId.items.get(g.itemId)?.name, g.qty])]) : '');
        if (rs(ixA, o) !== rs(ixB, e)) d.push('crafting recipe changed');
      }
      if (SOURCE_KINDS.includes(k)) {
        const bn = (ix, ids) => ids.map(id => ix.byId.biomes.get(id)?.name).filter(Boolean).sort().join(', ') || 'none';
        if (bn(ixA, o.biomeIds) !== bn(ixB, e.biomeIds)) d.push(`biomes: ${bn(ixA, o.biomeIds)} → ${bn(ixB, e.biomeIds)}`);
        const key = (ix, en) => ix.byId.items.get(en.itemId)?.name || en.itemId;
        const sig = en => JSON.stringify([+en.weight, en.min, en.max, en.dropChance, en.conditions]);
        const ga = new Map(), gb = new Map();
        o.loot.forEach(en => { const kk = key(ixA, en); ga.set(kk, [...(ga.get(kk) || []), sig(en)]); });
        e.loot.forEach(en => { const kk = key(ixB, en); gb.set(kk, [...(gb.get(kk) || []), sig(en)]); });
        let add = 0, rem = 0, chg = 0;
        for (const [kk, v] of gb) { if (!ga.has(kk)) add += v.length; else if (v.join('|') !== ga.get(kk).join('|')) chg++; }
        for (const [kk, v] of ga) if (!gb.has(kk)) rem += v.length;
        if (add || rem || chg) d.push('loot: ' + [add && `+${add} added`, rem && `−${rem} removed`, chg && `${chg} changed`].filter(Boolean).join(', '));
      }
      if (d.length) r.changed.push({ name: e.name, details: d });
    }
    res.kinds[k] = r;
    res.total += r.added.length + r.removed.length + r.changed.length;
  }
  const ca = new Map(a.categories.map(c => [c.id, c])), cb = new Map(b.categories.map(c => [c.id, c]));
  res.categories.added = b.categories.filter(c => !ca.has(c.id)).map(c => c.name);
  res.categories.removed = a.categories.filter(c => !cb.has(c.id)).map(c => c.name);
  res.categories.changed = b.categories.filter(c => ca.has(c.id) && JSON.stringify(ca.get(c.id)) !== JSON.stringify(c)).map(c => c.name);
  res.total += res.categories.added.length + res.categories.removed.length + res.categories.changed.length;
  return res;
}
