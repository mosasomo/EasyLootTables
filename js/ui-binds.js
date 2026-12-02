'use strict';
/* "Binds" dialog: the main keyboard shortcuts and mouse controls. Opened from the top bar or with "?". */

function bindsHTML() {
  // "Ctrl+Shift+Z / Ctrl+Y" -> key caps; "1–9" is a range; a lone "+" is the plus key
  const cap = x => `<kbd>${esc(x)}</kbd>`;
  const keys = s => s.split(' / ').map(alt =>
    alt === '+' ? cap('+') : `<span class="sk-combo">${alt.split('–').map(r => r.split('+').map(cap).join('')).join('<span class="sk-sep">–</span>')}</span>`
  ).join('<span class="sk-sep">/</span>');
  const off = s => s === 'Off' ? `<span class="muted">Off · see Settings</span>` : esc(s);

  // [keys, description] — keys rendered as caps
  const row = ([k, what]) => `<div class="sk-row"><span class="sk-what">${esc(what)}</span><span class="sk-keys">${keys(k)}</span></div>`;
  // [action, description] — mouse actions rendered as plain text
  const mrow = ([act, what]) => `<div class="sk-row"><span class="sk-what">${off(what)}</span><span class="sk-act">${esc(act)}</span></div>`;
  const group = (label, rows, fn = row) => `<div class="sk-group">${label ? `<div class="sk-label">${label}</div>` : ''}${rows.map(fn).join('')}</div>`;

  return `<div class="sk-cols">
    ${group('Editing', [
      ['Ctrl+S', 'Save and snapshot'],
      ['Ctrl+Z', 'Undo'],
      ['Ctrl+Y / Ctrl+Shift+Z', 'Redo'],
      ['/', 'Search'],
    ])}
    ${group('Selected tile', [
      ['Ctrl+D', 'Duplicate'],
      ['Delete / Backspace', 'Delete'],
      ['I', 'Hide / show the details panel'],
    ])}
    ${group('Hovered tile', [
      ['1–9', 'Move to column / category'],
      ['0 / X', 'Move to Unsorted'],
      ['F2', 'Rename'],
    ])}
    ${group('Mouse', [
      ['Drag tile', 'Move it'],
      ['Flick tile', 'Throw it into a column'],
      ['Double-click tile', 'Rename'],
      ['Drag column header', 'Reorder columns'],
    ], mrow)}
    ${group('Scrolling', [
      ['Shift+Wheel', 'Scroll sideways'],
      ['Middle-drag', prefs.middlePan ? 'Pan' : 'Off'],
    ], mrow)}
    <p class="sk-note muted">Change scrolling and panning in <button class="link" data-binds-settings>Settings</button>.</p>
  </div>`;
}

function openBindsDialog() {
  if (document.querySelector('dialog.binds-dialog[open]')) return;
  openModal({
    title: 'Shortcuts', cls: 'binds-dialog', body: bindsHTML(),
    footer: `<span class="muted small">Press <kbd>?</kbd> anytime to open this.</span><span class="spacer"></span><button class="btn primary" data-close>Done</button>`,
    onClick: (e, api) => { if (e.target.closest('[data-binds-settings]')) { api.close(); setTab('settings'); } },
  });
}

document.addEventListener('keydown', e => {
  if (e.key !== '?' || e.ctrlKey || e.metaKey || e.altKey) return;
  if (isTyping(e.target) || document.querySelector('dialog[open]')) return;
  e.preventDefault();
  openBindsDialog();
});
