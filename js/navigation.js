'use strict';
/* Mouse navigation, app-wide:
   - Middle-click drag pans whatever is under the pointer (like Clip Studio Paint's hand tool).
   - The mouse wheel scrolls smoothly (eased, like lenis.dev), and sideways when the thing under the pointer
     can't scroll vertically (like Premiere Pro's timeline). Turned off for people who ask the OS for reduced motion. */

function scrollsY(el) {
  const o = getComputedStyle(el).overflowY;
  return (o === 'auto' || o === 'scroll' || el === document.scrollingElement) && el.scrollHeight > el.clientHeight + 1;
}
function scrollsX(el) {
  const o = getComputedStyle(el).overflowX;
  return (o === 'auto' || o === 'scroll' || el === document.scrollingElement) && el.scrollWidth > el.clientWidth + 1;
}
/** Nearest ancestors (including el) that can scroll vertically / horizontally. */
function scrollParents(el) {
  let y = null, x = null;
  for (let n = el instanceof Element ? el : el?.parentElement; n && (!y || !x); n = n.parentElement) {
    if (!y && scrollsY(n)) y = n;
    if (!x && scrollsX(n)) x = n;
  }
  return { x, y };
}

/* ---------- smooth wheel scrolling (Lenis-style) ----------
   Each wheel tick moves a target position; every frame the real scroll position glides a fraction of the
   remaining distance toward it, so scrolling eases out instead of jumping. */

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const smoothOn = () => prefs.smoothScroll && !reduceMotion.matches; // settings: js/prefs.js
const smooth = new Map();  // element -> { axis: { target, pos, set } } for the axes it's animating
let smoothRaf = 0;

const AX = {
  y: { prop: 'scrollTop', max: el => el.scrollHeight - el.clientHeight },
  x: { prop: 'scrollLeft', max: el => el.scrollWidth - el.clientWidth },
};
/** Where el will end up on this axis (its animation target, or its current position). */
function scrollGoal(el, axis) {
  const a = smooth.get(el)?.[axis];
  return a ? a.target : el[AX[axis].prop];
}
function canMove(el, axis, delta) {
  const g = scrollGoal(el, axis);
  return delta < 0 ? g > 0.5 : g < AX[axis].max(el) - 0.5;
}
function smoothScrollBy(el, axis, delta) {
  const { prop, max } = AX[axis];
  if (!smoothOn()) { stopSmooth(el); el[prop] += delta; return; }
  let st = smooth.get(el);
  if (!st) smooth.set(el, st = {});
  let a = st[axis];
  // Start fresh if idle, or if something else (scrollbar drag, keyboard, code) moved it since our last frame.
  if (!a || Math.abs(el[prop] - a.set) > 2) a = st[axis] = { pos: el[prop], target: el[prop], set: el[prop] };
  a.target = Math.max(0, Math.min(max(el), a.target + delta));
  if (!smoothRaf) { smoothLast = performance.now(); smoothRaf = requestAnimationFrame(smoothTick); }
}
function stopSmooth(el) { smooth.delete(el); }

let smoothLast = 0;
function smoothTick(now) {
  const dt = Math.min(100, now - smoothLast);
  smoothLast = now;
  const k = 1 - Math.pow(1 - smoothLerp(), dt / (1000 / 60)); // frame-rate independent easing
  for (const [el, st] of smooth) {
    if (!el.isConnected) { smooth.delete(el); continue; }
    for (const axis of ['x', 'y']) {
      const a = st[axis];
      if (!a) continue;
      const { prop } = AX[axis];
      if (Math.abs(el[prop] - a.set) > 2) { delete st[axis]; continue; } // taken over by something else
      a.pos += (a.target - a.pos) * k;
      if (Math.abs(a.target - a.pos) < 0.5) a.pos = a.target;
      el[prop] = a.pos;
      a.set = el[prop]; // browsers round scroll positions; remember what actually stuck
      if (a.pos === a.target) delete st[axis];
    }
    if (!st.x && !st.y) smooth.delete(el);
  }
  smoothRaf = smooth.size ? requestAnimationFrame(smoothTick) : 0;
}

/** Nearest ancestor (including el) that scrolls on this axis and still has room to move by delta. */
function scrollerFor(el, axis, delta) {
  const test = axis === 'y' ? scrollsY : scrollsX;
  for (let n = el instanceof Element ? el : el?.parentElement; n; n = n.parentElement) {
    if (test(n) && canMove(n, axis, delta)) return n;
  }
  return null;
}

document.addEventListener('wheel', e => {
  if (e.ctrlKey || e.defaultPrevented) return;                        // pinch / Ctrl+wheel zoom
  if (e.target.closest?.('input, select, textarea')) return;          // let form fields keep their own wheel behavior
  const unit = (e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? innerHeight * 0.9 : 1) * prefs.wheelSpeed;
  const native = !smoothOn() && prefs.wheelSpeed === 1; // nothing to change about normal scrolling
  let dx = e.deltaX * unit, dy = e.deltaY * unit;
  if (e.shiftKey && !dx) { dx = dy; dy = 0; }                          // Shift+wheel = sideways
  let handled = false;
  if (dy) {
    const { x, y } = scrollParents(e.target);
    if (y && native) {
      // plain browser scrolling
    } else if (y) {
      // Something here scrolls down: smooth-scroll it (or an outer scroller once it hits its end).
      const t = scrollerFor(e.target, 'y', dy);
      if (t) smoothScrollBy(t, 'y', dy);
      handled = true;
    } else if (x && prefs.wheelSideways) {
      // Nothing scrolls down here: the wheel scrolls sideways instead, like a Premiere Pro timeline.
      const t = scrollerFor(e.target, 'x', dy);
      if (t) smoothScrollBy(t, 'x', dy);
      handled = true;
    }
  }
  if (dx && !native) {
    const t = scrollerFor(e.target, 'x', dx);
    if (t) { smoothScrollBy(t, 'x', dx); handled = true; }
  }
  if (handled) e.preventDefault();
}, { passive: false });

/* ---------- middle-click drag to pan ---------- */

/** What a middle-drag pans: the nearest scrollable thing, on the axes it scrolls itself. Inside a vertical list
 *  (a column of tiles) that's up/down only; the board doesn't slide sideways with it. Short lists that don't
 *  scroll are skipped, so middle-dragging over them pans the board. */
function panTargets(el) {
  for (let n = el instanceof Element ? el : el?.parentElement; n; n = n.parentElement) {
    const x = scrollsX(n), y = scrollsY(n);
    if (x || y) return { x: x ? n : null, y: y ? n : null };
  }
  return { x: null, y: null };
}

let pan = null; // { x, y, sx, sy, mx, my, moved, samples }
document.addEventListener('mousedown', e => {
  if (e.button !== 1 || !prefs.middlePan || e.target.closest('input, select, textarea')) return;
  const { x, y } = panTargets(e.target);
  if (!x && !y) return;
  e.preventDefault(); // stops the browser's autoscroll circle
  if (x) stopSmooth(x);
  if (y) stopSmooth(y);
  pan = { x, y, sx: x?.scrollLeft, sy: y?.scrollTop, mx: e.clientX, my: e.clientY, moved: false, samples: [] };
  document.body.classList.add('panning');
});
window.addEventListener('mousemove', e => {
  if (!pan) return;
  const dx = e.clientX - pan.mx, dy = e.clientY - pan.my;
  if (Math.abs(dx) + Math.abs(dy) > 3) pan.moved = true;
  if (pan.x) pan.x.scrollLeft = pan.sx - dx;
  if (pan.y) pan.y.scrollTop = pan.sy - dy;
  const now = performance.now(), s = pan.samples;
  s.push({ x: e.clientX, y: e.clientY, t: now });
  while (s.length > 2 && now - s[0].t > 100) s.shift();
});

/* ---------- pan momentum ----------
   Letting go of a moving pan keeps it gliding at the release speed, slowing down exponentially (like a phone list).
   Velocity = pointer movement over the last 100 ms; none if the pointer had stopped for 80 ms before release. */
const GLIDE_TAU = 325;     // ms for the speed to drop to ~37 %
const GLIDE_MIN = 0.02;    // px/ms: stop below this
let glide = null;          // { x, y, vx, vy, setX, setY, last, raf }
function stopGlide() { if (glide) { cancelAnimationFrame(glide.raf); glide = null; } }
function startGlide(p) {
  const s = p.samples, now = performance.now();
  if (reduceMotion.matches || s.length < 2 || now - s[s.length - 1].t > 80) return;
  const a = s[0], b = s[s.length - 1], dt = Math.max(b.t - a.t, 8);
  // scrolling moves opposite to the pointer
  const vx = p.x ? -(b.x - a.x) / dt : 0, vy = p.y ? -(b.y - a.y) / dt : 0;
  if (Math.hypot(vx, vy) < 0.1) return;
  glide = { x: p.x, y: p.y, vx, vy, posX: p.x?.scrollLeft, posY: p.y?.scrollTop, setX: p.x?.scrollLeft, setY: p.y?.scrollTop, last: now };
  const tick = t => {
    const g = glide;
    if (!g) return;
    const step = Math.min(50, t - g.last);
    g.last = t;
    // something else moved it (wheel, scrollbar, code): let that win
    if ((g.x && Math.abs(g.x.scrollLeft - g.setX) > 2) || (g.y && Math.abs(g.y.scrollTop - g.setY) > 2)) { glide = null; return; }
    const f = Math.exp(-step / GLIDE_TAU);
    let alive = false;
    if (g.x && Math.abs(g.vx) > GLIDE_MIN) {
      g.posX = clamp(g.posX + g.vx * step, 0, AX.x.max(g.x));
      g.x.scrollLeft = g.posX; g.setX = g.x.scrollLeft;
      g.vx = g.posX <= 0 || g.posX >= AX.x.max(g.x) ? 0 : g.vx * f; // hit an edge: stop on that axis
      alive = true;
    }
    if (g.y && Math.abs(g.vy) > GLIDE_MIN) {
      g.posY = clamp(g.posY + g.vy * step, 0, AX.y.max(g.y));
      g.y.scrollTop = g.posY; g.setY = g.y.scrollTop;
      g.vy = g.posY <= 0 || g.posY >= AX.y.max(g.y) ? 0 : g.vy * f;
      alive = true;
    }
    if (alive) g.raf = requestAnimationFrame(tick); else glide = null;
  };
  glide.raf = requestAnimationFrame(tick);
}
document.addEventListener('mousedown', stopGlide, true); // any click catches a gliding pan
document.addEventListener('wheel', stopGlide, { capture: true, passive: true });
document.addEventListener('touchstart', stopGlide, { capture: true, passive: true });

function endPan(withGlide) {
  if (!pan) return;
  const moved = pan.moved;
  if (moved && withGlide === true) startGlide(pan);
  pan = null;
  document.body.classList.remove('panning');
  // After a real pan, swallow the middle-click so it doesn't open a link etc.
  if (moved) window.addEventListener('auxclick', ev => { ev.preventDefault(); ev.stopPropagation(); }, { capture: true, once: true });
}
window.addEventListener('mouseup', e => { if (e.button === 1) endPan(true); });
window.addEventListener('blur', () => { endPan(false); stopGlide(); });
