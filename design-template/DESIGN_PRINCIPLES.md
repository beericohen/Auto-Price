# Design principles

The look of Real-Price (and anything built from this folder) follows a few rules. They are the reasons behind the
tokens, so a new component can be judged against them without a designer in the room.

1. **Content first.** Neutral greys carry the page; colour is reserved for meaning. There is **one accent**
   (`--accent`, blue). Green (`--teal`) means good/positive, red (`--danger`) means a problem. Nothing else is coloured.
2. **Quiet depth.** Surfaces are separated by a hairline border (`0.5px`, `--line`) and a very soft layered shadow
   (`--shadow-1/2/3`), never by heavy outlines or glows. Large radii (`--radius` 22px, buttons are pills).
3. **Generous space.** Spacing comes from the 4/8-pt scale (`--space-1` … `--space-8`). If a layout feels cramped,
   use the next step up; do not invent a value.
4. **Type does the hierarchy.** System fonts first (SF Pro on Apple devices, Segoe UI on Windows) with **Heebo** for
   Hebrew letters. Five sizes only (`--fs-*`). Tight tracking on large text, never ALL-CAPS paragraphs.
5. **Calm motion.** One ease-out curve (`--ease`), three durations. Motion explains a change (a bar growing, a card
   appearing); it never decorates. `prefers-reduced-motion` turns it off.
6. **Honest numbers.** An estimate shows its range and how often the model was right for similar cases. A score
   that looks calibrated must *be* calibrated (see `src/reliability.py`); otherwise say it is a rule of thumb.
7. **Both themes, always.** Every colour is a variable with a light and a dark value. A component that hard-codes a
   colour is a bug (a test scans `style.css` for raw colours outside the token block).
8. **Right-to-left is the default, not an afterthought.** Use logical properties (`margin-inline-start`,
   `padding-inline`, `inset-inline-end`), isolate numbers and percentages inside Hebrew text, and mirror arrows.
9. **Touch first.** Every interactive element is at least 44 × 44 px and has a visible keyboard focus ring.

## Using the template in another project

1. Copy `DESIGN_TOKENS.css` and `components.css` next to your pages.
2. Link them in that order and put `class="ds"` on `<body>`.
3. Set `data-theme="light|dark"` on `<html>` (see `example.html` for the three-line script).
4. Build with `ds-*` classes; add your own classes only for layout that is specific to the page.

To change the brand, change the tokens in **one** place: `--accent`, `--accent-rgb` and (for dark) their dark values.
