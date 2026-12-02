# Easy Loot Tables

A tier-list style app for sorting and balancing the loot systems in your game.

**To start:** open `index.html` in Chrome or Edge. There's nothing to install and it works offline. Firefox and Safari work too, but they can't keep a linked project file updated automatically.

## How it fits together

| Thing | What it is |
|---|---|
| **Biomes** | The areas of your game. |
| **Items** | Defined once, each with a category (Food, Potion, Weapon…). |
| **Structures / Mobs** | *Loot sources.* Each one belongs to one or more biomes and owns a **loot table**. |
| **Loot entry** | One item in one loot table, with its own rarity (weight), min–max quantity, optional drop chance and optional conditions. |

Every tab is a board of columns. Drag tiles between columns, use the arrows to reorder columns, and add or rename them as you like. Drop picture files onto a column to create one tile per picture, named after the file. Drop a single picture onto a tile to change its picture.

To fill a loot table, select a structure or mob. Then use **Add items**, or switch to the Items tab and drag item tiles into the table. The table stays open in the panel while you drag.

## How probability works

On each roll a source picks **one** entry. The chance of an entry is its weight ÷ the table's total weight. Rarity is the name for a range of weights:

| Rarity | Weight |
|---|---|
| Common | 50+ |
| Uncommon | 20–49 |
| Rare | 8–19 |
| Epic | 3–7 |
| Legendary | above 0, up to 2 |

The optional **drop chance** is an extra roll after the entry is picked, so the overall chance = chance × drop chance.

The **Balance** tab and the balance box on each table warn about these problems:
- an empty table
- one entry taking more than 80% of the table
- all entries having the same rarity
- a weight of 0
- min quantity larger than max

## Saving and safety

- **Auto-save:** every change is saved in the browser (IndexedDB) less than a second after you make it. The indicator at the top shows the save state.
- **Save / Ctrl+S:** saves right away and creates a snapshot.
- **Backups:** auto-save backups are taken at most once a minute. The last 30 are kept by default, and you can change that in Project settings. Manual snapshots are kept until you delete them. A safety backup is made before every import or restore.
- **Project file:** go to *Projects → Save to file…* to get a `.loot.json` file with all pictures embedded. In Chrome or Edge the file stays linked and is updated automatically. *Open file…* reopens it on any computer.
- **Undo / Redo:** Ctrl+Z and Ctrl+Y (or Ctrl+Shift+Z) work for everything, including imports and restores. Deletes also show an Undo button in a toast message.

## Export and import (AI round trip)

- **JSON** is laid out as project → biomes → structures/mobs → loot entries. A metadata block at the top explains the schema, the probability math, the rarity levels and the categories, so an AI can understand the file with no extra context.
- **CSV** has one row per loot entry, for spreadsheets.
- **Markdown** has readable tables you can paste into an AI chat.

To use the round trip: export JSON, have an AI edit it, then **Import** it back. The file is validated first, with specific errors such as *"Biome "Desert" › Structure "Desert Temple" › entry 12 references an item "Golden Pear" that doesn't exist"*. Then you choose **Replace**, **Merge** or **New project**, and you see a preview of every change before anything is applied.

## Files

```
index.html        page shell
css/app.css       styles (light and dark themes)
js/util.js        constants, rarity bands, helpers, icons
js/model.js       data model, balance math (pure functions)
js/io.js          JSON/CSV/Markdown export, import validation, merge, diff
js/db.js          IndexedDB wrapper
js/app.js         state, undo/redo, autosave, backups, file linking, init
js/ui-board.js    filters, tier board, drag & drop, Balance tab
js/ui-panel.js    detail panel, loot table editor
js/ui-dialogs.js  toasts and dialogs (projects, backups, import, export…)
```
