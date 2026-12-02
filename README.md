<p align="center"><img src="docs/icon.svg" width="96" height="96" alt="Easy Loot Tables icon"></p>

<h1 align="center">Easy Loot Tables</h1>

<p align="center">A browser app for game designers to plan and balance the loot systems of a game, tier-list style.<br>
Items, mobs, structures, biomes, categories and crafting recipes, all in one place.</p>

<p align="center"><b>Version 2.1.0</b> · no install, no build step, no server: open <code>index.html</code> and start working.</p>

<p align="center"><a href="https://ko-fi.com/mosasomo"><img src="https://img.shields.io/badge/Support%20me%20on-Ko--fi-FF5E5B?logo=ko-fi&logoColor=white" alt="Support me on Ko-fi"></a></p>

![Categorize tab](docs/categorize.png)

## Features

- **Tier-list boards** for items, mobs, structures and biomes. Reorder, resize or enlarge columns.
- **Multi-select** with `Ctrl` / `Shift`+click.
- **Drag and throw** tiles, or file them with number keys. ([How it works](docs/fling-drag.md))
- **AI category suggestions**, run locally in your browser.
- **Color picker** showing used colors, with a heatmap.
- **Crafting recipes.**
- **Weighted loot tables** with quantities, drop chances and conditions.
- **Balance checks** with real drop chances and warnings.
- **Pictures:** drop images to create tiles.
- **Export / import** JSON, CSV or Markdown (AI-friendly JSON).
- **Auto-save**, undo/redo, snapshots and backups.


https://github.com/user-attachments/assets/da0e47fe-57b1-48c6-9fba-c928142580b0


## Getting started

```bash
git clone https://github.com/mosasomo/EasyLootTables.git
cd EasyLootTables
```

Then open `index.html` in a browser. Chrome or Edge is recommended. Firefox and Safari work too, but they can't keep a linked project file updated automatically.

On first launch a sample project shows how everything fits together. Create your own from the project menu (top left).

## How the loot math works

Each roll of a loot table picks **one** entry, weighted by its weight:

```
chance         = weight ÷ total weight of the table
overall chance = chance × drop chance (if the entry has one)
```

Rarity is a friendly name for a weight range: Common 50+, Uncommon 20–49, Rare 8–19, Epic 3–7, Legendary above 0 up to 2.

## Controls

| Keys / mouse | Action |
|---|---|
| `Ctrl+Z` / `Ctrl+Y` | Undo / redo |
| `Ctrl+S` | Save now and create a snapshot |
| `Ctrl+D` | Duplicate the selected tile |
| `Del` | Delete the selected tile(s) |
| `Ctrl`+click / `Shift`+click | Add a tile to the selection / select every tile in between. Drag, `0`–`9` and `Del` then act on all selected tiles |
| `Ctrl+A` | Select every shown tile on the board |
| Drag a column's right edge | Resize the column (double-click the edge to reset) |
| Double-click a column header | Enlarge the column to almost the full board; double-click again or `Esc` to shrink it |
| `0`–`9` | Move the hovered (or selected) tile to that column / category |
| Click a number chip in the filter bar | Move the selected tile(s) to that column / category |
| `I` | Hide / show the details panel |
| `F2` / double-click | Rename |
| `/` | Search |
| `?` | Show all shortcuts |
| `Esc` | Close the side panel, or cancel a drag |
| Drag / flick a tile | Move it / throw it into a column |
| Middle-drag | Pan |
| `Shift`+wheel | Scroll sideways |

Scrolling and panning can be tuned on the **Settings** tab.

## What's new in 2.1.0

- Multi-select
- Resizable, enlargeable columns
- New color picker with heatmap
- Hideable details panel (`I`)
- Number-key chips in the filter bar
- AI suggestions: Accept selected

## What's new in 2.0.0

- New **Categorize** tab for filing items into categories.
- New drag engine for every tile: the dragged tile leans with your movement, you can throw tiles, and number-key moves animate.
- Crafting is now drag-only: drag an item onto the crafting slot to edit its recipe, and drag or throw ingredients in.
- New **Settings** tab: smooth scrolling, wheel speed, sideways wheel, middle-click panning with momentum, tile sizes.
- Dockable, resizable Unsorted pane. Reorder columns and categories by dragging their headers.
- New shortcuts dialog (`?`).

## Tech

Plain HTML, CSS and JavaScript, with no frameworks or dependencies. The one exception is optional: the AI category suggestions load [transformers.js](https://github.com/huggingface/transformers.js) from jsDelivr and a sentence-embedding model from Hugging Face, and only after you click **Suggest categories** and agree to the download. The scripts are classic `<script>` files rather than modules, so the app also runs from `file://`. Projects and pictures are stored in IndexedDB. The linked project file uses the File System Access API.

```
index.html            page shell
css/app.css           styles (light and dark themes)
js/util.js            constants, rarity bands, helpers, icons
js/prefs.js           app preferences (Settings tab)
js/fling.js           drag / drop / throw engine for tiles (see docs/fling-drag.md)
js/model.js           data model and balance math (pure functions)
js/io.js              JSON / CSV / Markdown export, import validation, merge, diff
js/db.js              IndexedDB wrapper
js/app.js             state, undo/redo, autosave, backups, file linking, keyboard, init
js/ui-board.js        filters, tier boards, Balance tab
js/ui-panel.js        side panel and loot table editor
js/ui-crafting.js     Crafting tab
js/ui-categorize.js   Categorize tab
js/ai-suggest.js      AI category suggestions (in-browser embedding model, loaded on demand)
js/navigation.js      smooth wheel scrolling, middle-click panning with momentum
js/ui-settings.js     Settings tab
js/ui-select.js       multi-select (Ctrl / Shift+click), moving and deleting many tiles
js/ui-dock.js         Unsorted pane: docking and resizing
js/ui-coldrag.js      reordering columns by dragging their headers
js/ui-colsize.js      column widths and enlarging a column
js/ui-colorpick.js    color picker with used colors and heatmap
js/ui-binds.js        shortcuts dialog
js/ui-dialogs.js      toasts and dialogs (projects, backups, import, export…)
docs/fling-drag.md    spec of the drag / throw feel, detailed enough to rebuild it
release.bat           publish a release (asks for a comment)
```

## Support

Easy Loot Tables is free. If it saves you time, you can support its development on [Ko-fi](https://ko-fi.com/mosasomo). ☕ (I'm filthy poor)
