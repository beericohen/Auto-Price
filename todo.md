# Auto-Price – todo / project state

## Project overview
Auto-Price estimates the market value of used cars in Israel. Python (`src/`) cleans the scraped data, trains a neural
network and exports it to `assets/data/*.json`; the static website (`index.html` + `assets/`) runs the network fully
in the browser (Hebrew, right-to-left, light + dark). Published at https://beericohen.github.io/Auto-Price/.

## Completed
- Data scraping, cleaning, training and export pipeline (`src/`), model exported for the browser.
- Static site: 3-step valuation form, result panel (range, deal score, coverage), market scatter chart, similar cars,
  "why this price" receipt, what-if simulator, dataset dashboard, model facts.
- **Website redesign using `design-template/`** (2026-12-16): see "Design system" below.

## Current progress
- Nothing in progress.

## Pending
- Commit the redesign (`design-template/`, `index.html`, `assets/css/style.css`, `assets/js/main.js`, `.claude/launch.json`) – not committed yet.
- Run the `design-template/ACCESSIBILITY_AND_RTL_CHECKLIST.md` items that are not automatic (see Next steps).

## Known issues / limitations
- `assets/js/main.js` attaches the form's submit handler only after `model.json`/`dataset.json` finish loading. Submitting
  before that triggers a native form submit (page reload). Pre-existing; a `novalidate` form with no `action`. A tiny fix
  would be `onsubmit="return false"` on the form until JS is ready.
- The redesign was checked in the built-in browser (desktop, 800px, 375px; light and dark) but not on a real phone,
  Safari, or with a screen reader. Contrast was not measured numerically (token pairs come from the template).
- `design-template/README.md` mentions `tests/test_design_template.py` and `src/reliability.py`; neither exists in this repo.

## Design system (how the site is styled now)
- `assets/css/style.css` = (1) tokens copied verbatim from `design-template/DESIGN_TOKENS.css`, (2) components copied
  verbatim from `design-template/components.css` (`ds-*`), (3) site-specific layout using only tokens (no raw colours).
  To change the look: edit `DESIGN_TOKENS.css`, then re-copy section 1 into `style.css`.
- `index.html`: `<body class="ds">`; uses `ds-nav`, `ds-container`, `ds-eyebrow`, `ds-btn(--primary|--secondary)`,
  `ds-card`, `ds-field`/`ds-input`, `ds-stat`, `ds-meter`, `ds-chip`. Fonts: system stack + Heebo (Hebrew) only.
- Theme: saved choice (`localStorage["autoprice-theme"]`), else the system theme. **Light is now the default**
  (it used to be dark). One accent blue; green = good, red = problem; scatter dots are neutral grey, "your car" is blue.
- JS changes (`assets/js/main.js`): cards get `ds-card`; the deal and coverage bars are `ds-meter`s whose
  `data-level` / `aria-valuenow` are set on each valuation; the price difference on similar cars is wrapped in `<bdi dir="ltr">`.
- Class names used by `main.js`/`chart.js` were kept (`.form-step`, `.step-dot`, `.calc-submit`, `.mode-toggle`, `.axis-toggle`, `#...` ids).

## Important decisions
- Kept the site's own class names for JS hooks and added `ds-*` classes beside them, instead of renaming everything.
- Switched the default theme to light, as in the design template (previous site default was dark).
- Dropped DM Sans / Space Grotesk (the template's type stack is system fonts + Heebo).
- Hero keeps its two-column layout; its decorative visual was restyled (soft accent glow, hairline border) rather than replaced.

## Next steps (priority order)
1. Review the redesign locally (`python -m http.server 8765`, open http://localhost:8765/) and commit.
2. Finish the manual checklist: 200% zoom, keyboard-only pass, screen-reader pass for the stepper and meters.
3. Optionally guard the form against early submit (see Known issues).
