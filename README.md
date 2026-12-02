<p align="center"><img src="docs/icon.svg" width="96" height="96" alt="Easy Loot Tables icon"></p>

<h1 align="center">Easy Loot Tables</h1>

<p align="center">A browser app for game designers to plan and balance the loot systems of a game, tier-list style.<br>
Items, mobs, structures, biomes, categories and crafting recipes, all in one place.</p>

<p align="center"><b>Version 2.0.0</b> · no install, no build step, no server: open <code>index.html</code> and start working.</p>

<p align="center"><a href="https://ko-fi.com/Dozy"><img src="https://img.shields.io/badge/Support%20me%20on-Ko--fi-FF5E5B?logo=ko-fi&logoColor=white" alt="Support me on Ko-fi"></a></p>

![Categorize tab](docs/categorize.png)

## Features

- **Tier-list boards** for Items, Mobs, Structures and Biomes. Sort tiles into columns you name yourself (Common / Rare / Boss …). Drag a column header to reorder columns, drag its right edge to resize it, or double-click the header to enlarge it to almost the full board.
- **Multi-select.** `Ctrl`+click tiles to pick several, `Shift`+click to take every tile in between, or `Ctrl+A` for all shown tiles. Drag, throw, number keys and `Del` then act on the whole selection in one undo step.
- **Drag, drop and throw.** Tiles lift up and lean as you drag them. Flick one and it keeps flying, spinning into the column you aimed at. The number keys (`1`–`9`, `0` / `X`) send the hovered tile there with a quick hop; the filter bar shows which key goes where, and clicking one of those chips moves the selected tiles. ([How it works](docs/fling-drag.md))
- **AI category suggestions.** On the Categorize tab, **Suggest categories** guesses a category for each uncategorized item, using its name, notes and recipe, your category names and descriptions, and the items you have already filed. Accept a guess by clicking it, **Accept all** in one undo step, or select some items and **Accept selected**. Sort the uncategorized items by how sure the AI is or by suggested category, or show only one suggested category or only the surest guesses, then accept just those. The AI model runs in your browser: it is downloaded once (22 MB, or 105 MB for the more accurate one) after you agree, and your items never leave your computer. The guesses are approximate, so it only shows the ones it is fairly sure about (adjustable in Settings).
- **Color picker that knows your palette.** Picking a column or category color shows every color already in use (click one to reuse it), warns when the new color is close to an existing one, and has a toggleable heatmap that shows where the used colors sit on the color square and the hue bar, so you can find one that stands out.
- **Details panel** for the selected tile: name, picture, category, column, notes (collapsible), loot table and recipe. Hide it with `I` to give the board the full width; a tab on the right edge brings it back.
- **Crafting recipes.** Drag an item onto the crafting slot, then choose the ingredients for its recipe.
- **Loot tables.** Each structure or mob has a weighted loot table with min–max quantity, an optional drop chance and free-text conditions per entry.
- **Balance checks.** Every table shows each entry's real chance (weight ÷ total weight) and warns about problems: empty tables, one entry above 80%, identical weights, weight 0, min > max.
- **Pictures.** Drop a folder of images onto a column to create one tile per image, named after the file.
- **Export** to JSON, CSV or Markdown. The JSON explains its own schema and probability math, so you can hand it to an AI chat, have it edit the file, and **import** it back. The import validates the file and previews every change before applying it.
- **Safe by default.** Every change auto-saves in the browser, with undo/redo for everything, snapshots, automatic backups, and an optional linked project file that updates on every change in Chrome or Edge.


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

## What's new since 2.0.0

- **Multi-select** with `Ctrl`+click, `Shift`+click and `Ctrl+A`; move, throw, file and delete many tiles at once.
- **Resizable columns** (drag the right edge, saved per column) and **double-click a header** to enlarge a column.
- **New color picker** with the colors already used on the current tab, a "close to" warning and a toggleable heatmap.
- **Hideable details panel** (`I`) and a collapsible notes field.
- **Number-key chips** in the filter bar that show each column's or category's key.
- **AI category suggestions** with **Accept selected**.
- App manifest and icons.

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
```

## Support

Easy Loot Tables is free. If it saves you time, you can support its development on [Ko-fi](https://ko-fi.com/Dozy). ☕ (I'm filthy poor)
