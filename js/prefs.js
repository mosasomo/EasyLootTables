'use strict';
/* App preferences: saved in this browser (localStorage), shared by all projects. Edited on the Settings tab. */

const PREF_DEFAULTS = {
  smoothScroll: true,  // eased wheel scrolling (Lenis-style)
  glide: 2,           // 1 = snappy … 10 = very floaty
  wheelSpeed: 1,       // multiplier for wheel distance
  wheelSideways: true, // wheel scrolls sideways where nothing scrolls down
  middlePan: true,     // middle-click drag pans
  tileSize: 74,        // tile size in board columns (px)
  poolTile: 74,        // tile size in the Unsorted / Uncategorized pane (px)
  poolDock: 'left',    // 'left' = first column, 'bottom' = strip along the bottom
  poolWidth: 258,      // pane width when docked left (px)
  poolHeight: 240,     // pane height when docked bottom (px)
};
const GLIDE_LERP = [0.3, 0.22, 0.17, 0.14, 0.12, 0.1, 0.085, 0.07, 0.055, 0.04]; // share of remaining distance per 60 Hz frame

const prefs = { ...PREF_DEFAULTS };
try {
  const saved = JSON.parse(localStorage.getItem('elt-prefs') || '{}');
  for (const k of Object.keys(PREF_DEFAULTS)) if (typeof saved[k] === typeof PREF_DEFAULTS[k]) prefs[k] = saved[k];
} catch {}

function setPref(key, value) {
  prefs[key] = value;
  try { localStorage.setItem('elt-prefs', JSON.stringify(prefs)); } catch {}
}
function resetPrefs() {
  Object.assign(prefs, PREF_DEFAULTS);
  try { localStorage.removeItem('elt-prefs'); } catch {}
}
function smoothLerp() { return GLIDE_LERP[Math.max(1, Math.min(10, Math.round(prefs.glide))) - 1]; }
