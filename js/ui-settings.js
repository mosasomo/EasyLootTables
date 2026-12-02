'use strict';
/* Settings tab: app preferences (scrolling, panning, theme). Project-specific options live in Project settings. */

function renderSettings(el) {
  const st = el.scrollTop;
  const p = prefs, dark = currentTheme() === 'dark';
  const sysReduced = reduceMotion.matches;
  const row = (title, desc, control) => `<div class="set-row"><div class="set-text"><b>${title}</b><span class="muted small">${desc}</span></div><div class="set-ctl">${control}</div></div>`;
  const toggle = (key) => `<label class="switch"><input type="checkbox" data-pref="${key}" ${p[key] ? 'checked' : ''}><span></span></label>`;
  el.innerHTML = `<div class="settings">
    <div class="set-head"><h2>Settings</h2><p class="muted small">Saved in this browser and used for every project. For the project name and game name, see <button class="link" data-set="project">Project settings</button>.</p></div>

    <section class="set-card"><h3>Appearance</h3>
      ${row('Theme', 'Dark glass or light.', `<div class="seg"><button class="seg-btn ${dark ? 'on' : ''}" data-set="theme" data-v="dark">Dark</button><button class="seg-btn ${dark ? '' : 'on'}" data-set="theme" data-v="light">Light</button></div>`)}
    </section>

    <section class="set-card"><h3>Boards</h3>
      ${row('Tile size', 'Size of the tiles in the board columns.',
        `<select class="sel" data-pref="tileSize">${tileSizeOptions(p.tileSize)}</select>`)}
      ${row('Unsorted tile size', 'Size of the tiles in the Unsorted / Uncategorized pane. Also in the dropdown in the pane header.',
        `<select class="sel" data-pref="poolTile">${tileSizeOptions(p.poolTile)}</select>`)}
      ${row('Unsorted pane position', 'First column, or docked along the bottom like a timeline. You can also drag the pane by its header to move it, and drag its edge to resize it.',
        `<div class="seg"><button class="seg-btn ${p.poolDock === 'left' ? 'on' : ''}" data-set="dock" data-v="left">First column</button><button class="seg-btn ${p.poolDock === 'bottom' ? 'on' : ''}" data-set="dock" data-v="bottom">Bottom</button></div>`)}
    </section>

    <section class="set-card"><h3>Scrolling</h3>
      ${row('Smooth scrolling', sysReduced ? 'Your system is set to reduce motion, so scrolling stays instant no matter what is chosen here.' : 'The mouse wheel glides to a stop instead of jumping.', toggle('smoothScroll'))}
      ${row('Glide', 'How long a scroll keeps easing out. Low is snappy, high is floaty.',
        `<div class="range"><span class="muted small">Snappy</span><input type="range" min="1" max="10" step="1" value="${p.glide}" data-pref="glide" ${p.smoothScroll ? '' : 'disabled'}><span class="muted small">Floaty</span><output>${p.glide}</output></div>`)}
      ${row('Scroll speed', 'How far each wheel notch scrolls.',
        `<div class="range"><input type="range" min="0.5" max="3" step="0.25" value="${p.wheelSpeed}" data-pref="wheelSpeed"><output>${p.wheelSpeed}×</output></div>`)}
      ${row('Wheel scrolls sideways', 'Where nothing can scroll down (column headers, short columns, empty board space) the wheel scrolls the board left and right.', toggle('wheelSideways'))}
      <div class="set-try"><span class="muted small">Try it here:</span><div class="try-box">${Array.from({ length: 40 }, (_, i) => `<div>Line ${i + 1}</div>`).join('')}</div></div>
    </section>

    <section class="set-card"><h3>AI suggestions</h3>
      ${row('Suggest categories', `Shows a <b>Suggest categories</b> button on the Categorize tab. An AI model runs in this browser and guesses a category for each uncategorized item. It is downloaded once from jsDelivr and Hugging Face, after you agree. Item names and notes never leave this computer.`, toggle('aiSuggest'))}
      ${row('AI model', 'Accurate makes noticeably better guesses but is a bigger download and slower on large projects.',
        `<div class="seg">${Object.entries(AI_MODELS).map(([k, m]) => `<button class="seg-btn ${p.aiModel === k ? 'on' : ''}" data-set="aiModel" data-v="${k}" ${p.aiSuggest && !ui.czAiBusy ? '' : 'disabled'}>${m.label} · ${m.mb} MB</button>`).join('')}</div>`)}
      ${row('Minimum confidence', 'Hide suggestions the AI is less sure about. Lower shows more guesses; higher shows fewer, better ones. Category descriptions and already-filed items make it surer.',
        `<div class="range"><input type="range" min="10" max="90" step="5" value="${p.aiMinConf}" data-pref="aiMinConf" ${p.aiSuggest ? '' : 'disabled'}><output>${p.aiMinConf}%</output></div>`)}
    </section>

    <section class="set-card"><h3>Mouse</h3>
      ${row('Middle-click drag to pan', 'Hold the middle mouse button and drag to move boards, columns and lists around.', toggle('middlePan'))}
    </section>

    <div class="set-foot"><button class="btn" data-set="reset">${icon('x')}Reset to defaults</button></div>
  </div>`;
  el.scrollTop = st;
}

function initSettings() {
  const el = $('#board');
  const on = () => ui.tab === 'settings';
  el.addEventListener('input', e => {
    if (!on()) return;
    const k = e.target.dataset.pref;
    if (!k) return;
    if (e.target.type === 'checkbox') { setPref(k, e.target.checked); renderBoard(); return; }
    const v = +e.target.value;
    setPref(k, v);
    const out = e.target.parentElement.querySelector('output'); // update live without re-rendering under the slider
    if (out) out.textContent = k === 'wheelSpeed' ? `${v}×` : k === 'aiMinConf' ? `${v}%` : v;
  });
  el.addEventListener('click', e => {
    if (!on()) return;
    const b = e.target.closest('[data-set]');
    if (!b) return;
    const a = b.dataset.set;
    if (a === 'theme') { if (b.dataset.v !== currentTheme()) toggleTheme(); }
    else if (a === 'project') openProjectSettings();
    else if (a === 'dock') { setPref('poolDock', b.dataset.v); renderBoard(); }
    else if (a === 'aiModel') { setPref('aiModel', b.dataset.v); ui.czSuggest = null; renderBoard(); }
    else if (a === 'reset') { resetPrefs(); renderBoard(); toast('Settings reset to defaults.', { type: 'ok', timeout: 2500 }); }
  });
}
