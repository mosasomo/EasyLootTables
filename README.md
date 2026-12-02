# Easy Loot Tables

A browser app for game designers to plan and balance the loot systems of a game, tier-list style. It covers items, mobs, structures, biomes and crafting recipes.

No install, no build step, no server: open `index.html` and start working. Everything runs locally in your browser and works offline.

![Crafting page](docs/crafting.png)

## Features

- **Tier-list boards** for Items, Mobs, Structures and Biomes. Drag tiles between columns you name yourself (Common / Rare / Boss …).
- **Loot tables.** Each structure or mob has a weighted loot table with min–max quantity, an optional drop chance and free-text conditions per entry.
- **Balance checks.** Every table shows each entry's real chance (weight ÷ total weight) and warns about problems: empty tables, one entry above 80%, identical weights, weight 0, min > max.
- **Crafting recipes.** Pick an item, then drag ingredients into its recipe and set quantities and how many one craft makes.
- **Pictures.** Drop a folder of images onto a column to create one tile per image, named after the file.
- **Export** to JSON, CSV or Markdown. The JSON explains its own schema and probability math, so you can hand it to an AI chat, have it edit the file, and **import** it back. The import validates the file and previews every change before applying it.
- **Safe by default.** Every change auto-saves in the browser, with undo/redo for everything, snapshots, automatic backups, and an optional linked project file that updates on every change in Chrome or Edge.
- Light and dark theme, keyboard shortcuts, and several projects side by side.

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

## Keyboard shortcuts

| Keys | Action |
|---|---|
| `Ctrl+Z` / `Ctrl+Y` | Undo / redo |
| `Ctrl+S` | Save now and create a snapshot |
| `Ctrl+D` | Duplicate the selected tile |
| `Del` | Delete the selected tile |
| `/` | Search |
| `Esc` | Close the side panel |

## Tech

Plain HTML, CSS and JavaScript, with no frameworks or dependencies. The scripts are classic `<script>` files rather than modules, so the app also runs from `file://`. Projects and pictures are stored in IndexedDB. The linked project file uses the File System Access API.

```
index.html          page shell
css/app.css         styles (light and dark themes)
js/util.js          constants, rarity bands, helpers, icons
js/model.js         data model and balance math (pure functions)
js/io.js            JSON / CSV / Markdown export, import validation, merge, diff
js/db.js            IndexedDB wrapper
js/app.js           state, undo/redo, autosave, backups, file linking, init
js/ui-board.js      filters, tier boards, drag & drop, Balance tab
js/ui-panel.js      side panel and loot table editor
js/ui-crafting.js   Crafting tab
js/ui-dialogs.js    toasts and dialogs (projects, backups, import, export…)
```
