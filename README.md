<p align="center"><img src="docs/icon.svg" width="96" height="96" alt="Easy Loot Tables icon"></p>

<h1 align="center">Easy Loot Tables</h1>

<p align="center">A browser app for game designers to plan and balance the loot systems of a game, tier-list style.<br>
Items, mobs, structures, biomes, categories and crafting recipes, all in one place.</p>

<p align="center"><b>Version 2.0.0</b> · no install, no build step, no server: open <code>index.html</code> and start working.</p>

![Categorize tab](docs/categorize.png)

▶ **[Watch the showcase video](docs/showcase.mp4)**

## Features

- **Tier-list boards** for Items, Mobs, Structures and Biomes. Sort tiles into columns you name yourself (Common / Rare / Boss …). Drag a column header to reorder columns.
- **Drag, drop and throw.** Tiles lift up and lean as you drag them. Flick one and it keeps flying, spinning into the column you aimed at. The number keys (`1`–`9`, `0` / `X`) send the hovered tile there with a quick hop. ([How it works](docs/fling-drag.md))
- **Categorize tab.** One column per item category. File hundreds of items quickly by dragging, throwing or pressing a number key.
- **Crafting recipes.** Drag an item onto the crafting slot, then drag (or throw) ingredients into its recipe. Set quantities and how many one craft makes.
- **Loot tables.** Each structure or mob has a weighted loot table with min–max quantity, an optional drop chance and free-text conditions per entry.
- **Balance checks.** Every table shows each entry's real chance (weight ÷ total weight) and warns about problems: empty tables, one entry above 80%, identical weights, weight 0, min > max.
- **Pictures.** Drop a folder of images onto a column to create one tile per image, named after the file.
- **Comfortable navigation.** Smooth wheel scrolling, the wheel scrolling sideways on boards, and middle-click panning with momentum. A resizable Unsorted pane that docks on the left or along the bottom, and adjustable tile sizes.
- **Export** to JSON, CSV or Markdown. The JSON explains its own schema and probability math, so you can hand it to an AI chat, have it edit the file, and **import** it back. The import validates the file and previews every change before applying it.
- **Safe by default.** Every change auto-saves in the browser, with undo/redo for everything, snapshots, automatic backups, and an optional linked project file that updates on every change in Chrome or Edge.
- Light and dark theme, a shortcuts overview (`?`), and several projects side by side.

![Crafting tab](docs/crafting.png)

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
| `Del` | Delete the selected tile |
| `1`–`9` | Move the hovered (or selected) tile to that column / category |
| `0` / `X` | Move it to Unsorted / Uncategorized |
| `F2` / double-click | Rename |
| `/` | Search |
| `?` | Show all shortcuts |
| `Esc` | Close the side panel, or cancel a drag |
| Drag / flick a tile | Move it / throw it into a column |
| Middle-drag | Pan (keeps gliding when you let go) |
| `Shift`+wheel | Scroll sideways |

Scrolling and panning can be tuned on the **Settings** tab.

## What's new in 2.0.0

- New **Categorize** tab for filing items into categories.
- New drag engine for every tile: the dragged tile leans with your movement, you can throw tiles, and number-key moves animate.
- Crafting is now drag-only: drag an item onto the crafting slot to edit its recipe, and drag or throw ingredients in.
- New **Settings** tab: smooth scrolling, wheel speed, sideways wheel, middle-click panning with momentum, tile sizes.
- Dockable, resizable Unsorted pane. Reorder columns and categories by dragging their headers.
- New shortcuts dialog (`?`).

## Tech

Plain HTML, CSS and JavaScript, with no frameworks or dependencies. The scripts are classic `<script>` files rather than modules, so the app also runs from `file://`. Projects and pictures are stored in IndexedDB. The linked project file uses the File System Access API.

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
js/navigation.js      smooth wheel scrolling, middle-click panning with momentum
js/ui-settings.js     Settings tab
js/ui-dock.js         Unsorted pane: docking and resizing
js/ui-coldrag.js      reordering columns by dragging their headers
js/ui-binds.js        shortcuts dialog
js/ui-dialogs.js      toasts and dialogs (projects, backups, import, export…)
docs/fling-drag.md    spec of the drag / throw feel, detailed enough to rebuild it
```
