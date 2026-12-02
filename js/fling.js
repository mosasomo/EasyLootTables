'use strict';
/* Fling: the pointer drag used for every tile in the app.
   Pressing and moving a tile picks up a "ghost" copy that follows the pointer and leans into the motion. Releasing it
   over a drop zone settles it in; releasing it mid-sweep throws it, and it keeps flying (spinning) along a curve into
   the zone the throw was aimed at. Each tab registers a context that says which tiles it owns and what its zones are.
   Full write-up (enough to rebuild it from scratch): docs/fling-drag.md */

const FLING = {
  startDist: 3,     // px the pointer must move before a press becomes a drag
  throwSpeed: 0.15, // px/ms at release that counts as a throw (150 px/s: a gentle flick is enough)
  sampleMs: 100,    // release velocity is measured over this much of the latest movement
  staleMs: 110,     // pointer resting this long before release = a placed drop, not a throw
  aimDeg: 80,       // a throw picks the zone nearest its direction, if within this angle
};
const flingContexts = [];
let fl = null;               // the drag in progress (a released ghost finishes its flight on its own)
let flSwallowClick = false;  // eat the click that the browser fires after a drag ends

/** ctx: {
 *   tile: CSS selector of the tiles it owns          when(): is it active (usually "is my tab showing")
 *   item(tile) -> { kind, id }                        tileFor(item) -> tile element (after a re-render), optional
 *   group?(item) -> [id]                              every id the drag carries (multi-select); default [item.id]
 *   zoneAt(x, y, d, under) -> zone | null             zone = { el, key?, quiet?, ...whatever commit needs }; captured at release
 *                                                     quiet: a plain settle with no burst / pop (e.g. reordering within a column)
 *   mark?(zone, d) / unmark?(zone, d)                 highlight while hovering (default: .drop-target on zone.el)
 *   throwZone(d, v) -> zone | null                    where a throw goes (use flingAim to pick by direction)
 *   refuse?(zone, d) -> message | null                refuse a landing (ghost returns home, message toasts)
 *   dest(zone, d, at) -> { x, y, size }               landing point (viewport px, centre) and landed width
 *   commit(zone, d)                                   apply the change once the ghost lands
 *   popEl?(zone, d) -> element                        element to "pop" after the change re-renders
 * } */
function flingRegister(ctx) { flingContexts.push(ctx); }

/* ---------- helpers for contexts ---------- */

/** Visible part of el: its rect clipped by every scrolling ancestor and the window. */
function flingVisibleRect(el) {
  const r = el.getBoundingClientRect();
  let l = Math.max(r.left, 0), t = Math.max(r.top, 0), rt = Math.min(r.right, innerWidth), b = Math.min(r.bottom, innerHeight);
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    const cs = getComputedStyle(p);
    if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue;
    const pr = p.getBoundingClientRect();
    l = Math.max(l, pr.left); t = Math.max(t, pr.top); rt = Math.min(rt, pr.right); b = Math.min(b, pr.bottom);
  }
  return rt - l > 4 && b - t > 4 ? { left: l, top: t, right: rt, bottom: b, width: rt - l, height: b - t } : null;
}

/** A landing point at the centre of `el`, pulled inside the visible part of `clip` (default: el itself). */
function flingDestAt(el, clip = el, size) {
  const r = el.getBoundingClientRect(), v = flingVisibleRect(clip) || clip.getBoundingClientRect();
  const mx = Math.min(20, v.width / 2), my = Math.min(20, v.height / 2);
  return {
    x: clamp(r.left + r.width / 2, v.left + mx, v.right - mx),
    y: clamp(r.top + r.height / 2, v.top + my, v.bottom - my),
    size: size ?? clamp(Math.min(r.width, r.height), 24, 80),
  };
}

/** Pick the zone whose visible centre is closest to the throw direction (within FLING.aimDeg), preferring nearer ones. */
function flingAim(d, v, zones) {
  const x0 = d.x + d.w / 2, y0 = d.y + d.h / 2, sp = Math.hypot(v.x, v.y) || 1;
  let best = null, bestScore = Infinity;
  for (const z of zones) {
    const r = flingVisibleRect(z.el);
    if (!r) continue;
    const dx = r.left + r.width / 2 - x0, dy = r.top + r.height / 2 - y0, dist = Math.hypot(dx, dy) || 1;
    const ang = Math.acos(clamp((v.x * dx + v.y * dy) / (sp * dist), -1, 1)) * 180 / Math.PI;
    if (ang > FLING.aimDeg) continue;
    const score = ang + dist / 40;
    if (score < bestScore) { bestScore = score; best = z; }
  }
  return best;
}

/** The panel's loot table accepts item tiles while a structure / mob is selected (shared by every context). */
function flingLootZone(d, under) {
  if (d.item.kind !== 'items' || !srcOf()) return null;
  const el = under ? under.closest('[data-loot-drop]') : $('[data-loot-drop]');
  return el ? { el, loot: true, srcId: srcOf().id } : null;
}
function flingLootCommit(z, d) {
  const src = allSources(state).find(s => s.id === z.srcId);
  if (!src) return;
  addEntriesToSource(src.id, d.group);
  const what = d.group.length > 1 ? plural(d.group.length, 'item') : `"${findEntity(state, 'items', d.item.id)?.name}"`;
  toast(`Added ${what} to "${src.name}".`, { type: 'ok', timeout: 1800 });
}

/* ---------- the drag ---------- */

function flingVelocity(d) {
  const s = d.samples, now = performance.now();
  if (s.length < 2 || now - s[s.length - 1].t > FLING.staleMs) return { x: 0, y: 0 };
  const a = s[0], b = s[s.length - 1], dt = Math.max(b.t - a.t, 8);
  return { x: (b.x - a.x) / dt, y: (b.y - a.y) / dt };
}

function flingPlace(d, x, y, rot, s) {
  d.x = x; d.y = y; d.rot = rot; d.scale = s;
  d.ghost.style.transform = `translate3d(${x}px, ${y}px, 0) rotate(${rot}deg) scale(${s})`;
}

/** Runs fn(t) for t in 0..1 over dur ms, then done(). */
function flingTween(dur, fn, done) {
  const t0 = performance.now();
  const step = now => {
    const t = Math.min(1, (now - t0) / dur);
    fn(t);
    if (t < 1) requestAnimationFrame(step); else done();
  };
  requestAnimationFrame(step);
}

function flingZoneAt(d, x, y) {
  const under = document.elementFromPoint(x, y);
  if (!under) return null;
  return flingLootZone(d, under) || d.ctx.zoneAt(x, y, d, under);
}
const flingSameZone = (a, b) => a === b || (!!a && !!b && a.el === b.el && a.key === b.key);
function flingMark(d, z) {
  if (flingSameZone(z, d.zone)) { d.zone = z; return; }
  if (d.zone) (d.ctx.unmark && !d.zone.loot ? d.ctx.unmark(d.zone, d) : d.zone.el.classList.remove('drop-target'));
  if (z) (d.ctx.mark && !z.loot ? d.ctx.mark(z, d) : z.el.classList.add('drop-target'));
  d.zone = z;
}

function flingDown(e, tile, ctx) {
  const r = tile.getBoundingClientRect();
  const item = ctx.item(tile);
  fl = {
    ctx, tile, item, group: ctx.group?.(item) || [item.id], others: [], pid: e.pointerId, started: false, samples: [], zone: null,
    sx: e.clientX, sy: e.clientY, px: e.clientX, py: e.clientY, ox: e.clientX - r.left, oy: e.clientY - r.top, w: r.width, h: r.height,
  };
  addEventListener('pointermove', flingMove);
  addEventListener('pointerup', flingUp);
  addEventListener('pointercancel', flingCancelEvt);
  addEventListener('keydown', flingKey, true);
}

function flingDetach() {
  removeEventListener('pointermove', flingMove);
  removeEventListener('pointerup', flingUp);
  removeEventListener('pointercancel', flingCancelEvt);
  removeEventListener('keydown', flingKey, true);
}

/** A fixed-position copy of a tile, sized like it, appended to <body>. */
function flingGhost(tile, w, h) {
  const g = tile.cloneNode(true);
  g.classList.add('fly-ghost');
  g.classList.remove('is-sel', 'dragging', 'drop-target', 'drop-before', 'fling-pop');
  for (const a of ['id', 'title', 'tabindex', 'role', 'aria-pressed', 'draggable']) g.removeAttribute(a);
  for (const a of Object.keys(g.dataset)) delete g.dataset[a];
  g.setAttribute('aria-hidden', 'true');
  g.style.width = w + 'px';
  g.style.height = h + 'px';
  g.style.setProperty('--pic', getComputedStyle(tile).getPropertyValue('--pic'));
  document.body.appendChild(g);
  return g;
}

/** Keyboard filing (0–9 / X): apply() moves the tile at once, and a ghost makes a quick spinning hop from where it was
 *  to where it now is. find() returns the tile element after the re-render. No hop if it stayed in the same column. */
function flingHop(tile, apply, find) {
  const from = tile && flingVisibleRect(tile) && tile.getBoundingClientRect();
  const fromCol = tile?.closest('.col-body');
  const fromKey = fromCol ? fromCol.dataset.col ?? fromCol.dataset.cz : null;
  apply();
  if (!from || reduceMotion.matches) return;
  requestAnimationFrame(() => {
    const to = find(), col = to?.closest('.col-body');
    if (!to || !col || (col.dataset.col ?? col.dataset.cz) === fromKey) return;
    const dest = flingDestAt(to, col, from.width);
    const d = { ghost: flingGhost(to, from.width, from.height), w: from.width, h: from.height };
    to.classList.add('fling-incoming');
    const x0 = from.left + d.w / 2, y0 = from.top + d.h / 2;
    const dx = dest.x - x0, dy = dest.y - y0, dist = Math.hypot(dx, dy) || 1;
    // control point: the midpoint lifted sideways, so it arcs instead of sliding
    const lift = Math.min(80, dist * 0.25);
    const cx = (x0 + dest.x) / 2 + (dy / dist) * lift * Math.sign(dx || 1), cy = (y0 + dest.y) / 2 - Math.abs(dx / dist) * lift;
    const rEnd = dx < 0 ? -360 : 360;
    flingTween(clamp(150 + dist * 0.12, 180, 280), t => {
      const p = 1 - (1 - t) ** 3, u = 1 - p;
      const x = u * u * x0 + 2 * u * p * cx + p * p * dest.x;
      const y = u * u * y0 + 2 * u * p * cy + p * p * dest.y;
      flingPlace(d, x - d.w / 2, y - d.h / 2, rEnd * p, 1 + 0.12 * Math.sin(Math.PI * t));
    }, () => {
      to.classList.remove('fling-incoming');
      to.classList.add('fling-pop');
      to.addEventListener('animationend', () => to.classList.remove('fling-pop'), { once: true });
      flingBurst(dest.x, dest.y, Math.min(d.w, 56));
      d.ghost.remove();
    });
  });
}

function flingStart(d) {
  d.started = true;
  const g = d.ghost = flingGhost(d.tile, d.w, d.h);
  flingPlace(d, d.sx - d.ox, d.sy - d.oy, 0, 1);
  d.tile.classList.add('dragging');
  if (d.group.length > 1) { // carrying a multi-selection: a stacked ghost with a count, the other tiles fade too
    g.classList.add('fly-stack');
    g.insertAdjacentHTML('beforeend', `<span class="fly-count">${d.group.length}</span>`);
    const ids = new Set(d.group);
    d.others = $$(d.ctx.tile).filter(t => t !== d.tile && ids.has(t.dataset.id));
    d.others.forEach(t => t.classList.add('dragging'));
  }
  document.body.classList.add('fling-dragging');
  const frame = () => {
    if (fl !== d) return;
    const v = flingVelocity(d);
    flingPlace(d, d.px - d.ox, d.py - d.oy,
      d.rot + (clamp(v.x * 14, -22, 22) - d.rot) * 0.2,      // lean into the motion, smoothed
      d.scale + ((d.zone ? 0.94 : 1.08) - d.scale) * 0.25);  // lifted; settles a little over a drop zone
    d.raf = requestAnimationFrame(frame);
  };
  d.raf = requestAnimationFrame(frame);
}

function flingMove(e) {
  const d = fl;
  if (!d || e.pointerId !== d.pid) return;
  if (e.pointerType === 'mouse' && !(e.buttons & 1)) { flingCancelEvt(e); return; } // released outside the window
  if (!d.started) {
    if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < FLING.startDist) return;
    flingStart(d);
  }
  d.px = e.clientX; d.py = e.clientY;
  const now = performance.now();
  d.samples.push({ x: e.clientX, y: e.clientY, t: now });
  while (d.samples.length > 2 && now - d.samples[0].t > FLING.sampleMs) d.samples.shift();
  flingMark(d, flingZoneAt(d, e.clientX, e.clientY));
}

/** Stop following the pointer; the ghost then flies somewhere on its own. */
function flingRelease(d) {
  flingDetach();
  fl = null;
  cancelAnimationFrame(d.raf);
  flingPlace(d, d.px - d.ox, d.py - d.oy, d.rot, d.scale);
  flingMark(d, null);
  document.body.classList.remove('fling-dragging');
}

function flingFinish(d) {
  d.tile.classList.remove('dragging');
  d.others.forEach(t => t.classList.remove('dragging'));
  const g = d.ghost;
  if (reduceMotion.matches) { g.remove(); return; }
  g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, fill: 'forwards' }).onfinish = () => g.remove();
}

function flingUp(e) {
  const d = fl;
  if (!d || e.pointerId !== d.pid) return;
  if (!d.started) { flingDetach(); fl = null; return; } // a plain click
  d.px = e.clientX; d.py = e.clientY;
  const v = flingVelocity(d);
  const z = flingZoneAt(d, e.clientX, e.clientY);
  flingRelease(d);
  flSwallowClick = true;
  setTimeout(() => { flSwallowClick = false; }, 0);
  if (z) { flingLand(d, z, v, false); return; }
  if (Math.hypot(v.x, v.y) >= FLING.throwSpeed) {
    const tz = d.ctx.throwZone?.(d, v);
    if (tz) { flingLand(d, tz, v, true); return; }
  }
  flingReturn(d);
}

function flingCancelEvt(e) {
  const d = fl;
  if (!d || e.pointerId !== d.pid) return;
  flingAbort(d);
}
function flingAbort(d) {
  if (!d.started) { flingDetach(); fl = null; return; }
  flingRelease(d);
  flingReturn(d);
}

function flingKey(e) {
  const d = fl;
  if (e.key !== 'Escape' || !d?.started) return;
  e.preventDefault();
  e.stopPropagation();
  flingRelease(d);
  flSwallowClick = true; // the button is still down; its release must not click
  addEventListener('pointerup', () => setTimeout(() => { flSwallowClick = false; }, 0), { once: true });
  flingReturn(d);
}

/** Glide back to the tile it came from. */
function flingReturn(d) {
  const tile = d.tile.isConnected ? d.tile : d.ctx.tileFor?.(d.item);
  const home = tile && flingVisibleRect(tile) && tile.getBoundingClientRect();
  if (!home || reduceMotion.matches) { flingFinish(d); return; }
  d.others.forEach(t => t.classList.remove('dragging'));
  const x0 = d.x, y0 = d.y, r0 = d.rot, s0 = d.scale;
  flingTween(300, t => {
    const p = 1 - (1 - t) ** 3;
    flingPlace(d, x0 + (home.left - x0) * p, y0 + (home.top - y0) * p, r0 * (1 - p), s0 + (1 - s0) * p);
  }, () => { d.tile.classList.remove('dragging'); d.others.forEach(t => t.classList.remove('dragging')); d.ghost.remove(); });
}

/** Fly the ghost into a zone (a short settle when dropped, a spinning arc when thrown), then apply the change. */
function flingLand(d, zone, v, thrown) {
  const no = zone.loot ? null : d.ctx.refuse?.(zone, d);
  if (no) { toast(no, { type: 'warn', timeout: 2000 }); flingReturn(d); return; }
  const at = { x: d.px, y: d.py };
  const dest = zone.loot ? (thrown ? flingDestAt(zone.el, zone.el, 40) : { ...at, size: 32 }) : d.ctx.dest(zone, d, at);
  const commit = () => {
    if (zone.loot) flingLootCommit(zone, d); else d.ctx.commit(zone, d);
    requestAnimationFrame(() => {
      const n = !zone.loot && !zone.quiet && d.ctx.popEl?.(zone, d);
      if (!n) return;
      n.classList.remove('fling-pop');
      void n.offsetWidth; // restart the animation
      n.classList.add('fling-pop');
      n.addEventListener('animationend', () => n.classList.remove('fling-pop'), { once: true });
    });
  };
  if (reduceMotion.matches) { commit(); flingFinish(d); return; }

  const x0 = d.x + d.w / 2, y0 = d.y + d.h / 2, r0 = d.rot, s0 = d.scale;
  const dist = Math.hypot(dest.x - x0, dest.y - y0);
  const speed = Math.hypot(v.x, v.y);
  const sEnd = clamp(dest.size / d.w, 0.3, 1);
  let dur, cx, cy, rEnd;
  if (thrown) {
    // Quadratic Bézier whose start velocity equals the throw: the tile carries its momentum, then curves in.
    // With progress p(t) = 1.5t − 0.5t³, p'(0) = 1.5 and B'(0) = 2(C − P0), so C − P0 = v·dur/3 matches the speed.
    dur = clamp(300 + dist * 0.3, 360, 650);
    cx = v.x * dur / 3; cy = v.y * dur / 3;
    const cl = Math.hypot(cx, cy), maxL = Math.max(60, dist * 0.7); // cap the arc so a wild flick doesn't loop away
    if (cl > maxL) { cx *= maxL / cl; cy *= maxL / cl; }
    cx += x0; cy += y0;
    rEnd = (v.x < 0 ? -360 : 360) * (speed > 2 ? 2 : 1); // a full spin (two for a hard throw), landing upright
  } else {
    dur = clamp(140 + dist * 0.4, 170, 320);
    cx = (x0 + dest.x) / 2; cy = (y0 + dest.y) / 2;
    rEnd = 0;
  }
  flingTween(dur, t => {
    const p = thrown ? 1.5 * t - 0.5 * t * t * t : 1 - (1 - t) ** 3; // thrown: leaves at throw speed, slows to a stop
    const u = 1 - p, spin = 1 - (1 - t) ** 3;
    const x = u * u * x0 + 2 * u * p * cx + p * p * dest.x;
    const y = u * u * y0 + 2 * u * p * cy + p * p * dest.y;
    const s = (s0 + (sEnd - s0) * t * t) * (thrown ? 1 + 0.14 * Math.sin(Math.PI * t) : 1); // swells mid-air
    flingPlace(d, x - d.w / 2, y - d.h / 2, r0 + (rEnd - r0) * spin, s);
  }, () => {
    commit();
    if (!zone.quiet) flingBurst(dest.x, dest.y, dest.size);
    flingFinish(d);
  });
}

function flingBurst(x, y, size) {
  const b = document.createElement('div');
  b.className = 'fly-burst';
  Object.assign(b.style, { left: x + 'px', top: y + 'px', width: size + 'px', height: size + 'px' });
  document.body.appendChild(b);
  setTimeout(() => b.remove(), 600);
}

/* ---------- wiring ---------- */

document.addEventListener('pointerdown', e => {
  if (fl || e.button !== 0 || e.target.closest('input, select, textarea, button, a')) return;
  const tile = e.target.closest('.tile');
  if (!tile || tile.classList.contains('fly-ghost')) return;
  const ctx = flingContexts.find(c => tile.matches(c.tile) && c.when());
  if (ctx) flingDown(e, tile, ctx);
});
// The click the browser fires after a drag must not count as a click on whatever is under the pointer.
window.addEventListener('click', e => {
  if (!flSwallowClick) return;
  flSwallowClick = false;
  e.stopPropagation();
  e.preventDefault();
}, true);
window.addEventListener('blur', () => { if (fl) flingAbort(fl); });
