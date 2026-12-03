# Metalium · Nesting demo

A single-file HTML demo of the structural-steel bar nesting app specified in `_work/PLAN.md`, running on real plant data. `nesting-demo.html` is a build **artifact**: edit the source in `_work/app/`, then rebuild.

## Change loop

1. Edit `_work/app/` (`js/`, `views/`, `css/`).
2. `node _work/app/test/engine.test.cjs` when `js/50-engine.js` changed.
3. `python -I _work/app/build.py` rebuilds `nesting-demo.html`.
4. `node _work/tools/drive.mjs nesting-demo.html _work/tools/steps/z-final.mjs _work/tools/out/final` runs the end-to-end tour (import → nest → approve → release → cut → KPIs) and saves a screenshot per screen.

Done means: the engine tests report 0 failures, the tour ends with "no console errors, no page errors, no network requests", and you have opened the screenshot of every screen you touched — in both themes and both languages when the change is visual.

On a fresh clone, first run `git clone https://github.com/CaelHiebert/obsidian-css _ref/obsidian-css` (the build inlines its `obsidian-ui.css`) and `npm install` in `_work/tools` (the driver uses the installed Microsoft Edge).

## Where the rules live

- `_work/PLAN.md` is the business spec: machines, bundle rule, nesting objective, screens, open items. Read the relevant section before changing a rule, a screen or a term.
- Header comments are the **contracts**. Read the header of any file you call into: `js/50-engine.js` (engine input and result), `js/30-store.js` (state and actions), `js/35-ui.js` (UI kit), `js/40-shell.js` (view registry), `css/app.css` (class list).

## Conventions

- **Data honesty.** Every number on screen is one of three kinds and shows which:
  - *real*: from the embedded data. Show its source with `UI.real(src)`.
  - *assumed*: a placeholder for a plan open item (kerf, trim, minimum remnant, bars per bundle, cover weeks, remnant tag format). Badge it with `UI.assumed()` and keep it editable.
  - *not loaded*: `null` in the data (cut-part on-hand for every part, raw stock for 21 bar products). Show `UI.notLoaded()`; where a formula needs a number, use 0 and say so on screen.

  Any new number enters as one of these three. Sample data carries `UI.sample()`.
- Bundle overproduction is stock cut ahead. Label it that way wherever it appears, and compare against today's method with the no-bundle scenario.
- One file per screen in `views/`, registered with `App.registerView`. Files load in name order, and `86-overproduction.js` defines the `App.E` helpers that `87` and `90` use.
- The active view re-renders on every state change, so UI-only state lives in `ctx.local`.
- Strings go through `I18N.add` in English and Spanish. Plant terms (SIERRA CINTA, PENDULO, METALERA, C.D.A., part names) stay as written.
- Styling uses Obsidian's class structure and CSS variables, which keeps both themes working.

## Data pipeline

`_work/data/demo_data.json` and its `.min.json` twin (the one the build inlines) are checked in and are the source of truth for the demo: treat them as given. They were assembled from the Odoo Excel export in the repo root plus raw Odoo reads (stock, movements, BOMs, completed manufacturing orders) that stay private, along with the scripts that fetched and joined them.

Two scripts are named `build.py`:

| Script | Run from | Produces |
|---|---|---|
| `_work/app/build.py` | anywhere | `nesting-demo.html` |
| `_work/build.py "<xlsx>"` | repo root | `_work/data/batch.json` from the Excel |

`_work/tools/extract_excel.py` regenerates `_work/app/data/excel_raw.json`, the rows behind the Excel preview tab.
