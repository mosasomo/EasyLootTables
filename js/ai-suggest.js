'use strict';
/* AI category suggestions, computed entirely in this browser.
   A sentence-embedding model turns each item's text and each category's text into vectors; an uncategorized item
   is suggested the category it is closest to (by the category's name and description, and by the items already in it).
   Nothing loads until the user asks for suggestions and agrees to the one-time download. The library comes from
   jsDelivr and the model from Hugging Face; after that, item names and notes never leave the computer. */

const AI_LIB_URL = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js';
/* Two model sizes. temp: softmax temperature, tuned so "x% sure" roughly tracks how often the guess is right. */
const AI_MODELS = {
  small: { id: 'Xenova/all-MiniLM-L6-v2', mb: 22, temp: 0.05, label: 'Fast' },
  large: { id: 'Xenova/bge-base-en-v1.5', mb: 105, temp: 0.03, label: 'Accurate' },
};
function aiModel() { return AI_MODELS[prefs.aiModel] || AI_MODELS.small; }

let _aiPipe = null;           // Promise of the embedding pipeline (memoized; reset on failure so it can be retried)
let _aiPipeModel = null;      // which model _aiPipe is
const _aiCache = new Map();   // model id + text → Float32Array (unit length)

/** Loads the library and model m (an AI_MODELS entry) once. onProgress(0..1) is called while files download. */
function aiLoad(m, onProgress) {
  if (_aiPipe && _aiPipeModel === m.id) return _aiPipe;
  _aiPipeModel = m.id;
  const pipe = _aiPipe = (async () => {
    const T = await import(AI_LIB_URL);
    T.env.allowLocalModels = false; // never look for /models/ next to the page
    // The Cache API is missing or refused on some origins (file:// in some browsers): fall back to the HTTP cache.
    let cacheOk = typeof caches !== 'undefined';
    if (cacheOk) { try { await caches.open('elt-ai-probe'); } catch { cacheOk = false; } }
    T.env.useBrowserCache = cacheOk;
    const files = new Map();
    return T.pipeline('feature-extraction', m.id, {
      dtype: 'q8',
      progress_callback: p => {
        if (p.status !== 'progress' || !p.total || !onProgress) return;
        files.set(p.file, [p.loaded, p.total]);
        let a = 0, b = 0;
        for (const [l, t] of files.values()) { a += l; b += t; }
        onProgress(b ? a / b : 0);
      },
    });
  })();
  pipe.catch(() => { if (_aiPipe === pipe) { _aiPipe = null; _aiPipeModel = null; } });
  return pipe;
}

/** Embeds texts with model m in batches, yielding to the page between batches. onProgress(done, total).
    Returns a function text → vector. */
async function aiEmbed(texts, m, onProgress) {
  const pipe = await aiLoad(m);
  const key = t => m.id + '|' + t;
  const todo = [...new Set(texts.filter(t => !_aiCache.has(key(t))))];
  const B = 32;
  for (let i = 0; i < todo.length; i += B) {
    const batch = todo.slice(i, i + B);
    const out = await pipe(batch, { pooling: 'mean', normalize: true });
    const dim = out.dims[out.dims.length - 1];
    batch.forEach((t, k) => _aiCache.set(key(t), out.data.slice(k * dim, (k + 1) * dim)));
    if (onProgress) onProgress(Math.min(i + B, todo.length), todo.length);
    await new Promise(r => setTimeout(r, 0));
  }
  return t => _aiCache.get(key(t));
}

function aiItemText(it, s) {
  const parts = [it.name];
  if (it.notes) parts.push(it.notes.trim().replace(/[.!?]+$/, ''));
  if (it.recipe && it.recipe.ingredients.length) {
    const names = it.recipe.ingredients.map(g => findEntity(s, 'items', g.itemId)?.name).filter(Boolean);
    if (names.length) parts.push('Made from ' + names.join(', '));
  }
  return parts.join('. ').slice(0, 500);
}
function aiCatText(c) { return c.description ? `${c.name}: ${c.description.trim()}` : c.name; }

function aiDot(a, b) { let d = 0; for (let i = 0; i < a.length; i++) d += a[i] * b[i]; return d; }
function aiMean(vs) {
  const m = new Float32Array(vs[0].length);
  for (const v of vs) for (let i = 0; i < m.length; i++) m[i] += v[i];
  const n = Math.hypot(...m) || 1;
  for (let i = 0; i < m.length; i++) m[i] /= n;
  return m;
}

/** Suggests a category for every uncategorized item of project s ({ items, categories }), using model m.
    Returns Map<itemId, { catId, p }> where p (0..1) is how sure the model is, compared with the other categories. */
async function aiSuggest(s, m, onProgress) {
  const cats = s.categories;
  if (!cats.length) return new Map();
  const catIds = new Set(cats.map(c => c.id));
  const open = s.items.filter(it => !catIds.has(it.categoryId));
  if (!open.length) return new Map();

  const itemText = new Map(s.items.map(it => [it.id, aiItemText(it, s)]));
  const vec = await aiEmbed([...cats.flatMap(c => [aiCatText(c), c.name]), ...itemText.values()], m, onProgress);
  const iv = new Map(s.items.map(it => [it.id, vec(itemText.get(it.id))]));

  // Per category: its own text ("Name: description", and the bare name), and the average of the items already in it.
  const refs = cats.map(c => {
    const members = s.items.filter(it => it.categoryId === c.id).map(it => iv.get(it.id));
    return { id: c.id, full: vec(aiCatText(c)), name: vec(c.name), mean: members.length ? aiMean(members) : null };
  });
  const ownSim = (v, r) => (aiDot(v, r.full) + aiDot(v, r.name)) / 2;
  // Some categories sit close to everything (a "hub") and would win too often. Subtract half of each category's
  // average similarity over all the project's items, so a category wins only when an item is unusually close to it.
  const all = [...iv.values()];
  const avg = f => all.reduce((a, v) => a + f(v), 0) / all.length;
  const ownMu = refs.map(r => avg(v => ownSim(v, r)));
  const memMu = refs.map(r => r.mean ? avg(v => aiDot(v, r.mean)) : 0);

  const T = m.temp;
  const out = new Map();
  for (const it of open) {
    const v = iv.get(it.id);
    const sc = refs.map((r, k) => {
      const own = ownSim(v, r) - 0.5 * ownMu[k];
      return r.mean ? 0.5 * own + 0.5 * (aiDot(v, r.mean) - 0.5 * memMu[k]) : own;
    });
    // Softmax over the categories turns scores into a share of confidence.
    const best = sc.indexOf(Math.max(...sc));
    const z = sc.reduce((a, x) => a + Math.exp((x - sc[best]) / T), 0);
    out.set(it.id, { catId: refs[best].id, p: 1 / z });
  }
  return out;
}
