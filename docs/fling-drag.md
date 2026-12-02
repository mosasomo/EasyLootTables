# Fling drag: drag, drop and throw tiles

This is a spec for the tile drag used across Easy Loot Tables. It is written so that a developer or an AI model can rebuild the
feature from scratch, in this app or another one. The reference implementation is `js/fling.js` (the engine) plus a small
"context" in each tab (`js/ui-board.js`, `js/ui-categorize.js`, `js/ui-crafting.js`), with the styles in `css/app.css`
(search for "Fling drag").

## 1. What the user experiences

1. **Pick up.** Press on a tile and move the pointer at least 3 px. A copy of the tile (the **ghost**) lifts out: it scales up
   to 1.08 and gets a glowing accent border and a big soft shadow. The original tile stays in place, faded to 35 % opacity.
   The cursor becomes `grabbing` everywhere and text selection is turned off.
2. **Carry.** The ghost stays glued to the pointer, at the exact spot where it was grabbed. It **leans into the motion**:
   it rotates up to ±22° in proportion to the horizontal speed, and the rotation is smoothed so it swings rather than
   snaps. When the pointer stops, the ghost straightens up again.
3. **Hover a drop zone.** The zone under the pointer highlights. Depending on the zone this is a dashed accent outline, an
   insertion bar before a tile, or an "append at end" marker. The ghost settles down a little (scale 0.94).
4. **Drop.** If you let go over a zone, the ghost **glides** into the exact spot where the tile will end up. It takes
   170–320 ms, eases out, straightens up and shrinks to the landed size. Then the change is applied, a **ring burst**
   expands from the landing point, and the real element briefly **pops** (springy scale-up plus an accent flash).
5. **Throw.** If you let go **while still moving** (≥ 150 px/s over the last 100 ms), the tile doesn't stop. It keeps flying
   at the same speed in the same direction, curves around towards its destination and slows to a stop on landing. On the way
   it does a full 360° spin (720° for hard throws, above 2000 px/s) and swells slightly mid-air. Then come the burst and
   the pop, as for a drop.
6. **Miss / cancel.** A slow release away from any zone, a throw with nothing in that direction, `Esc` during the drag,
   `pointercancel`, or the window losing focus all make the ghost glide back home (300 ms, ease-out-cubic, upright, scale 1).
   The original tile then returns to full opacity.
7. **Plain clicks still work.** A press that moves less than 3 px is a normal click, so the tile gets selected as usual. The
   click that the browser fires after a real drag is swallowed, so dropping never accidentally clicks something.
8. **Reduced motion.** If `prefers-reduced-motion: reduce` is on, there are no flights or bursts: the change applies at once
   and the ghost disappears.

## 2. Where throws go (per tab)

| Tab | Drop zones | Where a throw goes |
| --- | --- | --- |
| Crafting | The crafting slot (pick the item whose recipe you're editing) and the Ingredients box (add it) | **Any direction** → Ingredients. If no recipe is open yet → the crafting slot. |
| Items / Mobs / Structures / Biomes | Each column (inserted before the tile under the pointer, or at the end). Reordering inside the tile's own column is **quiet**: it settles in with no ring burst or pop. | The column it was aimed at (appended at the end). Never the tile's own column. |
| Categorize | Each category column | The category it was aimed at |
| Any tab, item tiles while a mob/structure is selected | The side panel's loot table (adds the item) | Included in the aiming as one more target |

**Aiming** (`flingAim`): every candidate zone except the one the tile came from is measured from the ghost's centre to the
centre of the zone's *visible* part, meaning its rect clipped by every scrolling ancestor and the window. Zones scrolled
out of view are skipped. Each candidate gets the score `angle_between(throw velocity, direction to zone) in degrees + distance_px / 40`,
and the lowest score wins, provided its angle is ≤ 80°. If no zone qualifies, the tile returns home.

### Keyboard hop (0–9 / X filing keys)
Pressing a number key (or X) files the hovered or selected tile into that column, and the tile makes a **quick hop** there
(`flingHop` in js/fling.js, called from the key handler in js/app.js):
1. Measure the tile's rect, then apply the move straight away. The state changes instantly, so repeated keypresses and
   "advance to the next item" keep working.
2. On the next frame, find the re-rendered tile. If it's still in the same column, do nothing. Otherwise hide it
   (`.fling-incoming { visibility: hidden }`) and fly a ghost from the old rect to the new spot.
3. The path is a quadratic Bézier through the midpoint, lifted sideways by `min(80, dist·0.25)` px so it arcs.
   Progress is easeOutCubic, with one 360° spin (sign of dx), a mid-air swell of `1 + 0.12·sin(πt)`, and a duration of
   `clamp(150 + dist·0.12, 180, 280)` ms. That's roughly half the length of a hand throw.
4. On landing, show the real tile, pop it and add a small ring burst. With reduced motion turned on, it just moves.

## 3. The maths (copy these exactly to get the same feel)

### Velocity at release
- On every `pointermove`, push `{x, y, t: performance.now()}`. Drop samples older than 100 ms, but always keep at least 2.
- Velocity = (last − first) / max(dt, 8 ms), in px/ms.
- If the last sample is older than 110 ms at release, the pointer had stopped, so velocity = 0 and it counts as a placed drop.

### Ghost while dragging (every animation frame)
```
pos   = pointer − grabOffset                       // grabOffset = pointerDown − tileRect.topLeft
rot  += (clamp(v.x * 14, −22, 22) − rot) * 0.2     // degrees; v in px/ms
scale+= ((overZone ? 0.94 : 1.08) − scale) * 0.25
transform = translate3d(pos) rotate(rot) scale(scale)   // transform-origin: centre
```
The ghost is `position: fixed; left: 0; top: 0; pointer-events: none` and is appended to `<body>`. Because it ignores the
pointer, `document.elementFromPoint` sees straight through it to find the zone underneath.

### Thrown flight: a quadratic Bézier that starts at the throw's velocity
```
P0 = ghost centre at release, P2 = landing point
dur = clamp(300 + dist * 0.3, 360, 650) ms
C   = P0 + v * dur / 3            // then capped to length max(60, 0.7 * dist) so wild flicks don't loop away
p(t) = 1.5t − 0.5t³               // progress; p'(0) = 1.5, p'(1) = 0, monotonic
B(p) = (1−p)²·P0 + 2(1−p)p·C + p²·P2
```
Why it matches the throw: B'(0) = 2(C − P0) = 2v·dur/3, and dp/dt at 0 = 1.5/dur, so the starting speed = 2v·dur/3 · 1.5/dur = **v**.
The tile leaves the hand at exactly the speed it was thrown, then decelerates to zero at the landing point.

- Rotation: `rot0 + (rEnd − rot0) * easeOutCubic(t)`, where `rEnd = ±360°` (sign of v.x; ±720° when speed > 2 px/ms).
  Ending on a multiple of 360° means it lands upright. Because of ease-out the spin is fast at first and then settles.
- Scale: `(s0 + (sEnd − s0)·t²) · (1 + 0.14·sin(πt))`. It shrinks late towards the landed size and swells in mid-air.
  `sEnd = clamp(landedWidth / tileWidth, 0.3, 1)`.

### Placed drop
The same Bézier with C at the midpoint (a straight line), `p = easeOutCubic(t)`, `dur = clamp(140 + dist * 0.4, 170, 320)`, and `rEnd = 0`.

### Landing
In order: apply the change, then add the burst at the landing point, then fade the ghost out (opacity 1 → 0 over 140 ms) and
remove it. On the next frame, find the element that now represents the tile (the moved tile, the new ingredient row, the
crafting slot) and add the `fling-pop` class. To restart the animation, remove the class, force a reflow, then add it again.
Remove it again on `animationend`.

### Landing point
Land where the result will actually appear:
- Inserting before a tile → that tile's position.
- Appending to a column → the slot right after the last tile, or the start of the next row if that slot doesn't fit.
- Categorize (sorted in project order) → work out the item's future neighbour and land in its place.
- Ingredients → the existing row's picture if the item is already an ingredient, otherwise the "drop here" strip.

The point is always clamped inside the zone's visible rect (20 px margin), so a scrolled list never sends the tile off-screen.

## 4. Styles

```css
.tile { touch-action: pan-y; }   /* horizontal drags work on touch; vertical swipes still scroll */
.fly-ghost { position: fixed; left: 0; top: 0; z-index: 1000; pointer-events: none; will-change: transform;
  background: var(--surface-2); border-color: var(--accent);
  box-shadow: var(--shadow-lg), 0 0 22px rgba(139, 92, 246, .45); }
body.fling-dragging, body.fling-dragging * { cursor: grabbing !important; user-select: none !important; }
.fly-burst { position: fixed; pointer-events: none; border-radius: 50%; border: 2px solid var(--accent);
  box-shadow: 0 0 18px rgba(139, 92, 246, .6); transform: translate(-50%, -50%) scale(.4);
  animation: fly-burst .45s ease-out forwards; }          /* size = landed size, centred on the landing point */
@keyframes fly-burst { to { transform: translate(-50%, -50%) scale(1.9); opacity: 0; } }
.fling-pop { animation: fling-pop .5s cubic-bezier(.2, .9, .3, 1.3); }   /* overshooting spring */
@keyframes fling-pop { 0% { transform: scale(.95); background: var(--accent-weak); border-color: var(--accent);
  box-shadow: 0 0 18px rgba(139, 92, 246, .45); } 100% { transform: none; } }
```
The ghost is a `cloneNode(true)` of the tile. Strip its ids, `data-*`, title, tabindex and selection classes, and set
`aria-hidden`. Give it the tile's exact width and height, and copy any CSS variables that size its contents (here `--pic`),
because the clone lives outside the container that defined them.

## 5. Engine API (how a tab plugs in)

```js
flingRegister({
  tile: '.tile[data-kind]',            // which tiles this context owns
  when: () => ui.tab === 'items',      // is it active right now
  item: tile => ({ kind, id }),        // identity of the dragged thing
  tileFor: item => element,            // find the tile again if the view re-rendered (used to fly home)
  zoneAt(x, y, d, under) => zone|null, // zone = { el, key?, quiet?, ...data commit needs }, captured at release
                                       // quiet: true = plain settle, no burst/pop (same-column reorder)
  mark(zone, d) / unmark(zone, d),     // optional hover highlight (default: .drop-target on zone.el)
  throwZone(d, v) => zone|null,        // where a throw goes; usually flingAim(d, v, candidates)
  refuse(zone, d) => message|null,     // optional: refuse a landing (toast + fly home)
  dest(zone, d, pointer) => { x, y, size },  // landing point (viewport px) and landed width
  commit(zone, d),                     // apply the change (runs when the ghost lands)
  popEl(zone, d) => element,           // element to pop after the change has rendered
});
```
One document-level `pointerdown` (left button only, ignoring inputs, buttons and links) finds the first context whose
`tile` selector matches and whose `when()` is true. Zones carry everything `commit` needs, captured at release time
(for example the recipe id). That way a change made during the flight, such as switching recipes, can't redirect the result.

Implementation rules that prevent bugs:
- Use pointer events plus window-level `pointermove` / `pointerup` / `pointercancel` listeners, not HTML5 drag & drop.
  Native drag can't animate its drag image or report a usable release velocity. Keep native DnD only for dropping files
  from the OS.
- If a mouse `pointermove` arrives with no button held, the release happened outside the window, so cancel. Also cancel on `blur`.
- `Esc` cancels. The button is still down at that point, so swallow the click that follows its release.
- Swallow the post-drag click with a capture-phase `click` listener on `window`, armed at `pointerup` and cleared with
  `setTimeout(…, 0)`.
- At release, snap the ghost to the final pointer position before measuring anything. The follow loop runs on animation
  frames, so it can be one frame behind.
- A released ghost belongs to its own animation. Set the "current drag" to `null` immediately so a new drag can start
  while the old ghost is still flying.

## 6. Tunables (`FLING` in js/fling.js)

| Name | Value | Effect |
| --- | --- | --- |
| `startDist` | 3 px | Movement before a press becomes a drag |
| `throwSpeed` | 0.15 px/ms | Release speed that counts as a throw (lower = more sensitive) |
| `sampleMs` | 100 ms | Window used to measure release velocity |
| `staleMs` | 110 ms | Pointer resting this long before release = a drop, not a throw |
| `aimDeg` | 80° | Widest angle between the throw and a zone for it to be picked |
