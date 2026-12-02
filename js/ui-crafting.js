'use strict';
/* Crafting tab: item browser on the left, the chosen item and its recipe ingredients on the right. */

const craft = { id: null, q: '', cat: '' }; // id = item whose recipe is being edited

function craftItem() { return craft.id ? findEntity(state, 'items', craft.id) : null; }

function craftBrowserList() {
  const q = normName(craft.q);
  return state.items.filter(i => (!q || normName(i.name).includes(q)) && (!craft.cat || (i.categoryId || 'none') === craft.cat));
}

function craftTileHTML(it, target) {
  const url = imgUrl(it.imageId);
  const pic = url ? `<img src="${url}" alt="" draggable="false" loading="lazy">` : `<span class="ini" style="--h:${hueFor(it.name)}">${esc(initials(it.name))}</span>`;
  const c = ix().cat.get(it.categoryId);
  const isTarget = target && target.id === it.id;
  const isIng = target && target.recipe && target.recipe.ingredients.some(g => g.itemId === it.id);
  const hasRecipe = it.recipe && it.recipe.ingredients.length;
  return `<div class="tile ctile ${isTarget ? 'is-sel' : ''} ${isIng ? 'is-ing' : ''}" draggable="true" data-citem="${esc(it.id)}" tabindex="0" role="button"
      title="${esc(it.name)}\nClick: edit this item's recipe${target && !isTarget ? '\n+ button or drag right: add as ingredient' : ''}">
    <div class="pic">${pic}</div><div class="tname">${esc(it.name)}</div>
    <span class="cat-dot" style="--c:${esc(c ? c.color : '#8f9bab')}"></span>
    ${hasRecipe ? `<span class="craft-mark" title="Has a recipe">${icon('hammer')}</span>` : ''}
    ${target && !isTarget ? `<button class="ctile-add" data-craft="add" data-id="${esc(it.id)}" title="Add as ingredient" tabindex="-1">${icon('plus')}</button>` : ''}
  </div>`;
}

function craftBrowserGridHTML() {
  const target = craftItem();
  const list = craftBrowserList();
  if (!state.items.length) return `<div class="col-empty">No items yet — add some on the Items tab.</div>`;
  if (!list.length) return `<div class="col-empty">No matches.</div>`;
  return list.map(it => craftTileHTML(it, target)).join('');
}

function craftViewHTML() {
  const target = craftItem();
  const opt = (v, l) => `<option value="${esc(v)}" ${craft.cat === v ? 'selected' : ''}>${esc(l)}</option>`;
  const browser = `<section class="craft-browser">
    <header class="craft-h"><h3>Item browser</h3><span class="muted small">${plural(state.items.length, 'item')}</span></header>
    <div class="craft-tools">
      <label class="search grow">${icon('search')}<input id="search" type="search" placeholder="Search items…" value="${esc(craft.q)}" data-fk="craft-search" aria-label="Search items"><kbd>/</kbd></label>
      <select class="sel sm" data-craft-cat aria-label="Filter by category">${opt('', 'All categories')}${state.categories.map(c => opt(c.id, c.name)).join('')}${opt('none', 'Uncategorized')}</select>
    </div>
    <div class="craft-grid" id="craftGrid">${craftBrowserGridHTML()}</div>
  </section>`;

  let main;
  if (!target) {
    main = `<div class="craft-target empty" data-craft-drop="target">${icon('hammer')}<div><b>Choose an item to craft</b><br><span class="muted small">Click an item in the browser, or drag it here.</span></div></div>
      <section class="craft-ings disabled"><header class="craft-h"><h3>Ingredients</h3></header>
        <div class="col-empty">Pick an item first, then add its ingredients here.</div></section>`;
  } else {
    const r = target.recipe || newRecipe();
    const url = imgUrl(target.imageId);
    const pic = url ? `<img src="${url}" alt="">` : `<span class="ini" style="--h:${hueFor(target.name)}">${esc(initials(target.name))}</span>`;
    const c = ix().cat.get(target.categoryId);
    const usedIn = recipesUsing(state, target.id);
    main = `<div class="craft-target" data-craft-drop="target" title="Drop another item here to switch to it">
        <div class="pic big">${pic}</div>
        <div class="craft-tinfo">
          <div class="kind-label">${esc(c ? c.name : 'Uncategorized')}</div>
          <h2>${esc(target.name)}</h2>
          <label class="craft-makes">Makes <input type="number" class="num" min="1" step="1" value="${r.output}" data-craft-output data-fk="craft-out:${esc(target.id)}" aria-label="How many one craft makes"></label>
        </div>
        <div class="craft-tactions">
          <button class="btn sm" data-craft="open-item" title="Open this item on the Items tab">${icon('edit')}Edit item</button>
          ${r.ingredients.length ? `<button class="btn sm ghost danger" data-craft="clear">${icon('trash')}Clear recipe</button>` : ''}
          <button class="icon-btn" data-craft="close" title="Stop editing this recipe">${icon('x')}</button>
        </div>
      </div>
      <section class="craft-ings" data-craft-drop="ings">
        <header class="craft-h"><h3>Ingredients</h3><span class="muted small">${plural(r.ingredients.length, 'ingredient')}</span></header>
        <div class="ing-list">${r.ingredients.map(g => {
          const it = ix().byId.items.get(g.itemId);
          return `<div class="ing" data-ing="${esc(g.itemId)}">
            ${it ? miniPic(it, 'big') : ''}<button class="link ing-name" data-craft="select" data-id="${esc(g.itemId)}" title="Edit the recipe of ${esc(it?.name)}">${esc(it ? it.name : '(missing item)')}</button>
            <span class="spacer"></span>
            <span class="muted">×</span><input type="number" class="num" min="1" step="1" value="${g.qty}" data-craft-qty data-fk="craft-qty:${esc(g.itemId)}" aria-label="Quantity of ${esc(it?.name)}">
            <button class="icon-btn" data-craft="remove" data-id="${esc(g.itemId)}" title="Remove ingredient">${icon('x')}</button>
          </div>`;
        }).join('')}</div>
        <div class="dropzone">${icon('plus')}<span>Drag items here from the browser, or click <b>+</b> on an item.</span></div>
        ${usedIn.length ? `<div class="craft-used"><span class="muted small">${esc(target.name)} is an ingredient of:</span> ${usedIn.map(u => `<button class="chip" data-craft="select" data-id="${esc(u.id)}">${miniPic(u)}${esc(u.name)}</button>`).join('')}</div>` : ''}
      </section>`;
  }
  return `<div class="craft">${browser}<div class="craft-main">${main}</div></div>`;
}

function renderCrafting(el) {
  if (craft.id && !craftItem()) craft.id = null;
  const g = $('#craftGrid'), st = g ? g.scrollTop : 0;
  preserveFocus(() => { el.innerHTML = craftViewHTML(); });
  const g2 = $('#craftGrid');
  if (g2) g2.scrollTop = st;
}

function openCrafting(itemId) {
  craft.id = itemId;
  setTab('crafting');
}

function craftSelect(id) {
  craft.id = id;
  renderBoard();
  requestAnimationFrame(() => { const t = $(`.ctile[data-citem="${CSS.escape(id)}"]`); if (t) t.scrollIntoView({ block: 'nearest' }); });
}

function craftAddIngredient(itemId) {
  const target = craftItem();
  if (!target) { craftSelect(itemId); return; }
  if (itemId === target.id) { toast('An item can\'t be an ingredient of itself.', { type: 'warn', timeout: 2000 }); return; }
  const it = findEntity(state, 'items', itemId);
  if (!it) return;
  const tid = target.id;
  act(`Add "${it.name}" to the recipe of "${target.name}"`, s => {
    const t = findEntity(s, 'items', tid);
    if (!t.recipe) t.recipe = newRecipe();
    const ex = t.recipe.ingredients.find(g => g.itemId === itemId);
    if (ex) ex.qty++; else t.recipe.ingredients.push({ itemId, qty: 1 });
  });
}

function initCrafting() {
  const el = $('#board');
  const on = () => ui.tab === 'crafting';

  el.addEventListener('click', e => {
    if (!on()) return;
    const b = e.target.closest('[data-craft]');
    const target = craftItem();
    if (b) {
      const a = b.dataset.craft, id = b.dataset.id;
      if (a === 'add') craftAddIngredient(id);
      else if (a === 'select') craftSelect(id);
      else if (a === 'close') { craft.id = null; renderBoard(); }
      else if (a === 'open-item') select('items', target.id, { switchTab: true, scroll: true });
      else if (a === 'remove' && target) {
        const nm = findEntity(state, 'items', id)?.name || 'ingredient', tid = target.id;
        const token = act(`Remove "${nm}" from the recipe of "${target.name}"`, s => { const t = findEntity(s, 'items', tid); t.recipe.ingredients = t.recipe.ingredients.filter(g => g.itemId !== id); });
        toast(`Removed "${nm}".`, { action: { label: 'Undo', fn: () => undoStep(token) }, timeout: 5000 });
      } else if (a === 'clear' && target) {
        const tid = target.id;
        const token = act(`Clear the recipe of "${target.name}"`, s => { findEntity(s, 'items', tid).recipe = null; });
        toast(`Cleared the recipe of "${target.name}".`, { action: { label: 'Undo', fn: () => undoStep(token) }, timeout: 7000 });
      }
      return;
    }
    const t = e.target.closest('.ctile');
    if (t) craftSelect(t.dataset.citem);
  });

  el.addEventListener('keydown', e => {
    if (!on()) return;
    const t = e.target.closest('.ctile');
    if (t && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); craftSelect(t.dataset.citem); }
    if (t && e.key === '+') { e.preventDefault(); craftAddIngredient(t.dataset.citem); }
    if (e.key === 'Escape' && e.target.matches('input')) e.target.blur();
  });

  el.addEventListener('input', e => {
    if (!on()) return;
    if (e.target.id === 'search') { craft.q = e.target.value; $('#craftGrid').innerHTML = craftBrowserGridHTML(); }
  });

  el.addEventListener('change', e => {
    if (!on()) return;
    const t = e.target, target = craftItem();
    if (t.matches('[data-craft-cat]')) { craft.cat = t.value; $('#craftGrid').innerHTML = craftBrowserGridHTML(); return; }
    if (!target) return;
    const v = Math.max(1, Math.round(parseFloat(t.value) || 1)), tid = target.id;
    if (t.matches('[data-craft-output]')) {
      if ((target.recipe?.output || 1) === v) { t.value = v; return; }
      act(`Set "${target.name}" recipe to make ${v}`, s => { const x = findEntity(s, 'items', tid); if (!x.recipe) x.recipe = newRecipe(); x.recipe.output = v; });
    } else if (t.matches('[data-craft-qty]')) {
      const iid = t.closest('[data-ing]').dataset.ing;
      const nm = findEntity(state, 'items', iid)?.name || 'ingredient';
      act(`Set ${nm} ×${v} in the recipe of "${target.name}"`, s => { findEntity(s, 'items', tid).recipe.ingredients.find(g => g.itemId === iid).qty = v; });
    }
  });

  // Drag & drop: browser tiles onto the target slot (choose item) or the ingredients box (add ingredient).
  el.addEventListener('dragstart', e => {
    if (!on()) return;
    const t = e.target.closest('.ctile');
    if (!t) return;
    drag = { kind: 'items', id: t.dataset.citem };
    e.dataTransfer.setData('text/plain', `easy-loot:items:${drag.id}`);
    e.dataTransfer.effectAllowed = 'copy';
    requestAnimationFrame(() => t.classList.add('dragging'));
  });
  el.addEventListener('dragover', e => {
    if (!on() || !drag || drag.kind !== 'items') return;
    const z = e.target.closest('[data-craft-drop]');
    if (!z || (z.dataset.craftDrop === 'ings' && !craftItem())) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    $$('[data-craft-drop].drop-target').forEach(n => { if (n !== z) n.classList.remove('drop-target'); });
    z.classList.add('drop-target');
  });
  el.addEventListener('dragleave', e => {
    const z = e.target.closest('[data-craft-drop]');
    if (z && !z.contains(e.relatedTarget)) z.classList.remove('drop-target');
  });
  el.addEventListener('drop', e => {
    if (!on() || !drag || drag.kind !== 'items') return;
    const z = e.target.closest('[data-craft-drop]');
    if (!z) return;
    e.preventDefault();
    z.classList.remove('drop-target');
    const id = drag.id;
    if (z.dataset.craftDrop === 'target') craftSelect(id); else craftAddIngredient(id);
  });
}
