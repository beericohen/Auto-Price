# Accessibility and right-to-left checklist

Run through this before merging any UI change. Items marked ✔ are already enforced by the template or by tests.

## Accessibility
- [ ] ✔ Text contrast ≥ 4.5:1 (3:1 for text ≥ 24px) in **both** themes. The token pairs `--text/--bg`, `--muted/--bg`,
      `--btn-text/--accent` were chosen for this; re-check when a colour changes.
- [ ] ✔ Keyboard: every control reachable with Tab, visible `:focus-visible` ring (3px accent), no keyboard traps.
- [ ] ✔ Touch targets ≥ 44 × 44 px (`.ds-btn`, `.ds-input`).
- [ ] ✔ `prefers-reduced-motion` honoured (animations and smooth scrolling off).
- [ ] Meters and charts have a text alternative: `role="meter"` with `aria-valuenow`, or the number printed next to the bar.
- [ ] Never rely on colour alone: the level of a meter is also written in words ("גבוהה / בינונית / נמוכה").
- [ ] Form fields have a visible `<label for>`; errors set `aria-invalid="true"` and say what to fix.
- [ ] Dynamic results update an element with `aria-live="polite"` (the form status line does).
- [ ] The page works at 200% zoom and at 320px width with no horizontal scrolling.

## Right-to-left (Hebrew)
- [ ] `<html lang="he" dir="rtl">`.
- [ ] ✔ Logical CSS properties in the template (`margin-inline-*`, `padding-inline`, `border-block-end` …).
- [ ] Numbers, currency and percentages inside Hebrew text are isolated so they do not flip: wrap in
      `<bdi dir="ltr">…</bdi>` in HTML, or in `⁦ … ⁩` (LRI … PDI) when writing with `textContent`.
      Example of the bug this prevents: "43%" shown as "%43".
- [ ] Arrows and chevrons that mean "next/back" are mirrored.
- [ ] Charts that have a numeric x axis keep `direction: ltr` (small → large, left to right).
- [ ] Mixed-language strings (a street name in English inside Hebrew) look right; test with a real address.
- [ ] Hebrew letters come from Heebo (or the system Hebrew font); do not force a Latin-only font on Hebrew text.

## Security
- [ ] ✔ Every third-party string (geocoder label, place names) is written with `textContent` or `RP.escapeHtml` before it
      reaches `innerHTML` or a Leaflet popup (`tests/js/run_all.js`).
