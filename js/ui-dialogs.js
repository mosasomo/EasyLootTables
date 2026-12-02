'use strict';
/* Toasts, modal dialogs, and the bigger dialogs: item picker, categories, project settings, projects, backups, export, import. */

/* ---------- toasts ---------- */

function toast(msg, opts = {}) {
  const box = $('#toasts');
  const t = document.createElement('div');
  t.className = 'toast ' + (opts.type || '');
  t.setAttribute('role', opts.type === 'error' ? 'alert' : 'status');
  t.innerHTML = `<span class="t-msg">${esc(msg)}</span>${opts.action ? `<button class="btn sm t-act">${esc(opts.action.label)}</button>` : ''}<button class="icon-btn t-x" aria-label="Dismiss">${icon('x')}</button>`;
  const kill = () => { t.classList.add('out'); setTimeout(() => t.remove(), 200); };
  if (opts.action) t.querySelector('.t-act').onclick = () => { kill(); opts.action.fn(); };
  t.querySelector('.t-x').onclick = kill;
  box.appendChild(t);
  while (box.children.length > 4) box.firstChild.remove();
  let timer = setTimeout(kill, opts.timeout || 4000);
  t.addEventListener('mouseenter', () => clearTimeout(timer));
  t.addEventListener('mouseleave', () => { timer = setTimeout(kill, 2500); });
}

/* ---------- modal infrastructure ---------- */

function openModal({ title, body = '', footer = '', cls = '', onClick, onInput, onChange, onClose, backdropClose = true }) {
  const d = document.createElement('dialog');
  d.className = 'modal ' + cls;
  d.innerHTML = `<div class="m-inner"><header class="m-head"><h2>${esc(title)}</h2><button class="icon-btn" data-close aria-label="Close">${icon('x')}</button></header>
    <div class="m-body">${body}</div>${footer != null ? `<footer class="m-foot">${footer}</footer>` : ''}</div>`;
  document.body.appendChild(d);
  const api = {
    el: d, result: undefined,
    get body() { return d.querySelector('.m-body'); },
    get foot() { return d.querySelector('.m-foot'); },
    setBody(h) { d.querySelector('.m-body').innerHTML = h; },
    setFoot(h) { d.querySelector('.m-foot').innerHTML = h; },
    setTitle(t) { d.querySelector('.m-head h2').textContent = t; },
    close(v) { if (v !== undefined) api.result = v; if (d.open) d.close(); },
  };
  d.addEventListener('close', () => { onClose && onClose(api.result); d.remove(); });
  let downOnBackdrop = false;
  d.addEventListener('mousedown', e => { downOnBackdrop = e.target === d; });
  d.addEventListener('click', e => {
    if (e.target === d) { if (backdropClose && downOnBackdrop) api.close(); return; }
    if (e.target.closest('[data-close]')) { api.close(); return; }
    onClick && onClick(e, api);
  });
  if (onInput) d.addEventListener('input', e => onInput(e, api));
  if (onChange) d.addEventListener('change', e => onChange(e, api));
  d.showModal();
  return api;
}

function confirmDialog({ title, html, okLabel = 'OK', cancelLabel = 'Cancel', danger = false }) {
  return new Promise(resolve => {
    const m = openModal({
      title, body: html, cls: 'small',
      footer: `<span class="spacer"></span><button class="btn" data-close>${esc(cancelLabel)}</button><button class="btn ${danger ? 'danger-solid' : 'primary'}" data-ok>${esc(okLabel)}</button>`,
      onClick: (e, api) => { if (e.target.closest('[data-ok]')) api.close(true); },
      onClose: r => resolve(r === true),
    });
    m.el.querySelector('[data-ok]').focus();
  });
}

function promptDialog({ title, label, value = '', color = null, colorOwner = '', okLabel = 'OK', placeholder = '' }) {
  return new Promise(resolve => {
    const m = openModal({
      title, cls: 'small',
      body: `<label class="fld full"><span>${esc(label)}</span><div class="row">
        <input type="text" class="inp grow" data-pv value="${esc(value)}" placeholder="${esc(placeholder)}">
        ${color ? `<input type="color" data-pc value="${esc(color)}" data-color-owner="${esc(colorOwner)}" title="Color">` : ''}</div></label>`,
      footer: `<span class="spacer"></span><button class="btn" data-close>Cancel</button><button class="btn primary" data-ok>${esc(okLabel)}</button>`,
      onClick: (e, api) => { if (e.target.closest('[data-ok]')) done(api); },
      onClose: r => resolve(r || null),
    });
    const done = api => api.close({ value: m.el.querySelector('[data-pv]').value, color: m.el.querySelector('[data-pc]')?.value || null });
    const inp = m.el.querySelector('[data-pv]');
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); done(m); } });
    inp.focus(); inp.select();
  });
}

function catChipsHTML(selected, attr = 'data-pc') {
  return [...state.categories.map(c => [c.id, c.name, c.color]), ['none', 'Uncategorized', '#8f9bab']].map(([id, n, c]) =>
    `<button class="chip ${selected.has(id) ? 'on' : ''}" ${attr}="${esc(id)}" style="--c:${esc(c)}"><span class="dot"></span>${esc(n)}</button>`).join('');
}

/* ---------- item picker (add items to a loot table) ---------- */

function openItemPicker(srcId) {
  const f = findSource(state, srcId);
  if (!f) return;
  const src = f.source;
  const sel = new Set(), cats = new Set();
  let q = '';
  const inTable = () => new Set(findSource(state, srcId)?.source.loot.map(e => e.itemId) || []);
  const list = () => {
    const it = inTable();
    let items = state.items;
    if (q) items = items.filter(i => normName(i.name).includes(normName(q)));
    if (cats.size) items = items.filter(i => cats.has(i.categoryId || 'none'));
    const shown = items.slice(0, 500);
    let h = shown.map(i => {
      const c = ix().cat.get(i.categoryId);
      return `<label class="pick-row ${it.has(i.id) ? 'in' : ''}"><input type="checkbox" data-pick="${esc(i.id)}" ${sel.has(i.id) ? 'checked' : ''}>${miniPic(i)}
        <span class="grow">${esc(i.name)}</span>${it.has(i.id) ? '<span class="badge muted">already in table</span>' : ''}
        <span class="cat-dot" style="--c:${esc(c ? c.color : '#8f9bab')}"></span><span class="muted small cat-name">${esc(c ? c.name : 'Uncategorized')}</span></label>`;
    }).join('');
    if (items.length > shown.length) h += `<p class="muted small">Showing the first ${shown.length} of ${items.length}. Search to narrow down.</p>`;
    if (!items.length) h = `<p class="muted">No items match${q ? ` “${esc(q)}”` : ''}.</p>`;
    if (q.trim() && !state.items.some(i => normName(i.name) === normName(q))) h += `<button class="btn sm" data-new>${icon('plus')}Create item “${esc(q.trim())}” and select it</button>`;
    return h;
  };
  const refresh = api => {
    api.el.querySelector('.pick-list').innerHTML = list();
    api.el.querySelector('[data-cats]').innerHTML = catChipsHTML(cats);
    const btn = api.el.querySelector('[data-add]');
    btn.disabled = !sel.size;
    btn.textContent = sel.size ? `Add ${plural(sel.size, 'item')}` : 'Add selected';
  };
  const m = openModal({
    title: `Add items to “${src.name}”`, cls: 'picker',
    body: `<div class="pick-tools"><label class="search grow">${icon('search')}<input type="search" data-q placeholder="Search items…"></label>
      <div class="chips" data-cats></div></div><div class="pick-list"></div>`,
    footer: `<button class="btn ghost" data-all>Select all shown</button><span class="spacer"></span><button class="btn" data-close>Cancel</button><button class="btn primary" data-add disabled>Add selected</button>`,
    onInput: (e, api) => { if (e.target.matches('[data-q]')) { q = e.target.value; refresh(api); } },
    onChange: (e, api) => {
      const id = e.target.dataset.pick;
      if (id) { e.target.checked ? sel.add(id) : sel.delete(id); refresh(api); }
    },
    onClick: (e, api) => {
      const c = e.target.closest('[data-pc]');
      if (c) { const id = c.dataset.pc; cats.has(id) ? cats.delete(id) : cats.add(id); refresh(api); return; }
      if (e.target.closest('[data-all]')) { api.el.querySelectorAll('[data-pick]').forEach(cb => sel.add(cb.dataset.pick)); refresh(api); return; }
      if (e.target.closest('[data-new]')) {
        let nid;
        const name = q.trim();
        act(`Add item "${name}"`, s => {
          const it = newEntity(s, 'items', { name, categoryId: cats.size === 1 && !cats.has('none') ? [...cats][0] : null });
          s.items.push(it); nid = it.id;
        });
        sel.add(nid); refresh(api);
        return;
      }
      if (e.target.closest('[data-add]')) { addEntriesToSource(srcId, [...sel]); api.close(); }
    },
  });
  refresh(m);
  m.el.querySelector('[data-q]').focus();
}

/* ---------- copy loot table from another source ---------- */

function openCopyLootDialog(targetId) {
  const tgt = findSource(state, targetId)?.source;
  if (!tgt) return;
  const others = SOURCE_KINDS.flatMap(k => state[k].filter(x => x.id !== targetId && x.loot.length).map(x => ({ k, x })));
  if (!others.length) { toast('No other structure or mob has loot entries to copy yet.', { type: 'warn' }); return; }
  let chosen = null;
  openModal({
    title: `Copy loot into “${tgt.name}”`, cls: 'small',
    body: `<p class="muted small">Copies are fully independent — editing them won't change the original.</p>
      <div class="pick-list short">${others.map(({ k, x }) => `<label class="pick-row"><input type="radio" name="cpsrc" value="${esc(x.id)}">${miniPic(x)}<span class="grow">${esc(x.name)}</span><span class="muted small">${KIND_LABEL[k]} · ${plural(x.loot.length, 'entry', 'entries')}</span></label>`).join('')}</div>
      <div class="radio-row"><label class="check"><input type="radio" name="cpmode" value="append" checked> Add to the existing entries</label>
      <label class="check"><input type="radio" name="cpmode" value="replace"> Replace the existing ${plural(tgt.loot.length, 'entry', 'entries')}</label></div>`,
    footer: `<span class="spacer"></span><button class="btn" data-close>Cancel</button><button class="btn primary" data-ok disabled>Copy entries</button>`,
    onChange: (e, api) => { if (e.target.name === 'cpsrc') { chosen = e.target.value; api.el.querySelector('[data-ok]').disabled = false; } },
    onClick: (e, api) => {
      if (!e.target.closest('[data-ok]') || !chosen) return;
      const mode = api.el.querySelector('[name=cpmode]:checked').value;
      const from = findSource(state, chosen).source;
      act(`Copy loot from "${from.name}" to "${tgt.name}"`, s => {
        const f = findSource(s, chosen).source, t = findSource(s, targetId).source;
        const copies = f.loot.map(en => ({ ...en, id: uid('ent') }));
        t.loot = mode === 'replace' ? copies : t.loot.concat(copies);
      });
      api.close();
    },
  });
}

/* ---------- add one item to many loot tables ---------- */

function openAddToSourcesDialog(itemId) {
  const item = findEntity(state, 'items', itemId);
  if (!item) return;
  const all = SOURCE_KINDS.flatMap(k => state[k].map(x => ({ k, x })));
  if (!all.length) { toast('Add a structure or mob first — they own the loot tables.', { type: 'warn' }); return; }
  const sel = new Set();
  openModal({
    title: `Add “${item.name}” to loot tables`, cls: 'small',
    body: `<div class="row"><label class="fld"><span>Rarity / weight for the new entries</span><input type="number" class="num" min="0" step="any" value="${DEFAULT_WEIGHT}" data-w></label>
        <label class="fld"><span>Quantity</span><div class="row"><input type="number" class="num" min="0" step="1" value="1" data-min><span class="muted">to</span><input type="number" class="num" min="0" step="1" value="1" data-max></div></label></div>
      <div class="pick-list short">${all.map(({ k, x }) => {
        const has = x.loot.some(en => en.itemId === itemId);
        const biomes = x.biomeIds.map(id => ix().byId.biomes.get(id)?.name).filter(Boolean).join(', ');
        return `<label class="pick-row ${has ? 'in' : ''}"><input type="checkbox" data-src="${esc(x.id)}">${miniPic(x)}<span class="grow">${esc(x.name)}</span>
          ${has ? '<span class="badge muted">already has it</span>' : ''}<span class="muted small">${KIND_LABEL[k]}${biomes ? ' · ' + esc(biomes) : ''}</span></label>`;
      }).join('')}</div>`,
    footer: `<span class="spacer"></span><button class="btn" data-close>Cancel</button><button class="btn primary" data-ok disabled>Add</button>`,
    onChange: (e, api) => {
      if (e.target.dataset.src) { e.target.checked ? sel.add(e.target.dataset.src) : sel.delete(e.target.dataset.src); }
      const b = api.el.querySelector('[data-ok]'); b.disabled = !sel.size; b.textContent = sel.size ? `Add to ${plural(sel.size, 'table')}` : 'Add';
    },
    onClick: (e, api) => {
      if (!e.target.closest('[data-ok]') || !sel.size) return;
      const w = Math.max(0, parseFloat(api.el.querySelector('[data-w]').value) || 0);
      const min = Math.max(0, parseInt(api.el.querySelector('[data-min]').value, 10) || 0);
      const max = Math.max(min, parseInt(api.el.querySelector('[data-max]').value, 10) || min);
      act(`Add "${item.name}" to ${plural(sel.size, 'loot table')}`, s => {
        for (const id of sel) findSource(s, id).source.loot.push(newEntry(itemId, { weight: w, min, max }));
      });
      api.close();
    },
  });
}

/* ---------- categories ---------- */

function openCategoriesDialog() {
  const body = () => `<p class="muted small">Categories group your items (food, potions, weapons…). Descriptions are included in exports so an AI knows what each category means.</p>
    <div class="cat-rows">${state.categories.map((c, i) => {
      const n = state.items.filter(it => it.categoryId === c.id).length;
      return `<div class="cat-row" data-cat-id="${esc(c.id)}">
        <input type="color" value="${esc(c.color)}" data-cf="color" data-color-owner="cat:${esc(c.id)}" title="Color">
        <input type="text" class="inp" value="${esc(c.name)}" data-cf="name" data-fk="catn:${esc(c.id)}" placeholder="Name" aria-label="Category name">
        <input type="text" class="inp grow" value="${esc(c.description)}" data-cf="description" data-fk="catd:${esc(c.id)}" placeholder="Description (optional)" aria-label="Description">
        <span class="muted small nowrap">${plural(n, 'item')}</span>
        <button class="icon-btn" data-cmove="-1" ${i === 0 ? 'disabled' : ''} title="Move up">${icon('left', 'rot90')}</button>
        <button class="icon-btn" data-cmove="1" ${i === state.categories.length - 1 ? 'disabled' : ''} title="Move down">${icon('right', 'rot90')}</button>
        <button class="icon-btn" data-cdel title="Delete category">${icon('trash')}</button></div>`;
    }).join('') || '<p class="muted">No categories yet.</p>'}</div>`;
  const m = openModal({
    title: 'Categories', cls: 'wide', body: body(),
    footer: `<button class="btn" data-cadd>${icon('plus')}Add category</button><span class="spacer"></span><button class="btn primary" data-close>Done</button>`,
    onInput: (e) => {
      const row = e.target.closest('[data-cat-id]'), f = e.target.dataset.cf;
      if (!row || !f) return;
      const id = row.dataset.catId, v = e.target.value;
      act(`Edit category ${f}`, s => { s.categories.find(c => c.id === id)[f] = v; }, { coalesce: `cat:${id}:${f}`, render: false });
    },
    onChange: () => render(),
    onClick: async (e, api) => {
      const row = e.target.closest('[data-cat-id]');
      if (e.target.closest('[data-cadd]')) {
        let nid;
        act('Add category', s => { const c = { id: uid('cat'), name: uniqueName(s.categories, 'New category'), color: colorFor(String(Math.random())), description: '' }; s.categories.push(c); nid = c.id; });
        api.setBody(body());
        const n = api.el.querySelector(`[data-fk="catn:${CSS.escape(nid)}"]`); if (n) { n.focus(); n.select(); }
        return;
      }
      if (!row) return;
      const id = row.dataset.catId;
      const c = state.categories.find(x => x.id === id);
      const mv = e.target.closest('[data-cmove]');
      if (mv) {
        const i = state.categories.findIndex(x => x.id === id), j = i + +mv.dataset.cmove;
        act('Reorder categories', s => { const a = s.categories; [a[i], a[j]] = [a[j], a[i]]; });
        api.setBody(body());
        return;
      }
      if (e.target.closest('[data-cdel]')) {
        const n = state.items.filter(it => it.categoryId === id).length;
        if (n && !(await confirmDialog({ title: `Delete category “${c.name}”?`, html: `<p>${plural(n, 'item')} ${n === 1 ? 'uses' : 'use'} this category. ${n === 1 ? 'It' : 'They'} will become <b>Uncategorized</b> (nothing else is deleted).</p>`, okLabel: 'Delete category', danger: true }))) return;
        const token = act(`Delete category "${c.name}"`, s => { s.categories = s.categories.filter(x => x.id !== id); for (const it of s.items) if (it.categoryId === id) it.categoryId = null; });
        api.setBody(body());
        toast(`Deleted category "${c.name}".`, { action: { label: 'Undo', fn: () => { undoStep(token); if (api.el.open) api.setBody(body()); } }, timeout: 7000 });
      }
    },
  });
  return m;
}

/* ---------- project settings ---------- */

function openProjectSettings() {
  openModal({
    title: 'Project settings', cls: 'small',
    body: `<label class="fld full"><span>Project name</span><input class="inp" data-ps="name" value="${esc(state.name)}"></label>
      <label class="fld full"><span>Game name</span><input class="inp" data-ps="gameName" value="${esc(state.gameName)}" placeholder="Shown in exports"></label>
      <label class="fld full"><span>Project notes</span><textarea data-ps="notes" rows="4" placeholder="Overall design notes. Included in exports.">${esc(state.notes)}</textarea></label>
      <label class="fld full"><span>Keep this many auto-save backups</span><input type="number" class="num" min="1" max="500" step="1" data-ps="keep" value="${esc(state.settings.autoBackupKeep)}"></label>
      <p class="muted small">An auto-save backup is taken at most once a minute while you work. Manual snapshots (Save button / Ctrl+S) are always kept until you delete them.</p>`,
    footer: `<span class="spacer"></span><button class="btn primary" data-close>Done</button>`,
    onInput: e => {
      const f = e.target.dataset.ps;
      if (!f) return;
      const v = e.target.value;
      if (f === 'keep') { const n = parseInt(v, 10); if (!(n >= 1)) return; act('Change backup setting', s => { s.settings.autoBackupKeep = Math.min(500, n); }, { coalesce: 'ps:keep', render: false }); return; }
      if (f === 'name' && !v.trim()) return;
      act(`Edit project ${f === 'gameName' ? 'game name' : f}`, s => { s[f] = v; }, { coalesce: 'ps:' + f, render: false });
    },
  });
}

/* ---------- projects ---------- */

async function openProjectsDialog() {
  await flushSave();
  const listHTML = async () => {
    const recs = (await DB.all('projects')).sort((a, b) => b.updatedAt - a.updatedAt);
    if (!DB.ok) return `<p class="muted">Browser storage is unavailable, so only the open project exists. Use <b>Save to file</b> to keep it.</p>`;
    return `<div class="proj-list">${recs.map(r => {
      const cur = state && r.id === state.id, c = r.counts || {};
      return `<div class="proj-row ${cur ? 'cur' : ''}" data-pid="${esc(r.id)}">
        <div class="grow"><div class="proj-name">${esc(r.name)} ${cur ? '<span class="badge accent">open</span>' : ''}</div>
          <div class="muted small">${c.items ?? 0} items · ${c.structures ?? 0} structures · ${c.mobs ?? 0} mobs · ${c.biomes ?? 0} biomes — edited ${esc(relTime(r.updatedAt))}</div></div>
        ${cur ? '' : `<button class="btn sm primary" data-p="open">Open</button>`}
        <button class="btn sm" data-p="rename">Rename</button><button class="btn sm" data-p="dup">Duplicate</button>
        <button class="icon-btn" data-p="delete" title="Delete project">${icon('trash')}</button></div>`;
    }).join('')}</div>`;
  };
  const fileNote = canLinkFiles
    ? (fileLink.handle ? `Linked to <b>${esc(fileLink.name)}</b> — every change is also written there. <button class="link" data-p="unlink">Unlink</button>` : 'Save to file links this project to a file on your computer and keeps it updated automatically.')
    : 'Save to file downloads a copy. Your browser can’t keep a file updated automatically (use Chrome or Edge for that).';
  const m = openModal({
    title: 'Projects', cls: 'wide',
    body: `<div class="proj-actions">
        <button class="btn primary" data-p="new">${icon('plus')}New project</button>
        <button class="btn" data-p="sample">New sample project</button>
        <button class="btn" data-p="openfile">${icon('folder')}Open file…</button>
        <button class="btn" data-p="savefile">${icon('download')}Save to file…</button>
        <button class="btn" data-p="settings">${icon('sliders')}Project settings</button></div>
      <p class="muted small">${fileNote} Project files contain all pictures, so links never break when files move.</p>
      <div data-list>${await listHTML()}</div>`,
    footer: null,
    onClick: async (e, api) => {
      const b = e.target.closest('[data-p]');
      if (!b) return;
      const p = b.dataset.p, pid = b.closest('[data-pid]')?.dataset.pid;
      const refresh = async () => { if (api.el.open) api.el.querySelector('[data-list]').innerHTML = await listHTML(); };
      if (p === 'new') {
        const r = await promptDialog({ title: 'New project', label: 'Project name', value: 'My loot tables', okLabel: 'Create' });
        if (r && r.value.trim()) { api.close(); await createProject(r.value.trim(), false); toast(`Created "${state.name}".`, { type: 'ok' }); }
      } else if (p === 'sample') { api.close(); await createProject(null, true); }
      else if (p === 'openfile') { api.close(); pickFiles(false, files => readFileForImport(files[0]), '.json,application/json'); }
      else if (p === 'savefile') { api.close(); saveToFileAs(); }
      else if (p === 'settings') { api.close(); openProjectSettings(); }
      else if (p === 'unlink') { await unlinkFile(); api.close(); toast('Project file unlinked. Your work is still auto-saved in the browser.'); }
      else if (p === 'open') { api.close(); await switchToProject(pid); }
      else if (p === 'rename') {
        const rec = await DB.get('projects', pid);
        const r = await promptDialog({ title: 'Rename project', label: 'Project name', value: rec.name, okLabel: 'Rename' });
        if (!r || !r.value.trim()) return;
        if (pid === state.id) { act('Rename project', s => { s.name = r.value.trim(); }); await saveNow(); }
        else { const s = JSON.parse(rec.json); s.name = r.value.trim(); await DB.put('projects', { ...rec, name: s.name, json: JSON.stringify(s) }); }
        refresh();
      } else if (p === 'dup') {
        const rec = await DB.get('projects', pid);
        const s = JSON.parse(rec.json);
        const all = await DB.all('projects');
        s.id = uid('proj'); s.name = copyName(all, rec.name); s.createdAt = s.updatedAt = Date.now();
        await DB.put('projects', { id: s.id, name: s.name, updatedAt: s.updatedAt, json: JSON.stringify(s), counts: rec.counts });
        toast(`Created "${s.name}".`, { type: 'ok' });
        refresh();
      } else if (p === 'delete') {
        const rec = await DB.get('projects', pid);
        const ok = await confirmDialog({ title: `Delete project “${rec.name}”?`, html: `<p>This permanently deletes the project <b>and all its backups</b> from this browser. This cannot be undone.</p><p class="muted small">Tip: “Save to file” first if you might want it later.</p>`, okLabel: 'Delete project', danger: true });
        if (!ok) return;
        await deleteProjectById(pid);
        toast(`Deleted project "${rec.name}".`);
        refresh();
      }
    },
  });
  return m;
}

/* ---------- backups ---------- */

const BACKUP_KIND = { auto: 'Auto-save', manual: 'Snapshot', safety: 'Safety backup' };
async function openBackupsDialog() {
  await flushSave();
  if (!DB.ok) { toast('Backups need browser storage, which is unavailable here.', { type: 'error' }); return; }
  const listHTML = async () => {
    const list = (await DB.byIndex('backups', 'projectId', state.id)).sort((a, b) => b.createdAt - a.createdAt);
    if (!list.length) return '<p class="muted">No backups yet. They appear as you work.</p>';
    return `<div class="bk-list">${list.map(b => {
      const c = b.counts || {};
      return `<div class="bk-row" data-bid="${b.id}"><span class="badge ${b.kind === 'manual' ? 'accent' : b.kind === 'safety' ? 'warn' : 'muted'}">${BACKUP_KIND[b.kind] || b.kind}</span>
        <div class="grow"><div>${esc(b.label)}</div><div class="muted small">${esc(fmtTime(b.createdAt))} (${esc(relTime(b.createdAt))}) · ${c.items ?? 0} items, ${c.structures ?? 0} structures, ${c.mobs ?? 0} mobs, ${c.entries ?? 0} loot entries</div></div>
        <button class="btn sm primary" data-b="restore">Restore</button><button class="icon-btn" data-b="download" title="Download as project file">${icon('download')}</button><button class="icon-btn" data-b="delete" title="Delete backup">${icon('trash')}</button></div>`;
    }).join('')}</div>`;
  };
  openModal({
    title: `Backups — ${state.name}`, cls: 'wide',
    body: `<div class="row"><input class="inp grow" data-label placeholder="Snapshot name (optional), e.g. “Before rebalancing weapons”"><button class="btn primary" data-b="snap">${icon('save')}Create snapshot</button></div>
      <p class="muted small">Auto-saves are kept as backups (at most one per minute, the last ${esc(state.settings.autoBackupKeep)} are kept — change this in Project settings). Snapshots are kept until you delete them. A safety backup is made automatically before any import or restore.</p>
      <div data-list>${await listHTML()}</div>`,
    footer: null,
    onClick: async (e, api) => {
      const b = e.target.closest('[data-b]');
      if (!b) return;
      const refresh = async () => { if (api.el.open) api.el.querySelector('[data-list]').innerHTML = await listHTML(); };
      const bid = +b.closest('[data-bid]')?.dataset.bid;
      if (b.dataset.b === 'snap') {
        const label = api.el.querySelector('[data-label]').value.trim() || 'Snapshot';
        await saveNow({ manual: true, label });
        api.el.querySelector('[data-label]').value = '';
        toast('Snapshot created.', { type: 'ok' });
        return refresh();
      }
      const bk = (await DB.byIndex('backups', 'projectId', state.id)).find(x => x.id === bid);
      if (!bk) return;
      if (b.dataset.b === 'delete') { await DB.del('backups', bid); return refresh(); }
      if (b.dataset.b === 'download') {
        const s = JSON.parse(bk.json);
        await loadImagesFor(s);
        downloadText(buildProjectFile(s, images), `${safeFileName(s.name)} backup ${new Date(bk.createdAt).toISOString().slice(0, 16).replace(':', '-')}.loot.json`, 'application/json');
        return;
      }
      if (b.dataset.b === 'restore') {
        const ok = await confirmDialog({ title: 'Restore this backup?', html: `<p>The project will go back to how it was on <b>${esc(fmtTime(bk.createdAt))}</b>.</p><p class="muted small">Your current version is saved as a safety backup first, and you can also Undo the restore.</p>`, okLabel: 'Restore' });
        if (!ok) return;
        await safetyBackup(`Before restoring backup from ${fmtTime(bk.createdAt)}`);
        const s = normalizeState(JSON.parse(bk.json));
        s.id = state.id;
        await loadImagesFor(s);
        act(`Restore backup from ${fmtTime(bk.createdAt)}`, () => s);
        api.close();
        toast('Backup restored. A safety backup of the previous version was saved.', { type: 'ok', timeout: 5000 });
      }
    },
  });
}

/* ---------- export ---------- */

function openExportDialog() {
  let fmt = 'json', withImages = false;
  const build = () => fmt === 'json' ? exportJSON(state, images, { includeImages: withImages }) : fmt === 'csv' ? exportCSV(state) : exportMarkdown(state);
  const ext = { json: 'json', csv: 'csv', md: 'md' }, mime = { json: 'application/json', csv: 'text/csv', md: 'text/markdown' };
  const desc = {
    json: 'Best for AI tools and for importing back after editing. Includes a metadata block that explains the format and how probabilities work, so an AI understands it without extra context.',
    csv: 'One row per loot entry — open in Excel, Google Sheets or LibreOffice. Items that aren’t in any loot table are listed at the end.',
    md: 'Readable tables you can paste straight into an AI chat or a design doc.',
  };
  let text = '';
  const refresh = api => {
    text = build();
    api.el.querySelectorAll('[data-fmt]').forEach(b => b.classList.toggle('on', b.dataset.fmt === fmt));
    api.el.querySelector('[data-desc]').textContent = desc[fmt];
    api.el.querySelector('[data-imgopt]').hidden = fmt !== 'json';
    const LIM = 150000;
    api.el.querySelector('textarea').value = text.length > LIM ? text.slice(0, LIM) + `\n\n… (preview truncated — the full ${Math.round(text.length / 1024)} KB is in the download / copy)` : text;
    api.el.querySelector('[data-size]').textContent = `${(text.length / 1024).toFixed(text.length > 102400 ? 0 : 1)} KB`;
  };
  const m = openModal({
    title: 'Export', cls: 'wide',
    body: `<div class="seg">${[['json', 'JSON'], ['csv', 'CSV'], ['md', 'Markdown']].map(([v, l]) => `<button class="seg-btn" data-fmt="${v}">${l}</button>`).join('')}</div>
      <p class="muted small" data-desc></p>
      <label class="check" data-imgopt><input type="checkbox" data-img> Include pictures (as embedded data — makes the file much larger; not useful for AI chats)</label>
      <textarea class="preview" readonly spellcheck="false" aria-label="Export preview"></textarea>`,
    footer: `<span class="muted small" data-size></span><span class="spacer"></span><button class="btn" data-copy>${icon('copy')}Copy to clipboard</button><button class="btn primary" data-dl>${icon('download')}Download</button>`,
    onClick: async (e, api) => {
      const f = e.target.closest('[data-fmt]');
      if (f) { fmt = f.dataset.fmt; refresh(api); return; }
      if (e.target.closest('[data-copy]')) {
        try { await navigator.clipboard.writeText(text); toast('Copied to clipboard.', { type: 'ok', timeout: 1800 }); }
        catch { const ta = api.el.querySelector('textarea'); ta.value = text; ta.select(); document.execCommand('copy'); toast('Copied to clipboard.', { type: 'ok', timeout: 1800 }); }
      }
      if (e.target.closest('[data-dl]')) downloadText(text, `${safeFileName(state.name)} loot.${ext[fmt]}`, mime[fmt]);
    },
    onChange: (e, api) => { if (e.target.matches('[data-img]')) { withImages = e.target.checked; refresh(api); } },
  });
  refresh(m);
}

/* ---------- import ---------- */

function readFileForImport(file) {
  if (!file) return;
  const r = new FileReader();
  r.onload = () => openImportDialog({ text: r.result, filename: file.name });
  r.onerror = () => toast('Could not read that file.', { type: 'error' });
  r.readAsText(file);
}

function openImportDialog(pre) {
  let parsed = null, mode = 'merge', filename = '';
  const step1 = () => `<p>Import a JSON file exported from this app (it can be edited by you or an AI first), or an Easy Loot Tables project file.</p>
    <div class="file-drop" data-drop tabindex="0">${icon('upload')}<div><b>Drop a .json file here</b> or <button class="link" data-choose>choose a file</button></div></div>
    <details class="paste"><summary>…or paste JSON text</summary><textarea class="preview short" data-paste placeholder='{ "metadata": { … }, "items": [ … ], "biomes": [ … ] }' spellcheck="false"></textarea>
    <button class="btn" data-check>Check pasted text</button></details>`;
  const list = (arr, max = 40) => `<ul class="msg-list">${arr.slice(0, max).map(x => `<li>${esc(x)}</li>`).join('')}${arr.length > max ? `<li class="muted">…and ${arr.length - max} more</li>` : ''}</ul>`;
  const names = (arr, max = 25) => arr.slice(0, max).map(esc).join(', ') + (arr.length > max ? `, … (+${arr.length - max} more)` : '');
  const diffHTML = () => {
    if (mode === 'new') {
      const c = projectCounts(parsed.incoming);
      return `<p>A new project <b>“${esc(parsed.incoming.name)}”</b> will be created with ${c.items} items, ${c.structures} structures, ${c.mobs} mobs, ${c.biomes} biomes and ${c.entries} loot entries. The current project is not touched.</p>`;
    }
    const out = combineProjects(state, parsed.incoming, mode);
    const d = diffProjects(state, out);
    if (!d.total) return `<p class="ok-text">${icon('check')}No differences — importing would not change anything.</p>`;
    let h = '<div class="diff">';
    if (d.project.length) h += `<div class="diff-k"><h4>Project</h4><p>${esc(d.project.join('; '))}</p></div>`;
    for (const k of KINDS) {
      const r = d.kinds[k];
      if (!r.added.length && !r.removed.length && !r.changed.length) continue;
      h += `<div class="diff-k"><h4>${KIND_PLURAL[k]}</h4>`;
      if (r.added.length) h += `<p><span class="badge ok">+${r.added.length} new</span> ${names(r.added)}</p>`;
      if (r.removed.length) h += `<p><span class="badge error">−${r.removed.length} removed</span> ${names(r.removed)}</p>`;
      if (r.changed.length) h += `<div><span class="badge warn">${r.changed.length} changed</span><ul class="msg-list">${r.changed.slice(0, 40).map(c => `<li><b>${esc(c.name)}</b>: ${esc(c.details.join('; '))}</li>`).join('')}${r.changed.length > 40 ? `<li class="muted">…and ${r.changed.length - 40} more</li>` : ''}</ul></div>`;
      h += '</div>';
    }
    const c = d.categories;
    if (c.added.length || c.removed.length || c.changed.length) {
      h += `<div class="diff-k"><h4>Categories</h4>${c.added.length ? `<p><span class="badge ok">+${c.added.length}</span> ${names(c.added)}</p>` : ''}${c.removed.length ? `<p><span class="badge error">−${c.removed.length}</span> ${names(c.removed)}</p>` : ''}${c.changed.length ? `<p><span class="badge warn">${c.changed.length} changed</span> ${names(c.changed)}</p>` : ''}</div>`;
    }
    return h + '</div>';
  };
  const step2 = () => {
    if (parsed.errors.length) {
      return `<div class="callout error">${icon('alert')}<div><b>This file can't be imported yet — ${plural(parsed.errors.length, 'problem')} found${filename ? ` in ${esc(filename)}` : ''}:</b>${list(parsed.errors, 100)}
        <p class="small">Fix these in the file (or ask your AI to fix them) and try again. Nothing has been changed.</p></div></div>`;
    }
    const c = projectCounts(parsed.incoming);
    const opt = (v, title, text) => `<label class="mode ${mode === v ? 'on' : ''}"><input type="radio" name="imode" value="${v}" ${mode === v ? 'checked' : ''}><div><b>${title}</b><div class="muted small">${text}</div></div></label>`;
    return `<p class="ok-text">${icon('check')}${filename ? esc(filename) + ' — ' : ''}${parsed.format === 'project' ? 'project file' : 'export file'} is valid: ${c.items} items, ${c.structures} structures, ${c.mobs} mobs, ${c.biomes} biomes, ${c.entries} loot entries.</p>
      ${parsed.warnings.length ? `<details class="callout warn" ${parsed.warnings.length < 6 ? 'open' : ''}><summary>${icon('alert')}${plural(parsed.warnings.length, 'warning')} (import still possible)</summary>${list(parsed.warnings, 100)}</details>` : ''}
      <h3>How should it be imported?</h3>
      <div class="modes">
        ${opt('replace', `Replace “${esc(state.name)}”`, 'The current project becomes exactly what is in the file. Things missing from the file are removed. Pictures are kept for things that still exist.')}
        ${opt('merge', `Merge into “${esc(state.name)}”`, 'Things in the file are added or updated (matched by id, then by name). Nothing outside the file is deleted, but a structure or mob that is in the file gets the loot table from the file.')}
        ${opt('new', 'Import as a new project', 'Creates a separate project. The current one is untouched.')}
      </div>
      <h3>Preview of changes</h3><div data-diff>${diffHTML()}</div>
      ${mode !== 'new' ? `<p class="muted small">${icon('history')} A backup of the current project is saved before anything is changed, and you can Undo the import.</p>` : ''}`;
  };
  const foot1 = `<span class="spacer"></span><button class="btn" data-close>Cancel</button>`;
  const foot2 = () => parsed.errors.length
    ? `<button class="btn" data-back>${icon('left')}Choose another file</button><span class="spacer"></span><button class="btn" data-close>Close</button>`
    : `<button class="btn" data-back>${icon('left')}Back</button><span class="spacer"></span><button class="btn" data-close>Cancel</button><button class="btn primary" data-apply>${mode === 'new' ? 'Create project' : mode === 'replace' ? 'Replace project' : 'Merge'}</button>`;

  const check = (api, text, fname) => {
    filename = fname || '';
    try { parsed = parseImportText(text, state); }
    catch (e) { console.error(e); parsed = { errors: ['Unexpected problem while reading the file: ' + e.message], warnings: [] }; }
    if (!parsed.errors.length) {
      const md = (() => { try { return JSON.parse(text).metadata; } catch { return null; } })();
      if (parsed.format === 'project') mode = parsed.incoming.id === state.id ? 'replace' : 'new';
      else mode = md && normName(md.projectName) === normName(state.name) ? 'replace' : 'merge';
    }
    api.setBody(step2()); api.setFoot(foot2());
  };
  const m = openModal({
    title: 'Import', cls: 'wide', backdropClose: false,
    body: step1(), footer: foot1,
    onClick: async (e, api) => {
      if (e.target.closest('[data-choose]') || (e.target.closest('[data-drop]') && !e.target.closest('button'))) {
        pickFiles(false, files => { const r = new FileReader(); r.onload = () => check(api, r.result, files[0].name); r.readAsText(files[0]); }, '.json,application/json');
        return;
      }
      if (e.target.closest('[data-check]')) { const t = api.el.querySelector('[data-paste]').value; if (t.trim()) check(api, t, ''); return; }
      if (e.target.closest('[data-back]')) { parsed = null; api.setBody(step1()); api.setFoot(foot1); return; }
      if (e.target.closest('[data-apply]') && parsed && !parsed.errors.length) {
        const btn = e.target.closest('[data-apply]');
        btn.disabled = true; btn.textContent = 'Importing…';
        try { await applyImport(parsed, mode); api.close(); }
        catch (err) { console.error(err); toast('Import failed: ' + err.message, { type: 'error' }); btn.disabled = false; }
      }
    },
    onChange: (e, api) => {
      if (e.target.name === 'imode') {
        mode = e.target.value;
        const st = api.body.scrollTop;
        api.setBody(step2()); api.setFoot(foot2());
        api.body.scrollTop = st;
      }
    },
  });
  m.el.addEventListener('dragover', e => { if (hasFiles(e)) { e.preventDefault(); m.el.querySelector('[data-drop]')?.classList.add('drop-target'); } });
  m.el.addEventListener('dragleave', e => { if (e.target.closest?.('[data-drop]')) m.el.querySelector('[data-drop]')?.classList.remove('drop-target'); });
  m.el.addEventListener('drop', e => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    const f = e.dataTransfer.files[0];
    const r = new FileReader();
    r.onload = () => check(m, r.result, f.name);
    r.readAsText(f);
  });
  if (pre && pre.text != null) check(m, pre.text, pre.filename);
}

async function applyImport(parsed, mode) {
  for (const [k, v] of parsed.images) images.set(k, v);
  if (mode === 'new') {
    const out = combineProjects(state, parsed.incoming, 'new');
    const names = (await DB.all('projects')).map(r => ({ name: r.name }));
    if (names.some(n => normName(n.name) === normName(out.name))) out.name = uniqueName(names, out.name + ' (imported)');
    if (!(await flushSave())) return;
    await loadProject(out, { dirty: true });
    toast(`Imported as new project "${out.name}".`, { type: 'ok' });
    return;
  }
  await flushSave();
  await safetyBackup(`Before import (${mode}) on ${fmtTime(Date.now())}`);
  const out = combineProjects(state, parsed.incoming, mode);
  act(mode === 'replace' ? 'Import (replace project)' : 'Import (merge)', () => out);
  toast(`Import complete. A backup of the previous version was saved — you can also Undo.`, { type: 'ok', timeout: 6000 });
}
