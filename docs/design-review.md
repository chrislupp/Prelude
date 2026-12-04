# Design review — December 2026

A whole-app design critique run on 2026-12-03 with the
[impeccable](https://github.com/pbakaus/impeccable) skill's `critique`
command, at `develop` 1792cc1. This file is the working record: each finding
keeps its ID, and its **Status** column is updated as fixes land, so the review
can be picked up again later.

Work order agreed: **(a) color system → (b) diagram canvas & controls → (c)
rest of the app.**

Progress: **(a), (b), and (c) landed** on `feature/design-review` — see the Status column. Every finding is now done, deferred with a reason, or decided.

Decisions (2026-12-03):
- Dark mode keeps the paper's hierarchy (quiet bands, strong process lines).
- The UI accent is Ocean's blue on Prelude's graphite chrome; teal is reserved
  for the partition color in diagrams.
- All six themes stay.
- One commit per finished group.

## How it was run

- **Assessment A (design review)** and **Assessment B (detector)** ran as two
  isolated sub-agents. Mode: *Operate* (a professional tool — precision and
  restraint).
- The built Electron app was driven with Playwright at 1440×900 in both themes
  with a realistic aerostructural-wing fixture (Optimizer, Geometry, a *Coupled
  MDA* group holding a Newton solver, Aerodynamics, Load Transfer, Structures and
  Displacement Transfer, then Performance and an Atmosphere datablock, plus a
  process loop). Each run used a throwaway `HOME` and `--user-data-dir`, so the
  real `~/.prelude` is never touched.
- Detector: `impeccable detect` regex scan over `src/components`, `src/pages`,
  `src/App.tsx`, `index.html` (75 files, no findings — it cannot judge rendered
  contrast), plus a live CDP scan of Home, editor and Settings in both themes.
- Contrast ratios below were computed from the actual token values.

## Score

| # | Heuristic | Score | Findings that earn the next point |
|---|---|---|---|
| 1 | Visibility of system status | 3 | F27, F24, F18, F20 |
| 2 | Match system / real world | 3 | F23, F25, F38, F46 |
| 3 | User control and freedom | 3 | F34, F13 |
| 4 | Consistency and standards | 2 | F21, F29, F36, F37, F14 → 3; F16, F30, F35, F31 → 4 |
| 5 | Error prevention | 3 | F5, F1 |
| 6 | Recognition rather than recall | 3 | F2, F34, F17 |
| 7 | Flexibility and efficiency | 3 | F15, F1 |
| 8 | Aesthetic and minimalist design | 3 | F22, F3, F39, F19 |
| 9 | Error recovery | 4 | — |
| 10 | Help and documentation | 2 | F15, F47 |
| | **Total** | **29/40 (Good)** | |

## Verdict

The diagram is unmistakably this product: the augmented-N2 marks, the
empty-matrix illustration on Home, and the Problems panel's MDO wording. The
chrome around it is competent but generic — a graphite shell, one teal accent,
tracked micro-caps used as decoration, and a theme gallery still carrying
another product's names.

The control hierarchy (left rail → bottom-left view pill → hover-revealed
on-canvas controls → popovers) is sound and is kept. What it lacks is
precision: controls sized in diagram units, a delete control outside the color
system, one teal meaning five things, and a dark theme that is the light theme
recolored after the fact rather than designed.

**Biggest opportunity:** design the dark diagram as *the paper's hierarchy in
the dark* — in light mode the process lines lead and the data bands recede; in
dark mode it is reversed.

### What's working

1. **Problems panel** — names the problem, the elements and the fix in MDO
   terms.
2. **On-canvas control model** — one snapping "+", grow-in corner controls,
   one `revealNear` for hover and tap; disciplined shortcut formatting.
3. **Token engine** — OKLCH-derived palettes with a guaranteed contrast floor
   for muted text (4.54:1 measured); fixed severity colors per appearance.

## Findings

P0 blocking · P1 major · P2 minor · P3 polish. "mdo-n2" marks a fix that
belongs in the library rather than the app.

### (a) Color system, both themes

| ID | P | Where | What is wrong | Fix | Status |
|---|---|---|---|---|---|
| F21 | P1 | 25 sites of `bg-accent-500` + `text-chrome-950`/`text-white`; `palette.ts` `accentForeground` | Light: `text-chrome-950` flips to #eef1f5 → 2.33:1 on teal (detector: Sign In 2.3:1). `text-white` is 2.64:1 in both themes. Two text colors on the same teal. White glyphs on #00b2a9 fail 3:1 for graphics. `accentForeground` never reaches CSS. | `--color-accent-solid` / `--color-accent-on-solid` tokens. Dark #00b2a9 with #0b0e14 text (7.3:1); light #007a74 with #fff (5.2:1). Use for every solid accent button and on-canvas disc. | done |
| F48 | P2 | `Home.tsx:85`, selected Settings tile | `text-chrome-400` hint on teal-tinted selected cards is 4.0:1 in dark (detector). | One step brighter (chrome-300) on tinted surfaces. | done |
| F22 | P1 | `diagramStyle.ts:76-77`; mdo-n2 coupling-point default | Dark inverts the paper's hierarchy. Light: process lines 12.2:1 on bands, bands 1.33:1 on canvas. Dark: bands #7c828b are 4.99:1 on canvas, process lines only 3.42:1 on bands, white dots 19.3:1 outrank everything. | Dark band #353c47 (process lines ≈9.8:1 on it). Dark coupling dots fill #c2cad4, 1.5px #0b0e14 stroke, set in `recolorForDarkCanvas`. | done |
| F23 | P1 | `diagramStyle.ts:55, 67-68` | Dark explicit tint #a9c7e8 and implicit #8fb8e6 are 1.18:1 apart, ~5° hue apart — Geometry and Aerodynamics read as one type. Group stroke is also #a9c7e8. | Explicit #c5cfdc, implicit #6fa8f0, group stroke #8a9bb0. | done |
| F24 | P1 | `diagramStyle.ts:55`, `appendGroupTab` | Light group label (#a9c7e8, italic 12px) is 1.54:1 on canvas, 1.75:1 on export white — illegible in paper figures. | Separate `container.labelColor` #3b679f (5.8:1 on white); dashed stroke unchanged. | done |
| F25 | P2 | `diagramStyle.ts:74, 170-180` | Light labels are type-colored; dark sets every label to #e8ecf0, so type survives only in a 2px border. | Dark labels take their type tint (all pass AA on #2d3748). | done |
| F26 | P2 | `N2Diagram.tsx:813, 1044, 2674`; `index.css:25` | Light canvas #eef1f5 is not the export paper #fff, pushing bands to 1.33:1; CSS comment still says "white canvas". | Light canvas = chrome-900 (#fff); shell stays chrome-950. | done |
| F27 | P1 | `N2Diagram.tsx:2383-2412` | Dark export preview draws dark plates on a white page; group label vanishes. The rgba(0,0,0,.12) mask is under the diagram, so out-of-frame content stays lit. | In export mode draw export colors whatever the theme (skip `recolorForDarkCanvas`). Mask above the diagram, chrome-950 @ 0.65, with a cut-out for the frame. | done |
| F28 | P2 | `index.css:36-38`; `N2Diagram.tsx:2228` | Partition stroke = UI accent-500; on-canvas "note" problems are accent too. Selection, insertion target, primary buttons, notes and partitions share one teal. | Separate by form: partitions dashed, UI state always solid (see F7, F9). Notes chrome-300. | done — UI accent is now ocean blue; teal is a diagram color only; notes chrome-300 |
| F29 | P2 | ~25 files (`SelectionBar.tsx:43`, `ProcessDraftBar.tsx:40`, `ViewControls.tsx:185` …) | Raw `hover:text-red-300`, `bg-red-500/15` skip the severity tokens; #fca5a5 is 1.9:1 on white. | `text-error-400`, `bg-error-500/15`. | done |
| F30 | P2 | `border-chrome-700` on inputs | Control borders 1.32:1 dark / 1.42:1 light; WCAG 1.4.11 wants 3:1. | A chrome-500 step for control borders: dark #606b7b, light #8a96a6. | done |
| F31 | P2 | `palette.ts:282-343` | Palettes named "T3 Chat", descriptions "…from T3 Code". Pink accent ~25° from error red. | Rename (e.g. Mauve, Forest, Marine, Rust, Iris), drop "from T3 Code"; move pink ≥60° from error. **Decision pending:** keep six themes or cut to one tuned light + dark. | done — renamed; all six themes kept (user, 2026-12-03); Mauve hue left as is |
| F32 | P3 | mdo-n2 `fill.darkMode` #2d3748 | Element plates are Tailwind gray-700, off the chrome ramp; blue-gray plates on green/brown shells under other palettes. | `style.fill.darkMode` = palette chrome-700. | done — dark plates, bands, coupling points, and process lines follow the theme's ramp (`setDarkCanvasChrome`) |
| F33 | P3 | mdo-n2 coupling-point stroke #655A52 | Warm brown stroke on cool palettes. | Light #46535f; dark per F22. | not changed — #655A52 is part of the same palette as the element colors (navy #00274C, purple #702082, rust #9A3324, teal #00B2A9); changing one library default would retone every figure |

### (b) Diagram canvas and its controls (visual fine-tuning)

| ID | P | Where | What is wrong | Fix | Status |
|---|---|---|---|---|---|
| F1 | P1 | `N2Diagram.tsx:1070, 1281, 1804` | Controls sized in diagram units inside the zoom group (+ 18, corner 14). At 48% zoom: ~9px and ~7px. | Counter-scale by 1/k: constant + 20px, corner 18px, 14px hit radius; keep 140ms grow-in from 0.3. | done |
| F2 | P1 | `Toolbar.tsx:64-109` | Pan and Edit share one arrow (filled vs outline); Connections and Processes share one L. aria-label "Select" vs title "Edit Mode (A)". | Pan → hand. Edit → outline pointer. Connections → L ending in a hollow r=3 coupling dot. Processes → two-bend stepped arrow. aria-label "Edit". Stroke 1.75 at 20px. | done, partly declined — Connections and Processes redrawn, aria-label "Edit"; Pan keeps the filled arrow beside Edit's outline on purpose, as Adobe pairs its selection tools (user, 2026-12-03) |
| F3 | P1 | `SelectionBar.tsx:30-34`; `ProcessDraftBar.tsx:26-30`; `N2Diagram.tsx:2811, 2938`; `ConnectionPopover.tsx:369-377`; `ViewControls.tsx:113` | Idle instruction text breaks the no-hints rule ("⌘-click elements to select them…", "Click elements in order…", "Click a cell to connect row → column", "Click to pin", "press + to capture"); says "click" on iPad. | SelectionBar only with a selection; ProcessDraftBar only once a step exists; drop the connections pill and popover footer; mode shown by the active rail button + cursor. | done |
| F4 | P2 | `N2Diagram.tsx:1366-1401` | Delete disc uses fixed #fecaca/#f87171/#dc2626: 1.28:1 on light canvas, loud pink on dark; built unlike the teal controls. | Rest: chrome-800 disc, chrome-300 ×, 1.5px chrome-950 ring. Hover: error-500 fill, white ×. Reds from `SEVERITY_COLORS`. | done |
| F5 | P2 | `N2Diagram.tsx:1407` | Save-group and delete are 14px discs 18px apart (4px gap). | Centers 24px apart at 18px, or Save at the boundary's top-left after the name tab. | done — 26px apart |
| F6 | P3 | `N2Diagram.tsx:1430-1438` | Bookmark glyph 5.2×7px in a 14px disc. | 8×10px, 1.5 stroke, in an 18px disc. | done |
| F7 | P2 | `N2Diagram.tsx:1173-1182` | "+" sits on the group corner over "Coupled MDA"; insertion outline is teal dashed — identical to a partition. | Solid 1.5px accent @ 60%, 6% fill, outset 4px. Name-tab inset 12 → 24 when the + takes the top-left. | done — solid outline; label inset 24 |
| F8 | P2 | mdo-n2 layout | Group rectangle lies on its edge children; dashes print over Newton Solver and Displacement Transfer. | Outset container 6px, or `containerPadding` in `N2DimensionStyles`. | done — mdo-n2 0.2.0 (`dimensions.containerPadding`, 6 by default), adopted by Prelude |
| F9 | P2 | `N2Diagram.tsx ~1131-1143` | Selection stroke paints over the 2px type border; 8% fill invisible on #2d3748. | Outset ring: x−3, y−3, w+6, h+6, radius +3, 2px accent, no fill. | done |
| F10 | P2 | `N2Diagram.tsx:2076-2099` | Step badges at (x+11, y+11) cover each label's first letter. | Corner badge: cx = x + k·20, cy = y, r = 8, 10px/600. | done |
| F11 | P3 | `N2Diagram.tsx:2064-2071` | Draft path (1.5px, 5/4 dash, 0.7) lost in 10px bands. | 2.5px, 6/4 dash, opacity 1, above the bands. | done — also drawn beneath elements |
| F12 | P2 | `ProcessDraftBar.tsx:33` | Step chips clip mid-word ("3 Structu"). | Fold middle steps into "+n" or fade the right 24px. | done — scrolls to newest, fades the clipped edge |
| F13 | P2 | `ConnectionPopover` | Popover covers the elements it edits. | Place in the empty lower triangle, clear of source row and target column, 12px offset, opaque. | done — opens away from the pair |
| F14 | P2 | `ViewControls.tsx:256-267`; `Toolbar.tsx:39-49` | Two house icons: rail = Home screen, pill = reset camera. aria-label "Reset zoom" vs title "Home view". | Pill button → "1:1" text, `Actual size (⌘0)` via the formatter. | done — "1:1", ⇧0 |
| F15 | P2 | `ViewControls.tsx:219, 247`; `ProcessDraftBar.tsx:29`; `N2Diagram.tsx:741-755` | Hard-coded "Shift+Minus"/"Shift+Plus"/"Esc to leave" bypass the formatter; ⌘+/⌘−/⌘0 unshown; Fit and Views have no key. | `formatActionShortcut`/`formatKey`; add a Fit chord after checking `electron/menu.ts` and macOS shortcuts. | done — ⌘± stay with the View menu, which zooms the window; canvas uses ⇧−/⇧+, ⇧0, ⇧1 |
| F16 | P3 | `Toolbar.tsx:30, 38`; `ViewControls.tsx:32-33, 216` | Rail rounded-2xl vs pill rounded-xl; icons 20 vs 16; buttons 36 vs 28; shadow-2xl vs shadow-lg; stroke 2 everywhere. | Surfaces 12px radius, buttons 8px. Pill buttons 32px / 18px icons. Stroke 1.75 @20, 1.5 @16-18. One elevation token `0 8px 24px rgb(0 0 0/.35)`. | done |
| F17 | P3 | `Toolbar.tsx:51-63` | Types (navigation) sits in the mode group. | Group Home \| Types; modes become a clean four. | done |
| F18 | P2 | `Toolbar.tsx:178` | Problems badge 9px mono, white on #ef4444 = 3.76:1 dark (detector 3.8:1). | 10px sans 600 on #dc2626 both themes (4.83:1), 2px chrome-900 ring. | done |
| F19 | P3 | rail, pill, popovers, hover card (`bg-chrome-900/95 backdrop-blur`) | Diagram lines show through text surfaces. | Opaque chrome-900; drop the blur. | done |
| F20 | P2 | `ProblemsPanel.tsx:433` | Panel (320px, 80px from left) covers Optimizer and Geometry; camera doesn't react. | On open, pan right by the overlap + 24px (700ms `appleEase`); pan back on close. | done |

### (c) Rest of the app

| ID | P | Where | What is wrong | Fix | Status |
|---|---|---|---|---|---|
| F34 | P1 | `ViewControls.tsx:147-191` | View actions are `<span role="button">` nested in a `<button>`, unfocusable, hover-only; rename is double-click only. | Row as a div with real sibling buttons; 60% opacity on coarse pointers; long-press menu. | done — real sibling buttons; shown on hover, focus, and coarse pointers |
| F35 | P2 | only `ProblemsPanel.tsx:37`, RecentFiles define `focus-visible` | Rail, pill, bars and popovers fall back to Chromium's ring. | Global `:focus-visible { outline: 2px solid var(--color-accent-500); outline-offset: 2px }`. | done — base-layer :focus-visible ring |
| F36 | P2 | `Home.tsx:414`, `Settings.tsx:130`, `AppearancePanel.tsx:69`, `CloudPanel.tsx:104`, `ProblemsPanel.tsx:147`, `ConnectionPopover.tsx:293`, `TypeFilterHeader.tsx:38`, `RecentFiles.tsx:176`, `ColorPickerModal.tsx:70` | Six section-label styles (9-11px), mono as decoration; Settings `<h1>` is a 10px label (detector flagged 5 sites <11px). | One `.label-section`: 11px Plex Sans 600 uppercase 0.06em chrome-400. Mono for variables/IDs/paths only. Settings title 20px/600. | done — label-section / label-badge utilities; Settings has a 20px title |
| F37 | P2 | `TypeEditor.tsx` vs `LibraryEditor.tsx` | Two type managers: "Add Type" vs "New Type", "Back to Diagram" vs "Back to Home". | One Library with a "This diagram \| Library" scope toggle; one label "New Type". **Decision pending** (product change). | done — Types is the Library's "This Diagram" tab, opened from the toolbar (T) with Back to Diagram; /types redirects there |
| F38 | P2 | Types page | "IN THIS DIAGRAM 0 · No element types defined yet" beside 9 typed elements. | List kinds in use, or "No custom types — elements use the built-in kinds." | done |
| F39 | P2 | Library | 104px cards with empty "IN — / OUT —"; READ-ONLY badge ×7. | 44px rows, name + kind badge, hide empty I/O, one "Built-in · read-only" header. | done — port-less cards drop to 56px; lock icon replaces the pill; input chips neutral, off-token hues removed app-wide |
| F40 | P2 | Element editor modal | Centered modal blurs the canvas, hiding the element being edited; I/O chip hues off-token. | No blur, 40% dim, keep the element highlighted — or a docked 320px inspector. | done — element inspector docked on the right; canvas stays live, the camera slides the edited element clear, and switching elements asks before dropping unsaved edits |
| F41 | P2 | Settings › Diagram Style | Preview card at ~312px vs STYLE/COLORS at ~376px; "Save as template..." with three dots and a one-off button. | Same padding; "Save as Template…" with the standard secondary button. | done |
| F42 | P3 | `Settings.tsx:93` | Sidebar and main both chrome-900 (white on white in light), unlike Home. | Main area chrome-950. | done |
| F43 | P2 | Export panel | Opens bottom-right far from its rail button, covers Atmosphere; Align uses unlabeled glyphs. | Flyout beside the rail like Problems/Views; labeled segmented "Left \| Center". | partly — centering labeled in words; panel kept bottom-right, clear of the centered page and the Problems/Views strip |
| F44 | P3 | `Home.tsx:67-68`; `RecentFiles.tsx:130-131` | 550ms staggered rise-in on every return to Home. | 150ms fade, no stagger. | done — 150ms fade, no stagger |
| F45 | P3 | Recent card | Thumbnail top-left with ~40% dead space; path shows a hash-named folder. | Center/fit with 16px padding; last two path segments. | no change — path already shows two segments (the hash folder was the test fixture); thumbnail is centered |
| F46 | P3 | `N2Diagram.tsx:216` | Diagrams open in Pan; the first click on an element does nothing. | Open in Edit or remember the last mode. **Check first:** Pan-as-default may be deliberate (view-state controls live in Pan mode). | kept — Pan as the opening mode is deliberate (user, 2026-12-03) |
| F47 | P3 | — | No in-app shortcut reference. | ⌘/ sheet generated from `shortcuts.ts`; docs link in Settings. | done — Help › Keyboard Shortcuts on the desktop, docs list ⇧0/⇧1 |

## Persona red flags

- **Power user:** tooltips teach Shift+Minus while ⌘−/⌘0 go unmentioned; no
  Fit key; Pan and Edit icons indistinguishable; 7px controls when zoomed out.
- **Accessibility-dependent user:** view actions unreachable by keyboard
  (F34); default focus rings (F35); accent buttons 2.3-2.6:1 (F21); group
  labels 1.54:1 (F24); input borders 1.3-1.4:1 (F30); dark element type
  carried only by a border hue (F23, F25).
- **Stress tester:** process chips clip (F12); controls vanish at 30% zoom
  (F1); Types page contradicts the canvas (F38); dark export preview lies
  (F27); Problems panel hides what it names (F20).
- **MDO researcher exporting a journal figure:** dark bands drown the
  process lines (F22); explicit vs implicit identical (F23); export is blind
  (F27); printed group label 1.75:1 (F24); partition teal also means
  "selected" and "insert here" (F28); a pink "T3 Chat" theme undercuts
  credibility (F31).

## Open questions

None — F37 (merge) and F46 (keep Pan) were decided on 2026-12-03.
