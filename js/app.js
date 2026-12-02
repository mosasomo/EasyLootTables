'use strict';
/* App core: state, undo/redo, persistence (autosave, backups, linked project file), theme, top-level render + init. */

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

let state = null;
const images = new Map();          // imageId -> dataURL (never pruned during a session, so undo can bring pictures back)
const imgUrls = new Map();         // imageId -> blob: URL (fast rendering)
const persistedImages = new Set(); // imageIds known to be in IndexedDB
let version = 0, _ix = null, _ixVer = -1;

const HISTORY_LIMIT = 300;
const AUTO_BACKUP_INTERVAL = 60 * 1000;
const history = { undo: [], redo: [], lastKey: null, lastTime: 0 };
const save = { dirty: false, saving: false, pending: false, pendingOpts: null, error: null, lastAutoBackup: 0, lastSavedAt: 0 };
const canLinkFiles = typeof window.showSaveFilePicker === 'function';
const fileLink = { handle: null, status: 'none', name: '', error: '' };

const ui = {
  tab: 'items',
  selected: null, // { kind, id }
  filters: { cats: new Set(), q: '', source: '', wMin: 0, wMax: null },
  panelWide: false,
  balanceOnlyProblems: false,
  czSuggest: null, // AI category suggestions: Map<itemId, { catId, p }> (not saved)
  czAiBusy: null,  // progress text while the AI runs
  czView: { sort: 'order', show: 'all', min: 0 }, // Uncategorized pane: sort / filter by the AI suggestions
};

function ix() { if (_ixVer !== version) { _ix = buildIndex(state); _ixVer = version; } return _ix; }

/* ---------- undo / redo ---------- */

/** Every change to the project goes through act(). Returns a token identifying the undo step. */
function act(label, fn, opts = {}) {
  const now = Date.now();
  const coalesce = opts.coalesce && opts.coalesce === history.lastKey && now - history.lastTime < 2500 && history.undo.length;
  let token;
  if (!coalesce) {
    token = uid('h');
    history.undo.push({ label, json: JSON.stringify(state), token, sel: ui.selected });
    if (history.undo.length > HISTORY_LIMIT) history.undo.shift();
  } else {
    const top = history.undo[history.undo.length - 1];
    top.label = label; // keep the label current, e.g. "Rename to "Iron Sword"" while typing
    token = top.token;
  }
  history.lastKey = opts.coalesce || null;
  history.lastTime = now;
  history.redo.length = 0;
  const r = fn(state);
  if (r && typeof r === 'object' && r !== state && Array.isArray(r.items)) state = r;
  state.updatedAt = now;
  version++;
  markDirty();
  if (opts.render === false) { renderTopbar(); scheduleLightRender(); } else render();
  return token;
}
function undo() {
  const h = history.undo.pop();
  if (!h) { toast('Nothing to undo', { timeout: 1500 }); return; }
  history.redo.push({ label: h.label, json: JSON.stringify(state), token: h.token, sel: ui.selected });
  state = JSON.parse(h.json);
  ui.selected = h.sel;
  afterHistoryJump('Undid: ' + h.label);
}
function redo() {
  const h = history.redo.pop();
  if (!h) { toast('Nothing to redo', { timeout: 1500 }); return; }
  history.undo.push({ label: h.label, json: JSON.stringify(state), token: h.token, sel: ui.selected });
  state = JSON.parse(h.json);
  ui.selected = h.sel; // selection as it was right after the original action
  afterHistoryJump('Redid: ' + h.label);
}
function afterHistoryJump(msg) {
  history.lastKey = null;
  version++;
  ensureSelectionValid();
  markDirty();
  render();
  toast(msg, { timeout: 1800 });
}
function undoStep(token) {
  if (history.undo.length && history.undo[history.undo.length - 1].token === token) undo();
  else toast('Other changes were made since then — use Undo (Ctrl+Z) to step back.', { type: 'warn' });
}
function resetHistory() { history.undo = []; history.redo = []; history.lastKey = null; }
function ensureSelectionValid() {
  if (ui.selected && !findEntity(state, ui.selected.kind, ui.selected.id)) ui.selected = null;
  if (ui.filters.source && !(sourcesForFilter(state, ui.filters.source) || []).length && !ui.filters.source.startsWith('biome:')) ui.filters.source = '';
  if (ui.filters.source.startsWith('biome:') && !findEntity(state, 'biomes', ui.filters.source.slice(6))) ui.filters.source = '';
  for (const c of [...ui.filters.cats]) if (c !== 'none' && !state.categories.some(x => x.id === c)) ui.filters.cats.delete(c);
  pruneMulti();
}

/* ---------- pictures ---------- */

const MAX_IMG = 256;
function readAsDataURL(file) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(file); });
}
function downscale(data, type) {
  return new Promise(res => {
    const im = new Image();
    im.onload = () => {
      const w = im.naturalWidth, h = im.naturalHeight;
      if (!w || !h || (Math.max(w, h) <= MAX_IMG && data.length < 300000)) { res(data); return; }
      const sc = Math.min(1, MAX_IMG / Math.max(w, h));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(w * sc)); c.height = Math.max(1, Math.round(h * sc));
      const g = c.getContext('2d');
      g.imageSmoothingQuality = 'high';
      g.drawImage(im, 0, 0, c.width, c.height);
      res(type === 'image/jpeg' ? c.toDataURL('image/jpeg', 0.88) : c.toDataURL('image/png'));
    };
    im.onerror = () => res(data);
    im.src = data;
  });
}
async function addImageFromFile(file) {
  if (!file || !/^image\//.test(file.type)) throw new Error(`"${file?.name || 'file'}" is not an image.`);
  let data = await readAsDataURL(file);
  if (file.type !== 'image/svg+xml' && file.type !== 'image/gif') data = await downscale(data, file.type);
  const id = 'img_' + hashString(data);
  images.set(id, data);
  return id;
}
function nameFromFile(fn) {
  return fn.replace(/\.[^.]+$/, '').replace(/[_\-.]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/\b\w/g, c => c.toUpperCase()) || 'Untitled';
}
function imgUrl(id) {
  if (!id) return null;
  let u = imgUrls.get(id);
  if (u) return u;
  const d = images.get(id);
  if (!d) return null;
  try {
    const comma = d.indexOf(',');
    const head = d.slice(0, comma), body = d.slice(comma + 1);
    const mime = (head.match(/data:([^;,]+)/) || [])[1] || 'image/png';
    let blob;
    if (/;base64/.test(head)) {
      const bin = atob(body);
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      blob = new Blob([arr], { type: mime });
    } else blob = new Blob([decodeURIComponent(body)], { type: mime });
    u = URL.createObjectURL(blob);
  } catch { u = d; }
  imgUrls.set(id, u);
  return u;
}
async function loadImagesFor(s) {
  for (const id of referencedImageIds(s)) {
    if (images.has(id)) continue;
    const r = await DB.get('images', id).catch(() => null);
    if (r) { images.set(id, r.data); persistedImages.add(id); }
  }
}
async function persistImages(ids) {
  for (const id of ids) {
    if (persistedImages.has(id) || !images.has(id)) continue;
    await DB.put('images', { id, data: images.get(id) });
    persistedImages.add(id);
  }
}
async function gcImages() {
  if (!DB.ok) return;
  try {
    const keep = new Set(referencedImageIds(state));
    for (const h of [...history.undo, ...history.redo]) for (const id of referencedImageIds(JSON.parse(h.json))) keep.add(id);
    for (const p of await DB.all('projects')) for (const id of referencedImageIds(JSON.parse(p.json))) keep.add(id);
    for (const b of await DB.all('backups')) for (const id of referencedImageIds(JSON.parse(b.json))) keep.add(id);
    for (const id of await DB.keys('images')) if (!keep.has(id)) { await DB.del('images', id); persistedImages.delete(id); }
  } catch (e) { console.warn('Image cleanup skipped', e); }
}

/* ---------- saving ---------- */

const scheduleSave = debounce(() => saveNow(), 700);
function markDirty() { save.dirty = true; scheduleSave(); renderStatus(); }

async function saveNow(opts = {}) {
  if (!state) return;
  if (save.saving) { save.pending = true; if (opts.manual) save.pendingOpts = opts; return; }
  scheduleSave.cancel();
  save.saving = true; renderStatus();
  const ver = version;
  // Snapshot everything up front: `state` may be replaced (project switch, undo) while we await.
  const snap = takeSnapshot();
  try {
    if (DB.ok) {
      await persistImages(snap.imageIds);
      await DB.put('projects', { id: snap.id, name: snap.name, updatedAt: snap.updatedAt, json: snap.json, counts: snap.counts });
      if (opts.manual) await addBackup('manual', opts.label || 'Manual save', snap);
      else if (Date.now() - save.lastAutoBackup > AUTO_BACKUP_INTERVAL) { await addBackup('auto', 'Auto-save', snap); save.lastAutoBackup = Date.now(); }
    }
    try { localStorage.setItem('elt-last-project', snap.id); } catch {}
    if (fileLink.handle) {
      // Without browser storage the file is the only copy, so write it now rather than later.
      if (opts.manual || !DB.ok) await writeLinkedFile(!!opts.manual); else scheduleFileWrite();
    }
    if (version === ver && state && state.id === snap.id && (DB.ok || fileLink.status === 'ok')) save.dirty = false;
    save.error = null;
    save.lastSavedAt = Date.now();
  } catch (e) {
    console.error(e);
    save.error = e.message || String(e);
    toast('Saving failed: ' + save.error, { type: 'error' });
  }
  save.saving = false;
  renderStatus();
  if (save.pending) { const o = save.pendingOpts || {}; save.pending = false; save.pendingOpts = null; saveNow(o); }
  else if (save.dirty && DB.ok) scheduleSave();
}
async function manualSave() {
  await saveNow({ manual: true, label: 'Manual save' });
  if (!save.error) toast(fileLink.handle && fileLink.status === 'ok' ? `Saved, snapshot created, and written to ${fileLink.name}` : 'Saved and snapshot created', { type: 'ok', timeout: 2200 });
}

function takeSnapshot() {
  return { id: state.id, name: state.name, updatedAt: state.updatedAt, json: JSON.stringify(state), counts: projectCounts(state),
    imageIds: referencedImageIds(state), keep: Math.max(1, parseInt(state.settings.autoBackupKeep, 10) || 30) };
}
async function addBackup(kind, label, snap) {
  if (!DB.ok) return;
  snap = snap || takeSnapshot();
  await DB.put('backups', { projectId: snap.id, name: snap.name, kind, label, createdAt: Date.now(), json: snap.json, counts: snap.counts });
  const list = await DB.byIndex('backups', 'projectId', snap.id);
  const limits = { auto: snap.keep, safety: 20 };
  if (limits[kind]) {
    const old = list.filter(b => b.kind === kind).sort((a, b) => b.createdAt - a.createdAt).slice(limits[kind]);
    for (const b of old) await DB.del('backups', b.id);
  }
}
/** Called before anything overwrites the current project (import, restore). */
async function safetyBackup(label) {
  const snap = takeSnapshot();
  await persistImages(snap.imageIds);
  await addBackup('safety', label, snap);
}

/* Linked project file (File System Access API, Chrome/Edge). Elsewhere, "Save to file" downloads a copy. */
async function loadFileLink(pid) {
  Object.assign(fileLink, { handle: null, status: 'none', name: '', error: '' });
  if (!DB.ok || !canLinkFiles) return;
  const r = await DB.get('handles', pid).catch(() => null);
  if (!r || !r.handle) return;
  fileLink.handle = r.handle; fileLink.name = r.handle.name;
  try { fileLink.status = (await r.handle.queryPermission({ mode: 'readwrite' })) === 'granted' ? 'ok' : 'needs-permission'; }
  catch { fileLink.status = 'needs-permission'; }
}
async function writeLinkedFile(interactive) {
  const h = fileLink.handle;
  if (!h) return;
  try {
    let p = await h.queryPermission({ mode: 'readwrite' });
    if (p !== 'granted' && interactive) p = await h.requestPermission({ mode: 'readwrite' });
    if (p !== 'granted') { fileLink.status = 'needs-permission'; renderStatus(); return; }
    const w = await h.createWritable();
    await w.write(buildProjectFile(state, images));
    await w.close();
    fileLink.status = 'ok'; fileLink.error = '';
  } catch (e) {
    console.error(e);
    fileLink.status = 'error'; fileLink.error = e.message;
  }
  renderStatus();
}
const scheduleFileWrite = debounce(() => writeLinkedFile(false), 2500);
async function saveToFileAs() {
  const name = safeFileName(state.name) + '.loot.json';
  if (canLinkFiles) {
    let h;
    try {
      h = await window.showSaveFilePicker({ suggestedName: name, types: [{ description: 'Easy Loot Tables project', accept: { 'application/json': ['.json'] } }] });
    } catch (e) { if (e.name !== 'AbortError') toast('Could not choose a file: ' + e.message, { type: 'error' }); return; }
    Object.assign(fileLink, { handle: h, name: h.name, status: 'ok' });
    if (DB.ok) await DB.put('handles', { projectId: state.id, handle: h }).catch(() => {});
    await writeLinkedFile(true);
    await saveNow();
    if (fileLink.status === 'ok') toast(`Saved to ${h.name}. From now on every change is also written to this file.`, { type: 'ok', timeout: 4500 });
  } else {
    downloadText(buildProjectFile(state, images), name, 'application/json');
    toast('Project file downloaded (pictures included). Open it later with "Open file…".', { type: 'ok', timeout: 4000 });
  }
}
async function unlinkFile() {
  if (DB.ok) await DB.del('handles', state.id).catch(() => {});
  Object.assign(fileLink, { handle: null, status: 'none', name: '', error: '' });
  renderStatus();
}
function downloadText(text, filename, mime) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: mime + ';charset=utf-8' }));
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

/* ---------- projects ---------- */

async function loadProject(s, opts = {}) {
  scheduleSave.cancel();
  state = normalizeState(s);
  await loadImagesFor(state);
  resetHistory();
  ui.selected = null;
  ui.czSuggest = null;
  czResetView();
  resetFilters(false);
  save.dirty = !!opts.dirty; save.error = null; save.lastAutoBackup = 0;
  version++;
  await loadFileLink(state.id);
  try { localStorage.setItem('elt-last-project', state.id); } catch {}
  renderFilterbar();
  render();
  if (opts.dirty) await saveNow();
}
/** Waits for any in-flight save, saves pending changes, and returns true when it is safe to replace `state`. */
async function flushSave() {
  while (save.saving) await new Promise(r => setTimeout(r, 30));
  if (save.dirty) { scheduleSave.cancel(); await saveNow(); }
  while (save.saving) await new Promise(r => setTimeout(r, 30));
  if (!save.dirty) return true;
  return confirmDialog({
    title: 'Latest changes are not saved',
    html: `<p>Your latest changes to “${esc(state.name)}” could not be saved${save.error ? ` (${esc(save.error)})` : ''}.</p><p>If you continue, they will be lost. To keep them, cancel and use <b>Projects → Save to file…</b> first.</p>`,
    okLabel: 'Continue anyway', danger: true,
  });
}
async function switchToProject(id) {
  if (state && id === state.id) return;
  if (!(await flushSave())) return;
  const rec = await DB.get('projects', id);
  if (!rec) { toast('That project could not be found.', { type: 'error' }); return; }
  await loadProject(JSON.parse(rec.json));
  toast(`Opened "${state.name}"`, { timeout: 1800 });
}
async function createProject(name, sample) {
  if (!(await flushSave())) return;
  const s = sample ? createSampleProject() : createEmptyProject(name);
  if (name) s.name = name;
  await loadProject(s, { dirty: true });
}
async function deleteProjectById(id) {
  if (state && id === state.id) { scheduleSave.cancel(); save.dirty = false; }
  for (const b of await DB.byIndex('backups', 'projectId', id)) await DB.del('backups', b.id);
  await DB.del('handles', id).catch(() => {});
  await DB.del('projects', id);
  if (state && id === state.id) {
    const all = (await DB.all('projects')).sort((a, b) => b.updatedAt - a.updatedAt);
    if (all.length) await loadProject(JSON.parse(all[0].json));
    else await loadProject(createEmptyProject('Untitled project'), { dirty: true });
  }
}

/* ---------- theme ---------- */

function currentTheme() {
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'; // dark glass is the default look
}
function toggleTheme() {
  const next = currentTheme() === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem('elt-theme', next); } catch {}
  renderTopbar();
  if (ui.tab === 'settings') renderBoard();
}

/* ---------- top-level render ---------- */

function render() {
  if (!state) return;
  ensureSelectionValid();
  renderTopbar();
  renderTabs();
  renderFilterbarDynamic();
  renderBoard();
  renderPanel();
}
const scheduleLightRender = debounce(() => { renderTabs(); renderBoard(); }, 250);

function renderTopbar() {
  if (!state) return;
  $('#projectName').textContent = state.name;
  $('#projectName').title = 'Switch, create, rename or delete projects';
  const u = history.undo[history.undo.length - 1], r = history.redo[history.redo.length - 1];
  const ub = $('#btnUndo'), rb = $('#btnRedo');
  ub.disabled = !u; rb.disabled = !r;
  ub.title = u ? `Undo: ${u.label} (Ctrl+Z)` : 'Nothing to undo';
  rb.title = r ? `Redo: ${r.label} (Ctrl+Y)` : 'Nothing to redo';
  const dark = currentTheme() === 'dark';
  $('#btnTheme').innerHTML = icon(dark ? 'sun' : 'moon');
  $('#btnTheme').title = dark ? 'Switch to light theme' : 'Switch to dark theme';
  renderStatus();
}
function renderStatus() {
  const el = $('#status');
  if (!el || !state) return;
  let cls, text;
  if (save.error) { cls = 'err'; text = 'Save failed'; }
  else if (save.saving) { cls = 'saving'; text = 'Saving…'; }
  else if (save.dirty) { cls = 'dirty'; text = DB.ok || fileLink.handle ? 'Unsaved changes' : 'Not saved — use Save to file'; }
  else { cls = 'ok'; text = 'All changes saved'; }
  let file = '';
  if (fileLink.handle) {
    if (fileLink.status === 'ok') file = `<span class="file-chip" title="Changes are also written to this project file">${icon('file')}${esc(fileLink.name)}</span>`;
    else if (fileLink.status === 'needs-permission') file = `<button class="file-chip warn" data-action="reconnect-file" title="The browser needs your permission again to write to ${esc(fileLink.name)}">${icon('link')}Reconnect ${esc(fileLink.name)}</button>`;
    else file = `<button class="file-chip err" data-action="reconnect-file" title="${esc(fileLink.error)}">${icon('alert')}File save failed — retry</button>`;
  }
  el.className = 'status ' + cls;
  el.innerHTML = `<span class="dot"></span><span class="status-text" title="${save.lastSavedAt ? 'Last saved ' + esc(fmtTime(save.lastSavedAt)) : ''}${save.error ? ' — ' + esc(save.error) : ''}">${text}</span>${file}`;
}
function renderTabs() {
  const counts = { items: state.items.length, mobs: state.mobs.length, structures: state.structures.length, biomes: state.biomes.length };
  const problems = allSources(state).reduce((a, src) => a + (computeBalance(src, ix()).problemCount ? 1 : 0), 0);
  $$('#tabs [data-tab]').forEach(b => {
    const t = b.dataset.tab;
    b.classList.toggle('active', t === ui.tab);
    b.setAttribute('aria-selected', t === ui.tab);
    const c = $('.count', b);
    if (t === 'balance') { c.textContent = problems || ''; c.classList.toggle('warn', problems > 0); c.title = problems ? `${problems} loot tables need attention` : ''; }
    else if (t === 'categorize') { const n = state.items.filter(i => !i.categoryId || !ix().cat.has(i.categoryId)).length; c.textContent = n || ''; c.title = n ? `${plural(n, 'item')} without a category` : ''; }
    else if (t === 'settings') { /* no count */ }
    else if (t === 'crafting') { c.textContent = projectCounts(state).recipes || ''; c.title = 'Items with a crafting recipe'; }
    else c.textContent = counts[t];
  });
}
/** The number-key binds of the current tab, shown in the filter bar: 0 / X = the first pane, 1–9 = categories
    (Categorize) or board columns. Clicking one files the selected tile(s) there. */
function bindTargets() {
  if (ui.tab === 'categorize') return [{ id: CZ_NONE, name: 'Uncategorized', color: '' }, ...state.categories];
  if (KIND_PLURAL[ui.tab]) return [{ id: null, name: 'Unsorted', color: '' }, ...state.columns[ui.tab]];
  return [];
}
function renderTabBinds() {
  const el = $('#tabBinds');
  if (!el) return;
  const what = ui.tab === 'categorize' ? 'category' : 'column';
  el.innerHTML = bindTargets().slice(0, 10).map((c, i) =>
    `<button class="tb" data-bind="${i}" style="--c:${esc(c.color || 'var(--muted)')}" title="Press ${i}${i ? '' : ' or X'} over a tile to move it to this ${what} · click to move the selected tile(s)"><kbd>${i}</kbd><span>${esc(c.name)}</span></button>`).join('');
}
/** Move the selected tile(s) to bind n (same as pressing n with nothing hovered). */
function fileSelectionToBind(n) {
  const kind = ui.tab === 'categorize' ? 'items' : ui.tab;
  if (ui.selected?.kind !== kind) { toast('Select a tile first, or hover one and press the number key.', { timeout: 2500 }); return; }
  const t = bindTargets()[n];
  if (!t) return;
  const ids = selIds(), id = ui.selected.id;
  if (ui.tab === 'categorize') flingHop(boardTile(id), () => ids.length > 1 ? czSetCategoryMany(ids, t.id) : czSetCategory(id, t.id, true), () => boardTile(id));
  else flingHop(boardTile(id), () => moveGroupToColumn(kind, ids, t.id), () => boardTile(id));
}

function setTab(t) {
  ui.tab = t;
  clearMulti();
  if (t === 'crafting' || t === 'settings') ui.selected = null; // these pages have no side panel
  renderFilterbar();
  render();
  try { localStorage.setItem('elt-tab', t); } catch {}
}
function select(kind, id, opts = {}) {
  ui.selected = id ? { kind, id } : null;
  clearMulti(); // a plain selection replaces any multi-selection (Ctrl/Shift+click: selectClick in js/ui-select.js)
  ui.anchor = id || null;
  if (opts.switchTab && kind !== ui.tab) { setTab(kind); return; }
  renderBoard();
  renderPanel();
  if (opts.scroll) requestAnimationFrame(() => { const t = $(`.tile[data-id="${CSS.escape(id)}"]`); if (t) t.scrollIntoView({ block: 'nearest', inline: 'nearest' }); });
}

/* ---------- keyboard ---------- */

/* Thing under the mouse pointer: a board tile, a crafting tile, an item/source link or chip, or a Balance row.
   Looked up from the last pointer position at call time (not cached), so it stays correct after the board
   re-renders under a still cursor. Returns { kind, id } or null. */
const pointer = { x: -1, y: -1 };
document.addEventListener('pointermove', e => { pointer.x = e.clientX; pointer.y = e.clientY; }, { passive: true });
document.addEventListener('pointerleave', () => { pointer.x = pointer.y = -1; });
function entityOf(el) {
  const t = el?.closest('.tile[data-kind][data-id], .ctile[data-citem], [data-action="goto"][data-kind][data-id], [data-craft="select"][data-id], [data-select-kind][data-select-id]');
  if (!t) return null;
  const d = t.dataset;
  if (d.citem) return { kind: 'items', id: d.citem };
  if (d.selectId) return { kind: d.selectKind, id: d.selectId };
  return { kind: d.kind || 'items', id: d.id };
}
function hoveredEntity(kind) {
  if (pointer.x < 0) return null;
  const h = entityOf(document.elementFromPoint(pointer.x, pointer.y));
  return h && (!kind || h.kind === kind) && findEntity(state, h.kind, h.id) ? h : null;
}

/** Rename: open the entity in the side panel with its name field focused, or — on tabs without a side panel
    (Crafting, Settings) — ask for the new name in a small dialog. */
function renameEntity(kind, id) {
  const ent = findEntity(state, kind, id);
  if (!ent) return;
  if (ui.tab === 'crafting' || ui.tab === 'settings' || prefs.panelHidden) {
    promptDialog({ title: `Rename ${KIND_LABEL[kind].toLowerCase()}`, label: 'Name', value: ent.name, okLabel: 'Rename' }).then(r => {
      const v = r?.value.trim();
      if (v && v !== ent.name) act(`Rename to "${v}"`, s => { findEntity(s, kind, id).name = v; });
    });
    return;
  }
  if (ui.selected?.kind !== kind || ui.selected?.id !== id) select(kind, id);
  requestAnimationFrame(() => { const n = $('#panel [data-f="name"]'); if (n) { n.focus(); n.select(); } });
}

function isTyping(el) {
  return el && (el.isContentEditable || (el.tagName === 'INPUT' && !['checkbox', 'radio', 'range', 'button', 'color', 'file'].includes(el.type)) || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT');
}
document.addEventListener('keydown', e => {
  const mod = e.ctrlKey || e.metaKey;
  const k = e.key.toLowerCase();
  if (mod && k === 's') { e.preventDefault(); manualSave(); return; }
  if (isTyping(e.target)) return; // let text fields use their own undo
  // Dialogs show a snapshot of the project; undoing underneath them would leave stale controls.
  if (document.querySelector('dialog[open]')) return;
  if (mod && k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); return; }
  if (mod && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); redo(); return; }
  if (mod && k === 'd' && ui.selected) { e.preventDefault(); duplicateSelected(); return; }
  if ((e.key === 'Delete' || e.key === 'Backspace') && ui.selected) { e.preventDefault(); requestDeleteGroup(ui.selected.kind, selIds()); return; }
  if (mod && k === 'a' && !e.shiftKey && (ui.tab === 'categorize' || KIND_PLURAL[ui.tab])) { if (selectAllShown()) e.preventDefault(); return; }
  if (e.key === 'Escape' && ui.selected) { select(null, null); return; }
  if (k === '/' && !mod) { e.preventDefault(); $('#search')?.focus(); return; }
  if (mod || e.altKey) return;
  // I: hide / show the details panel.
  if (k === 'i') { e.preventDefault(); togglePanelHidden(); return; }
  // F2: rename the hovered thing (or the selected one).
  if (e.key === 'F2') {
    const t = hoveredEntity() || ui.selected;
    if (t) { e.preventDefault(); renameEntity(t.kind, t.id); }
    return;
  }
  // 1–9: file the hovered tile (or the selected one) into that tab's Nth column; 0 / X: the first pane
  // (Unsorted / Uncategorized). Categorize tab → item categories; Items / Mobs / Structures / Biomes → that board's columns.
  if (/^[0-9x]$/.test(k)) {
    const n = k === 'x' ? 0 : +k;
    if (ui.tab === 'categorize') {
      const hov = hoveredEntity('items');
      const target = hov || (ui.selected?.kind === 'items' ? ui.selected : null);
      const cat = n === 0 ? CZ_NONE : state.categories[n - 1]?.id;
      if (!target || !cat) return;
      e.preventDefault();
      // via the selection: move on to the next uncategorized item. flingHop: a quick spinning hop into the column.
      // A tile that is part of a multi-selection takes the whole selection with it.
      const ids = groupFor('items', target.id);
      flingHop(boardTile(target.id), () => ids.length > 1 ? czSetCategoryMany(ids, cat) : czSetCategory(target.id, cat, !hov), () => boardTile(target.id));
    } else if (KIND_PLURAL[ui.tab]) {
      const kind = ui.tab;
      const target = hoveredEntity(kind) || (ui.selected?.kind === kind ? ui.selected : null);
      const col = n === 0 ? null : state.columns[kind][n - 1]?.id;
      if (!target || col === undefined) return;
      e.preventDefault();
      const ids = groupFor(kind, target.id);
      flingHop(boardTile(target.id), () => ids.length > 1 ? moveGroupToColumn(kind, ids, col) : moveToColumn(kind, target.id, col), () => boardTile(target.id));
    }
  }
});

function boardTile(id) { return $(`#board .tile[data-id="${CSS.escape(id)}"]`); }

window.addEventListener('beforeunload', e => {
  if (save.dirty || save.saving) { saveNow(); e.preventDefault(); e.returnValue = ''; }
});
document.addEventListener('visibilitychange', () => { if (document.hidden && save.dirty) saveNow(); });

/* ---------- init ---------- */

async function init() {
  // Top bar wiring
  $('#topbar').addEventListener('click', e => {
    const b = e.target.closest('[data-action]');
    if (!b) return;
    const a = b.dataset.action;
    if (a === 'undo') undo();
    else if (a === 'redo') redo();
    else if (a === 'save') manualSave();
    else if (a === 'theme') toggleTheme();
    else if (a === 'projects') openProjectsDialog();
    else if (a === 'import') openImportDialog();
    else if (a === 'export') openExportDialog();
    else if (a === 'backups') openBackupsDialog();
    else if (a === 'binds') openBindsDialog();
    else if (a === 'reconnect-file') writeLinkedFile(true);
    else if (a === 'settings') openProjectSettings();
    else if (a === 'categories') openCategoriesDialog();
  });
  $('#tabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) setTab(b.dataset.tab); });
  initBoard();
  initPanel();
  initFilterbar();
  initCrafting();
  initCategorize();
  initSettings();
  initDock();
  initColumnDrag();
  initMultiSelect();
  initColumnSize();

  try { const t = localStorage.getItem('elt-tab'); if (t && ['items', 'categorize', 'mobs', 'structures', 'biomes', 'crafting', 'balance', 'settings'].includes(t)) ui.tab = t; } catch {}

  try { await openDB(); }
  catch (e) {
    console.error(e);
    toast('Browser storage is unavailable, so auto-save is off. Use "Save to file" in Projects to keep your work.', { type: 'error', timeout: 12000 });
  }
  let rec = null;
  if (DB.ok) {
    try {
      for (const id of await DB.keys('images')) persistedImages.add(id);
      let pid = null;
      try { pid = localStorage.getItem('elt-last-project'); } catch {}
      if (pid) rec = await DB.get('projects', pid);
      if (!rec) rec = (await DB.all('projects')).sort((a, b) => b.updatedAt - a.updatedAt)[0];
    } catch (e) { console.error(e); }
  }
  if (rec) await loadProject(JSON.parse(rec.json));
  else {
    await loadProject(createSampleProject(), { dirty: true });
    toast('Welcome! This sample project shows how things fit together. Create your own from the project menu (top left).', { timeout: 9000 });
  }
  document.body.classList.remove('loading');
  setTimeout(gcImages, 10000);
}
document.addEventListener('DOMContentLoaded', init);
