# design-template

A small, reusable design system extracted from the Real-Price website: Apple-inspired, right-to-left ready,
light and dark. Plain CSS, no build step, no JavaScript framework.

| File | What it is |
|---|---|
| `DESIGN_TOKENS.css` | **Single source of truth**: colours (light + dark), spacing, type scale, radii, shadows, motion. `website/css/style.css` contains the same block; `tests/test_design_template.py` fails if they differ. |
| `components.css` | `ds-*` components built only from the tokens: layout, type, card, nav, button, field, chip, stat, meter. |
| `example.html` | A working page that uses everything above, with a theme switch. Open it through a local server (`python -m http.server` from this folder). |
| `DESIGN_PRINCIPLES.md` | The rules behind the tokens, and how to use the template in another project. |
| `ACCESSIBILITY_AND_RTL_CHECKLIST.md` | What to verify before shipping a UI change (contrast, focus, motion, Hebrew bidi, escaping). |
| `README.md` | This file. |

Changing the look: edit `DESIGN_TOKENS.css`, copy the `:root` blocks into `website/css/style.css` (section 1), run
`python -m pytest tests/test_design_template.py`.
