---
name: Prelude
description: The editor for augmented N2 diagrams, wearing the notation's own ink.
colors:
  # Ink ramp: the dark appearance, and the navigation columns in both appearances.
  # Step names are roles, not lightness: 950 is the page, 100 is the text.
  chrome-950: "#09111c"
  chrome-900: "#0e1826"
  chrome-800: "#152234"
  chrome-700: "#1e2e45"
  chrome-600: "#2b3e59"
  chrome-500: "#5d7090"
  chrome-400: "#7c8da6"
  chrome-300: "#96a5ba"
  chrome-200: "#c5cfdc"
  chrome-100: "#e9eef5"
  # Paper ramp: the same roles under the light appearance.
  light-chrome-950: "#f2f4f8"
  light-chrome-900: "#ffffff"
  light-chrome-800: "#e8ecf2"
  light-chrome-700: "#d5dbe5"
  light-chrome-600: "#b4bfce"
  light-chrome-500: "#74839a"
  light-chrome-400: "#586780"
  light-chrome-300: "#42506a"
  light-chrome-200: "#253349"
  light-chrome-100: "#0b1626"
  # Ocean blue: selection, focus, primary actions.
  accent-600: "#5d99c4"
  accent-500: "#70b9ee"
  accent-400: "#81c9fd"
  accent-300: "#a5dbff"
  accent-solid: "#70b9ee"
  accent-solid-hover: "#83ccff"
  accent-ink: "#09111c"
  light-accent-600: "#155586"
  light-accent-500: "#2672af"
  light-accent-400: "#17649f"
  light-accent-300: "#1e537f"
  light-accent-solid: "#2672af"
  light-accent-solid-hover: "#0c609c"
  light-accent-ink: "#ffffff"
  # Severity: fixed per appearance, never per palette.
  error-500: "#ef4444"
  error-400: "#f87171"
  error-300: "#fca5a5"
  warning-500: "#f59e0b"
  warning-400: "#fbbf24"
  warning-300: "#fcd34d"
  light-error-500: "#dc2626"
  light-error-400: "#dc2626"
  light-error-300: "#b91c1c"
  light-warning-500: "#d97706"
  light-warning-400: "#b45309"
  light-warning-300: "#92400e"
  error-solid: "#dc2626"
  error-solid-hover: "#b91c1c"
  # The notation's own colors, as the paper draws them on a white sheet.
  # Recorded so the chrome never borrows them; they are not the chrome's to change.
  notation-explicit: "#00274c"
  notation-implicit: "#2f65a7"
  notation-driver: "#702082"
  notation-solver: "#575294"
  notation-datablock: "#9a3324"
  notation-partition: "#00b2a9"
  notation-group-boundary: "#a9c7e8"
  notation-data-band: "#d1d3d4"
  notation-process-line: "#131516"
  notation-coupling-ring: "#655a52"
typography:
  title:
    fontFamily: "Mona Sans Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 650
    lineHeight: "1.75rem"
    letterSpacing: "-0.015em"
    fontVariation: "'wdth' 112"
  title-panel:
    fontFamily: "Mona Sans Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 650
    lineHeight: "1.75rem"
    letterSpacing: "-0.015em"
    fontVariation: "'wdth' 112"
  body:
    fontFamily: "Mona Sans Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: "1.25rem"
  name:
    fontFamily: "Mona Sans Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 600
    lineHeight: "1.25rem"
  button:
    fontFamily: "Mona Sans Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: "1.25rem"
  caption:
    fontFamily: "Mona Sans Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: "1rem"
  label-section:
    fontFamily: "Mona Sans Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "11px"
    fontWeight: 650
    lineHeight: "1rem"
    letterSpacing: "0.09em"
    fontVariation: "'wdth' 88"
  label-badge:
    fontFamily: "Mona Sans Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "10px"
    fontWeight: 650
    letterSpacing: "0.07em"
    fontVariation: "'wdth' 88"
  mono:
    fontFamily: "Geist Mono Variable, ui-monospace, monospace"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: "1rem"
    fontFeature: "'tnum'"
  mono-meta:
    fontFamily: "Geist Mono Variable, ui-monospace, monospace"
    fontSize: "11px"
    fontWeight: 400
    fontFeature: "'tnum'"
rounded:
  sm: "4px"
  md: "6px"
  lg: "8px"
  xl: "10px"
  full: "9999px"
spacing:
  "0.5": "2px"
  "1": "4px"
  "2": "8px"
  "3": "12px"
  "4": "16px"
  "5": "20px"
  "6": "24px"
  "8": "32px"
  "10": "40px"
components:
  plate:
    backgroundColor: "{colors.chrome-900}"
    textColor: "{colors.chrome-100}"
    rounded: "{rounded.xl}"
    padding: "4px"
  tool-button:
    textColor: "{colors.chrome-300}"
    rounded: "{rounded.md}"
    padding: "8px"
    size: "36px"
  tool-button-hover:
    backgroundColor: "{colors.chrome-800}"
    textColor: "{colors.chrome-100}"
  tool-button-pressed:
    backgroundColor: "{colors.chrome-700}"
  tool-button-current:
    backgroundColor: "{colors.accent-solid}"
    textColor: "{colors.accent-ink}"
    rounded: "{rounded.md}"
    padding: "8px"
  tool-button-open:
    textColor: "{colors.accent-400}"
    rounded: "{rounded.md}"
    padding: "8px"
  button-primary:
    backgroundColor: "{colors.accent-solid}"
    textColor: "{colors.accent-ink}"
    typography: "{typography.button}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
  button-primary-hover:
    backgroundColor: "{colors.accent-solid-hover}"
  button-ghost:
    textColor: "{colors.chrome-300}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
  button-ghost-hover:
    backgroundColor: "{colors.chrome-800}"
    textColor: "{colors.chrome-100}"
  button-destructive:
    backgroundColor: "{colors.error-solid}"
    textColor: "#ffffff"
    typography: "{typography.button}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
  button-destructive-hover:
    backgroundColor: "{colors.error-solid-hover}"
  input-field:
    backgroundColor: "{colors.chrome-950}"
    textColor: "{colors.chrome-100}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
  chip-variable:
    backgroundColor: "{colors.chrome-800}"
    textColor: "{colors.chrome-200}"
    typography: "{typography.mono}"
    rounded: "{rounded.full}"
    padding: "2px 8px"
  chip-variable-output:
    textColor: "{colors.accent-300}"
    typography: "{typography.mono}"
    rounded: "{rounded.full}"
    padding: "2px 8px"
  badge:
    backgroundColor: "{colors.chrome-800}"
    textColor: "{colors.chrome-300}"
    typography: "{typography.label-badge}"
    rounded: "{rounded.sm}"
    padding: "2px 6px"
  nav-row:
    textColor: "{colors.chrome-300}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "10px 12px"
  nav-row-hover:
    backgroundColor: "{colors.chrome-800}"
    textColor: "{colors.chrome-100}"
  nav-row-selected:
    textColor: "{colors.accent-300}"
    typography: "{typography.button}"
  tile:
    backgroundColor: "{colors.chrome-900}"
    textColor: "{colors.chrome-100}"
    rounded: "{rounded.xl}"
  document-chip:
    backgroundColor: "{colors.chrome-900}"
    textColor: "{colors.chrome-100}"
    rounded: "{rounded.xl}"
    padding: "4px 4px 4px 8px"
  tooltip:
    backgroundColor: "{colors.chrome-900}"
    textColor: "{colors.chrome-100}"
    typography: "{typography.caption}"
    rounded: "{rounded.md}"
    padding: "4px 8px"
---

# Design System: Prelude

## Overview

**Creative North Star: "Ink & Paper"**

Prelude is the editor for one notation, and its chrome is drawn in that notation's ink. The neutral ramp is not a gray: it is tinted with the navy the paper uses for an explicit element, so a toolbar or a column reads as the same material as the marks on the canvas. The diagram is always the most important thing on screen. Everything else is a small number of opaque plates that sit at the edges of the canvas, and two ink columns that carry navigation on the screens that have no canvas.

The system has two materials and one rule for where each goes. The navigation columns of Home and Settings, and the Library's header bar, are ink navy in both appearances. Every plate on or beside the canvas (the toolbar, the view pill, the action bars, tooltips, panels, the inspector, the document chip) follows the theme: white with a hairline in the light appearance, ink in the dark one. In light mode the canvas is the white sheet an export is printed on, so the tools on it are white too and are held apart from the paper by a hairline alone.

Density is that of a working tool: 14px body text, 36px tool buttons, 6px corners on controls and 10px on plates. Motion marks a change of state and nothing else. There are no page entrances beyond a 150ms fade when Home appears. The user's stated rejections are neon or glowing dark styling, glassy gradient SaaS, playful or toy-like styling, and austere enterprise or terminal grayness.

Six palettes ship (Prelude, Mauve, Grove, Ocean, Ember, Iris). A palette supplies values behind the same token names and never adds a token, so everything below holds for all six. The values in this file are the default Prelude palette.

**Key Characteristics:**
- A navy-tinted ramp in place of neutral gray; the chrome is the notation's ink.
- Ink navigation columns in both appearances; theme-following plates on the canvas.
- One accent, ocean blue. Its solid fill has exactly one meaning inside the editor: the current tool.
- One family in three widths: Mona Sans expanded for titles, normal for text, condensed for small caps labels. Geist Mono only for what is literally code.
- One floating elevation: a hairline ring and a short, tight shadow under an opaque plate.
- A model is recognized by its coupling matrix (the spy glyph) before its name is read.
- The diagram's own marks and colors are the paper's, and the chrome never changes or borrows them.

## Colors

Two ramps and one accent: a navy-tinted chrome ramp that inverts between appearances while keeping its step names, and an ocean blue used sparingly on top of it.

### Primary
- **Ocean Blue** (`accent-500`, #70b9ee dark / #2672af light): the keyboard focus ring, the unsaved dot, the feedback cells of the spy glyph, the border a tile takes on hover, a focused field's border, and the tint behind anything selected or open (10 to 20% of this color over the surface).
- **Solid Key** (`accent-solid` with `accent-ink` written on it): a filled accent surface. The current tool in the toolbar, the primary action of a bar or dialog, Home's New row, the collapse disc, and the **+** on hover or press. Fill and ink are held to 4.5:1 in every palette and appearance. Hover moves the fill away from its ink (`accent-solid-hover`), so hovering never costs contrast.
- **Accent text steps** (`accent-400`, `accent-300`): text and glyphs on a tinted surface, such as a selected Settings row, an active saved view, an output variable chip, an open-panel toggle. The light ramp runs darker because pale tints do not read on white.

### Neutral
The step names are fixed points, not lightness values: `chrome-950` is the page and `chrome-100` is the text in both appearances. One set of classes therefore serves light and dark with no per-appearance variant.

- **Page** (`chrome-950`): the window background, the well behind a field, the preview well of a tile, and the dark canvas.
- **Plate** (`chrome-900`): every panel, plate, bar, tooltip, tile, and column. In light mode this is pure white and is also the canvas, because it is the sheet an export is printed on.
- **Raised** (`chrome-800`): hover on a quiet control, a neutral chip or badge, the selected segment of a segmented control, the backdrop behind the page in export mode.
- **Hairline** (`chrome-700`): dividers, plate and tile borders, toolbar separators, the pressed state of a tool button.
- **Quiet mark** (`chrome-600`): scrollbar thumbs and placeholder glyphs.
- **Field border** (`chrome-500`): the boundary of an input, held to 3:1 against the panel and the page. Also the diagonal of the spy glyph.
- **Muted text** (`chrome-400`): section labels, hints, locations, the smallest type the app sets. Held to 4.5:1 against the panel and the page.
- **Secondary text** (`chrome-300`): icons at rest, ghost buttons, metadata.
- **Strong text** (`chrome-200`) and **Primary text** (`chrome-100`): body copy and names.

### Severity
- **Error red** and **warning amber** (`error-*`, `warning-*`): the Problems panel, its badge on the toolbar, a field in error, a destructive hover. They change with the appearance only, never with the palette, because red and amber mean the same thing under every theme. `error-solid` is the one filled destructive surface and carries white in both appearances.

### The notation's colors
The diagram is drawn by `mdo-n2` in the paper's colors: navy for explicit elements and groups (`notation-explicit`), blue for implicit, purple for drivers, periwinkle for solvers, rust for data blocks, teal for partitions, a pale gray data band, near-black process lines, and a white coupling point ringed in ink. On the dark canvas each is lifted to a hand-tuned tint that restates the same hierarchy; those tints live in `DEFAULT_DIAGRAM_STYLE.dark` in `src/utils/diagramStyle.ts`, and the dark canvas's neutral marks are taken from the active palette's ink ramp. Exports always carry their own white background.

### Named Rules
**The Paper-Faithful Rule.** The diagram's marks and default colors follow the paper. A redesign changes the app around the diagram (chrome, controls, panels, screens) and never the notation. The canvas and the export agree.

**The Ink Column Rule.** The navigation columns of Home and Settings, and the Library's header bar, are ink in both appearances. Every plate on or beside the canvas follows the theme: white in light, ink in dark. A column is made by one class (`.ink`), which swaps the palette's dark ramp in under the ordinary token names, so nothing inside a column needs classes of its own. Do not apply it to a plate on the canvas.

**The One Key Rule.** Inside the editor a solid ocean-blue key means the current tool, and only that. A toggle whose panel is open (Problems, Views) is tinted, not solid: `accent-500` at 15% under `accent-400`. Two solid keys on the toolbar would say there are two current tools.

**The Type Color Names The Type Rule.** The accent is not the paper's partition teal, and no chrome *state* — selected, current, insert here — ever takes a notation color: when the accent was teal, a partition, a selection, and an insertion target were one color on the canvas. A notation color appears off the canvas in exactly one job: naming an element type. A small square swatch of the type's own color (the paper's on a light surface, its dark-canvas tint on a dark one, from the diagram style in force) stands beside the type's label: as plain text (`TypeName`) in the Library's tables, kind tabs, group headings, and inspectors, and on a small plate (`TypeBadge`) in the add menu. The label always carries the meaning; the swatch is never the only cue.

## Typography

**Display Font:** Mona Sans Variable at 112% width (with ui-sans-serif, system-ui, sans-serif)
**Body Font:** Mona Sans Variable at normal width
**Label/Mono Font:** Mona Sans Variable at 88% width for small caps labels; Geist Mono Variable (with ui-monospace, monospace) for code

**Character:** One variable family gives the interface three voices by moving along its width axis rather than by adding faces: a slightly expanded, tight, heavy cut for names of screens and panels; the normal cut for everything read; a condensed, tracked, uppercase cut for labels. The mono face is reserved, so that anything set in it can be trusted to be a literal value from the model.

The width is set with `font-stretch` in the stylesheet (112% and 88%); the frontmatter records it as the `wdth` axis value. The diagram's own text is Arial, as the notation specifies, and is not part of this ramp.

### Hierarchy
- **Title** (650, 1.25rem, 1.75rem line, 112% width, -0.015em): the name of a screen or a shelf. "Recent", "Library", "Settings", a cloud shelf's name.
- **Panel title** (650, 1.125rem, same cut): the name of a dialog or of the thing open in a pane. The docked inspector, which is narrow, sets the same cut at 0.875rem.
- **Body** (400, 0.875rem, 1.25rem line): rows, fields, ghost buttons, descriptions.
- **Name** (600, 0.875rem): a diagram's or an action's name in a tile or a navigation row. The document chip sets it at 13px.
- **Button** (500, 0.875rem): filled and tinted button labels, a selected navigation row.
- **Caption** (400, 0.75rem, 1rem line): hints under a label, tooltips (at 500), inline errors, small tab labels.
- **Section label** (650, 11px, 1rem line, 88% width, 0.09em, uppercase): names a field or a group of controls. Usually in muted text; the utility carries no color of its own.
- **Badge label** (650, 10px, 88% width, 0.07em, uppercase): tags a single thing, such as a type's kind or a tile with no preview.
- **Mono** (Geist Mono 400, 0.75rem or 11px, tabular figures): variable names, element ids, file locations, and counts such as a model's feedback couplings, the zoom percentage, and a saved view's number.

### Named Rules
**The Code Is Mono Rule.** Monospace is only for variables, ids, paths, and counts: the things that are literally code or data. Never set a label, a button, a heading, or a sentence in it. The reverse does not hold: a numeral in running interface text stays in the sans, with tabular figures where it changes in place (the Problems badge).

**The Label Is Not A Heading Rule.** A section label names a field or a group of controls. A screen, a shelf, or a panel is headed by a title in the expanded cut. A small caps label is never the heading of a region and never sits above a title.

**The Keycap Rule.** Every shortcut shown to the user is spelled by `src/utils/shortcuts.ts` (`formatActionShortcut`, `formatShiftKey`, `formatKey`), which prints ⇧⌘Z on an Apple keyboard and Ctrl+Shift+Z elsewhere. Never write a modifier or a named key into a label by hand; the same build ships to both keyboards. A bare letter key is written as its capital, which is what the formatter would print.

## Layout

Every screen is a shell exactly the size of the window. The document itself never scrolls; each pane scrolls its own contents. There are three screen shapes.

- **Column and paper (Home, Settings).** An ink column 256px wide on the left, marked off by a hairline, with 16px of padding inside it and rows on a single icon axis. The rest is the page. Home's page is padded 24px at the sides and 28px above and below, 32px all round from 768px up, and lists diagrams as a grid of tiles with a 16px gap: one column, two from 640px, three from 1280px, capped at 62rem so a tile never stretches into a banner. Settings pads its panel 40px and caps it at 72rem. Below 768px Home's column stacks above the page and its actions run across in three columns from 640px.
- **Table and inspector (Library).** An ink header bar 56px high carries the screen's title and its section tabs. Under it, each tab is a 46px bar (what narrows the list on the left, actions on the right) over a ruled table that takes the width, with an inspector column 400px wide (never more than 46% of the window) down the right edge, divided from the table by a hairline. Table, bar, and inspector are padded 24px at the sides so their left edges agree. Below 1024px the table drops its secondary columns before anything gets narrower.
- **Canvas and plates (the editor).** The canvas runs edge to edge. Plates float over it, anchored to its edges: the document chip 16px from the top left; the toolbar a vertical strip 16px from the left edge, centered vertically; the view pill 16px from the left and 24px from the bottom; an action bar centered 24px from the bottom; export controls 24px from the bottom right, with the sheet fitted between them and the toolbar; the inspector docked down the right side at 320px wide with a 16px margin all round. On an empty canvas a centered **Add first element** plate opens the chooser and disappears once an element is placed. A flyout that grows from the view pill starts 56px in, clear of the toolbar.

Inside a plate the rhythm is tight: 4px of padding around the buttons and 2px between them. Paddings here and below are given as vertical by horizontal: a text button is padded 8px by 16px, or 6px by 12px in an action bar; a field 8px by 12px.

On a host with safe-area insets, a floating plate adds the inset to its margin (`safe-t`, `safe-l` and so on), and a pane that owns a screen edge takes it as padding (`safe-pt` and so on) so its background still runs to the edge. A `safe-p*` utility must be the only padding on that edge; the real padding goes on a wrapper inside. Under a coarse pointer, free-standing controls grow to a 44px target and their gap grows to 8px with them (`.touch-roomy`); a dense run inside opts back out (`.touch-dense`), because an enlarged target there overlaps its neighbor.

## Elevation & Depth

Depth is tonal first: page, plate, raised are three adjacent steps of one ramp, and a divider is a hairline one step further. There is one shadow, for whatever floats over the canvas. Surfaces under it are opaque, because a text panel over a diagram reads better solid than as frosted glass. In light mode the plate and the canvas are the same white, and the hairline ring is what separates them.

A dialog that must be answered sits centered over a scrim of black at 40%, on the same plate.

### Shadow Vocabulary
- **Float, dark** (`box-shadow: 0 0 0 1px var(--color-chrome-700), 0 6px 18px rgb(0 0 0 / 0.45)`): the toolbar, view pill, document chip, action bars, popovers, the inspector, tooltips.
- **Float, light** (`box-shadow: 0 0 0 1px rgb(9 17 28 / 0.12), 0 4px 14px rgb(9 17 28 / 0.1)`): the same plates under the light appearance. The ring and the shadow are tinted with the ink, not with neutral black.

### Named Rules
**The One Float Rule.** Everything that floats over the canvas takes the single `shadow-float` elevation. The hairline around a plate is part of that shadow; the plate needs no border of its own.

**The Opaque Plate Rule.** A plate is the solid panel color. No translucency, no backdrop blur, no gradient fill.

**The Flat Shelf Rule.** Tiles, columns, panes, and fields have no shadow. A tile answers a pointer by changing its border to the accent, not by lifting or scaling.

## Shapes

Corners are tight and come in two sizes that say what a thing is: a control is 6px (buttons, fields, navigation rows, tooltips) and a plate or tile is 10px (toolbar, bars, panels, tiles, dialogs, the document chip). A row of a table has no corners at all: it is a line between two hairlines, and so are its thumbnail and its type swatch, which are square. Small badges are 4px. Full rounding is kept for things that are dots or pills by nature: variable chips, the unsaved dot, the Problems count.

Borders are single 1px hairlines in `chrome-700`; a field's is the stronger `chrome-500`. An empty shelf is outlined with a dashed hairline. Nothing is outlined on one side only as decoration; a rule appears where one region ends and another begins.

Icons are drawn inline as 24-unit outlines in the current text color with round caps and joins: 1.75 stroke at 20px on the toolbar, 1.5 at 18px on the view pill, 2 at 16px and smaller. Where a tool edits a part of the notation, its icon is drawn from that part. Connections is a data band turning down through a coupling ring. Processes shows one feed-forward step, running right and then down with an arrowhead at the bottom. Home is a closed house whose door is that same coupling ring, the open head the mark has; it is the one Home glyph on every device.

Inside the diagram, shape belongs to the notation: drivers and solvers are pills, other elements take the diagram style's corner radius, group boundaries are dashed.

## Components

### Buttons
Quiet until needed. Most controls are text or an icon with no fill at rest; fill is reserved for the one action that matters.
- **Shape:** gently squared (6px radius).
- **Primary:** the solid key (`accent-solid` under `accent-ink`), 14px at weight 500, padded 8px by 16px. One per bar, dialog, or pane footer. Hover takes `accent-solid-hover`.
- **Secondary:** a tinted key, `accent-500` at 20% under `accent-300`, 30% on hover. Used for the second action beside a primary (Partition beside Group).
- **Ghost:** `chrome-300` text with no fill; on hover the raised step under primary text. Cancel, Clear, Back.
- **Quiet accent:** `accent-300` text with no fill; on hover `accent-500` at 15%.
- **Destructive:** a filled `error-solid` under white where the dialog's whole purpose is to confirm a loss; otherwise red text whose hover is `error-500` at 15%.
- **Disabled:** 50% opacity and a not-allowed cursor. A disabled toolbar button drops to 30% and takes no pointer events.
- **Focus:** a 2px `accent-500` outline offset 2px, drawn only for keyboard focus. It is one rule for every control.
- **Hover:** every hover style applies only while the pointer in use can hover. A finger gets none, so a tap never leaves one stuck; a trackpad beside the same screen gets all of them.
- **Tooltip:** every button carries a `title` saying what it does, with its shortcut where it has one. The tooltip layer draws it; there is no second mechanism.

### Toolbar and view pill
The two standing plates of the editor: a vertical strip of tools on the left, a horizontal pill of view controls at the bottom left.
- **Plate:** panel color, 10px radius, 4px padding, 2px between buttons, the float shadow. No border of its own.
- **Tool button:** a 20px icon in 8px of padding (36px). At rest `chrome-300`; hover raised with primary text; pressed one step further (`chrome-700`). The pill's buttons are 32px around 18px icons.
- **Tool labels.** Settings → Appearance can add a 10px Mona Sans caption under each icon on the vertical toolbar. The preference starts off. Labelled buttons are 44px tall, compacting to 36px in short desktop windows. The document bar and view pill keep their icons.
- **Current tool:** the solid key. It has to be findable from across a room on a projector.
- **Open panel:** tinted (`accent-500` at 15% under `accent-400`), never solid.
- **Groups:** Types sits above the five modes (Pan, Edit, Connections, Processes, Export). Problems and Settings sit below them. A hairline inset 6px separates each group. The view pill uses a 1px by 20px divider.
- **Indicators:** a 16px pill on Problems counts errors and warnings. It takes the color of the worst severity counted and a ring in the plate color.
- **Pan and Edit:** a slim filled cursor for Pan and an outlined pencil for Edit.
- **Zoom:** the percentage is an editable mono figure; actual size is the text "1:1", not a house, because the house in the document bar leaves the diagram.
- **Short windows:** the strip is centered in a band that stops 92px short of the window's top and bottom (72px with captions), clear of the document chip and the view pill. When the whole strip does not fit that band, its least-used buttons move into a **More** button at its foot (three dots), starting with Settings and then Types. More opens a menu plate beside the strip that lists them with their icons and names, top to bottom in the strip's order, and closes on a choice. A tool never moves into it, so the solid key is always on the strip. The strip is never wrapped into a second column and never runs under the pill.

### Connection hints and export feedback
In Connections, faint hollow circles mark empty intersections with usable ports. The radius follows the coupling point. Keyboard focus rings the intersection. Hints leave with the tool and stay out of figures.

The export panel uses warning text for content outside the page and effective type below 8 pt, with a stronger warning below 6 pt. Warnings leave Export available. Auto-fit on page resize is opt-in for the current export. Manually moving the frame or changing scale, font size or font linking returns to manual framing.

### Action bars
A plate centered at the bottom of the canvas (padding 8px by 10px, 10px gap) that exists only while there is something to act on: the selection bar, the process draft bar. It holds the subject as chips, then the primary action, then secondary and ghost actions, each label followed by its formatted shortcut.
- **Selection bar:** the chips, then Group (primary), Partition (secondary), Save Group for one container, Edit for a selection of one (both quiet accent), Delete (destructive text), and Clear (ghost). It carries everything that can be done to the selection, which under a finger is the only place those things are.
- **Shortcuts:** a label is followed by its shortcut only once a hardware keyboard has been used this session. On a tablet with none, a keycap is a key nobody can press; the tooltip names it either way.
- **Placement:** the view pill owns the bottom-left corner. A bar that would run under it starts 12px past it instead; where there is no room beside the pill either, the bar sits one row above it, centered. A bar takes its content's width, up to the window less 16px a side, and is never wrapped onto two lines. A chip's name is cut with an ellipsis at 160px.

### Chips and badges
- In the element inspector, editable variable chips wrap below their text field and its **+** button. Adding another row keeps the entry controls in place.
- Tab moves through the inspector’s enabled fields in reading order, then to **Add** or **Save**, then through the inline buttons and **Cancel**. Shift+Tab moves back through the same controls. Focus can leave the inspector in either direction.
- **Variable chip:** on the canvas's plates (the element inspector, the connection editor), a pill (2px by 8px) in mono at 12px. An input is neutral (`chrome-800` under `chrome-200`); an output is tinted (`accent-500` at 15% under `accent-300`). A removable chip carries a 12px cross.
- **Selection chip:** a 6px-cornered neutral chip in body text inside an action bar. Clicking it removes that element from the selection, and its hover says so by turning to the error tint.
- **Badge:** the badge label on a 4px-cornered `chrome-800` ground, or outlined with a hairline as a pill.

### Tiles
How a diagram is shown on Home and on a cloud shelf.
- **Corner Style:** 10px.
- **Background:** the plate color, with a 4:3 preview well in the page color above a footer row.
- **Shadow Strategy:** none (the Flat Shelf Rule).
- **Border:** a hairline (`chrome-700`); the whole border becomes `accent-500` on hover and press.
- **Footer:** padded 12px above and below and 14px at the sides: the model's spy glyph at 30px, its name (600) and its location in mono, muted, on one row. The location shows the last two folders. The tooltip gives the full location and any feedback coupling count. Screen readers also get the count.
- **Empty shelf:** a dashed hairline outline around a 4 by 4 matrix with only its diagonal tinted, and one short message. When Recent is empty, a secondary text button opens an editable copy of the wing. Recovered work opens as a separate unsaved copy.

### Inputs / Fields
- **Style:** a well: the page color inside the plate, a 1px `chrome-500` border, 6px radius, 8px by 12px padding, body text, muted placeholder. Its label is a section label 6px above it.
- **Focus:** the border and a 1px ring both take `accent-500`. The caret is the accent.
- **Error / Disabled:** the border takes `error-500` at 70% and a caption in `error-400` sits under the field; a locked field drops to 60% opacity.
- **Select:** the same well, with the app's own chevron (`SelectField`) in place of the browser's: a 16px outline glyph in `chrome-300` whose stroke sits 12px in from the right edge, the distance the text sits in from the left. The browser's arrow ignores the field's padding and lands 5px from the border. A short select in a dense row (a unit) uses the compact form: a 14px glyph, 7px in. The menu that opens is the host's.
- **Code:** a field that holds an id is set in mono.
- **Native controls:** checkboxes, radios, and ranges take `accent-solid`. Text selection uses `accent-500` at 32% in fields, copyable metadata and preformatted details. Long presses and drags on the canvas and menus leave their labels unselected. Scrollbars are thin with a `chrome-600` thumb.

### Navigation
- **Ink column:** 256px, the plate step of the ink ramp, a hairline on its inner edge. Rows are 6px-cornered, padded 10px by 12px, with a 20px icon and 12px gap on one axis down the column. Hover is the raised step under primary text.
- **Home rows:** a single name (600) beside the icon. Screen readers get the action description separately. New is the page's one primary action and is the solid key. Under the actions, 24px down, a Tutorials group: a section label over one quiet row per tutorial, in the same style, in the order `src/tutorials/index.ts` lists them. Settings sits alone at the foot of the column in muted text, with empty column as the only separation.
- **Settings rows:** the selected section is `accent-500` at 10% under `accent-300` at weight 500. The way out sits above the screen's title.
- **Account row (Settings › Cloud):** one line between two hairlines, 56px high: a 20px cloud glyph, the service's name (600) beside its status in caption, muted, and at the right the one thing that can be done about it — the solid key, reading Sign In, a raised ghost to sign out, nothing where the system holds the account. On desktop, only an error adds a line below the account. It is a row, not a card: no border of its own, no radius. This row is the only place an account is connected; Home and the save sheet show a cloud only once it is.
- **Section tabs (Library):** text on the bar at weight 550 with a 2px rule under the current one, on the bar's bottom edge: `accent-500` on the ink header, primary text on a tab's own bar. Every tab keeps one weight, so choosing one moves nothing. A kind tab carries the kind's swatch before its name and its count after, in mono; a kind with nothing in it is dimmed, not removed. Where the table's bar is narrower than 44rem the kind tabs give way to a picker in the bar's control height, each kind with its count; the bar never wraps.
- **Small screens:** below 768px Home's column stacks on top.

### Library table and inspector
How the Library lists what is saved, on all three of its tabs.
- **Bars:** the table and the inspector are two columns from the top of the tab, and each is headed by its own bar, the two meeting at one hairline. The table's bar holds what narrows the list — the kind tabs at the left, Group by kind and the filter at the right — so each control stands over the thing it acts on. The inspector's strip holds what makes something new to edit there (New Type), at its right; it is drawn empty where there is nothing to make, so the hairline runs straight across. Every control in both bars is one height: 28px in a 46px bar under a pointer, 40px in a 60px bar under a finger. The bar grows rather than one control. The filter is 176px wide (208px under a finger) and its text is 16px under a finger, the size iOS does not zoom into on focus. Below 54rem Group by kind drops its label and keeps its icon.
- **Table:** the plate color, edge to edge. A sticky header row 32px high of section labels over a hairline; rows 38px high (60px where a row leads with a group's drawing) separated by `chrome-800` rules. One grid serves every row, so a column never moves: grouped, the name runs across the Kind track.
- **Row:** the name at weight 600, the kind as a swatch and a word, then inputs and outputs written out by name in mono, cut off with an ellipsis and given in full by the cell's tooltip. A dash stands where there are none. A type that cannot be edited ends in a small lock; in a diagram the last column is the number of elements using the type. Hover is the page color; the open row is `accent-500` at 10%. The name is the row's button and its hit area is the whole row.
- **Grouping:** Group by kind (G) puts the rows under kind headings, in the vocabulary's own order: a 36px band in the page color with the kind's swatch, its name as a section label, and its count. The Kind column folds into the headings. The choice is one for both type tabs and is remembered.
- **Inspector column:** the page color, flush to the window's edge and the full height of the tab. It is part of the screen's frame, not a plate, so it has no radius and no shadow. The header shows the stored name with any read-only or unsaved status alongside. The body of labelled fields scrolls. The footer puts the usage count beside Save, Revert beside Save and the destructive action at the far end. Fields here are the plate color, since the column around them is the page color.
- **Type editor modes.** On both **Element Types** and **This Diagram**, a two-part control above **Name** tints the selected mode. **New Type** starts in **Simple** with Name, Kind, Inputs and Outputs. Only Name requires an entry. **Advanced** adds versions, options, rules, origin, authors and license. A type with any of these opens in Advanced. Versions, options or rules disable Simple so the active interface stays visible. Both modes share one draft. An unfinished version or author entry takes focus before the editor can hide it.
- **Variable lists:** in the Library a variable is a ruled row 30px high in mono with a cross at its end, and the last row is where the next one is typed. It is not a chip here: a list that is read down and edited one line at a time is a list.
- **Empty states:** one short message where the rows or the form would be, top-aligned in the inspector and centered in the table. No icon.

### Configurable types
In the Library, **Default version** sets the version followed by unpinned elements. **Edit version** selects the inputs, outputs, options and rules shown below it. Adding a version copies the interface on screen and selects the copy. Read-only types with separate interfaces use **Preview version**. The table shows the default interface. Each version in the add menu offers the controls appropriate to its own options.

When the available defaults yield a valid interface, the type name places the element immediately and a sliders button beside it opens setup. Optional fields can stay empty. The name opens setup directly when a required value is missing or the configuration is invalid. The docked panel is titled **Add** followed by the type name. The only fields are the version, when available, and the type’s options. Each field shows its current value, including inherited defaults. A read-only preview above the footer groups inputs and outputs by name and shows array dimensions beside each name. The preview scrolls independently so it stays visible as the options scroll. Opening the panel by touch leaves the keyboard down.

The Library keeps unconditional variables in the usual ruled lists. **Add rule** moves a variable into the rules section. Option declarations, variable rules and exclusions use labelled fields between hairlines. Each level of a condition group has a thin indent line. The preview shows the resolved names and dimensions in mono. A question mark in the type table marks a conditional variable and `_…` marks a repeated one. The element inspector shows choices above its resolved, read-only variables. A warning lists connections that will pause before Save. Only active connections appear on the canvas.

### Inspector
An element is added and edited in a panel docked down the right side of the canvas, not in a dialog. Where an on-screen keyboard comes up, the panel stands on it rather than running under it, so the footer stays in reach; an element opened by a tap does not take the caret, and so does not raise the keyboard, until a field is tapped. It is a plate (320px wide, 16px from the window's edges, 10px radius, the float shadow) with three bands separated by hairlines: a header with the title in the expanded cut at 14px and a close button; a scrolling body of labelled fields (padded 20px at the sides, 16px above and below); a footer with a ghost Cancel and a primary action on the right. The canvas stays live beside it.

### Subtitles and explanatory notes
Use one label per action. Omit subtitles and explanatory paragraphs below controls, settings sections and panels. Put optional guidance in tooltips or accessible descriptions. Keep current status, warnings and validation messages visible where they apply.

### Field feedback
Mark required fields in the label and on the control. When someone leaves an invalid field or tries to submit, explain the correction beside the field. Keep the focus ring distinct from the error border. In a scrolling inspector, repeat the first correction in the footer and announce it. Keep the primary action reachable so it can bring the first invalid control into view and focus it. When the document itself has changed underneath a draft, explain how to reopen it and block submission.

### Moving elements in Edit

Drag an element by its body. The lifted element follows the pointer while a
dashed accent outline marks its destination. Neighbours, connections and
process paths move into place over 150ms. Hit targets stay at their original
positions so the preview cannot change the drop under a stationary pointer.
Inside an expanded boundary the move changes membership. The two diagonal
corners place the element outside. A valid drop is one undo step.

An invalid position shows an error outline and no destination. Releasing
there or pressing Escape springs the element home over 460ms. Reduced motion
makes the preview and return instant. The container's **Members** controls
remain available for keyboard changes to membership.

### Keyboard editing on the canvas
In Edit, outlined **+** buttons mark the start of the diagonal and the bottom-right corner of each element, including the last. Between members they insert inside the container. An expanded group or partition has a separate **+** inside its boundary, usually near the top right, for appending a member. Its bottom-right corner inserts outside the container. At 100% each disc is 20px across with a 44px touch target. An opaque `chrome-900` backing extends just beyond the rim. The discs sit above diagram artwork, corner controls and highlight outlines. Add, Delete, Save Group and Collapse scale with the diagram. The view pill stays fixed.

Tab from the canvas reaches the final **+**. The chooser’s **Position** field selects a gap among siblings. The search field stays level with the centre of the button that opened it, within the visible window above the keyboard. Results scroll below the fields or open above them when space is tight. Filtering leaves the fields in place.

The canvas has one Tab stop in Edit, Connections and Processes. Arrows move an accent outline between visible elements or connection cells. A small plate names the target and gives the available keys. The outline and instructions disappear when focus leaves or a pointer takes over. Inserting an element sets the starting point for keyboard navigation. Only Tab or a canvas navigation key reveals the outline. These cues belong to the editor and stay out of the exported figure.

### Context menu
In Edit mode, a secondary click opens the menu at the pointer. Shift+F10 or the context menu key opens it beside the keyboard target. Both select the element if needed. The menu is a plate 224px wide with the float shadow, rows padded 8px by 12px in body text with the shortcut at the right in caption, muted. It lists what the selection bar offers, in the bar's order, with a hairline between sections and Delete last in destructive text. Arrow keys, Home and End move focus between actions. It closes on a choice, on Escape, on Tab and on a press anywhere else, and it flips to the other side of the pointer rather than run off the window. A finger does not open it: a long press already means "select".

### Dialogs
Use a dialog to choose where to save, confirm a loss or acknowledge an error. Tab stays inside until dismissal. Focus starts on the first field or on Cancel before a destructive action, and returns to the opener when it is still available. A plate (10px radius, hairline border, 24px padding, 320 or 384px wide) centered over a 40% black scrim, headed by a panel title, with the ghost and primary actions at the bottom right.

### Tooltips
Drawn by one layer for the whole app from each control's `title`: a small plate (6px radius, 4px by 8px, 12px at weight 500, the float shadow). It appears 350ms after a pointer rests and at once on keyboard focus, fades in over 120ms, sits below the control or to the right of a vertical strip or column (the toolbar, Home's navigation), and never appears for a finger.

### Mark and wordmark
The mark is a half note with its stem down. It is the p of prelude, and its open head is meant to recall the ring of the notation's coupling point. It is one flat color, the accent of the ground it sits on (#70b9ee on ink, #2672af on white), with no gradient, no shadow, and no second color. The head is an 84 by 60 ellipse turned 20 degrees with a steeper ellipse cut out of it, so its stroke swells and thins like a drawn note. The stem leaves the head where the head's left edge is vertical, so the outline runs from one into the other without a corner, and it ends in a square cut.

The note has two cuts. `assets/brand/mark.svg` is the icon cut, heavier so that it holds at 16px. The note inside `assets/brand/type.svg` is the text cut: its stem is the stem of the r and the l, and its head is thinned to the lettering's weight.

- **App icon:** a flat tile in the plate color (ink #0e1826, or white), the mark at two thirds of its edge, and a hairline around a rounded tile so that a white tile holds on a white page and an ink one on a dark Dock. The note's weight is in its head, so it is set 10.6 units right and 6 down of centre on the 300-unit tile; centred on its bounding box it hangs left and high. Each raster size then moves it by under half a pixel so the stem's left edge falls on a pixel boundary. The light tile is what is installed; Settings can switch to the dark one.
- **Wordmark:** "prelude" in lowercase, Mona Sans at 112% width and weight 560, with the note standing in for the p and its head at the x-height. On ink the lettering is primary text and the note the accent (`assets/prelude_wordmark.svg`); on paper both take the light appearance's values (`assets/prelude_wordmark_light.svg`). It heads the README, the social card, and the website's menu bar. Where it is centred in a space, it is set a quarter of the stem's drop below the middle of its box, so the lettering and not the stem sits near the centre line.
- **Launch screen and favicon:** the mark alone.

`bun run brand` regenerates every icon, favicon, launch image, and banner from those two masters.

### Spy glyph (signature)
A model's coupling matrix as a mark: an n by n grid of square cells with the diagonal in `chrome-500`, feed-forward couplings above the diagonal in `chrome-100`, and feedback below it in `accent-500`. Feedback is what an engineer looks for first, so it is the part in color. The gap between cells closes as the matrix grows (18% of a cell up to 8 elements, 12% up to 16, 4% beyond, where cells also lose their rounding and snap to pixel edges), so a large model reads as a texture and not as a gray square. It is drawn wherever a model is named: at 30px on a tile, at 22px in the document chip. It is decorative beside a name and hidden from assistive technology. Never caption it with its size as "n × n": a count of elements says nothing about an N2 diagram.

### Document chip
The document bar at the top left starts with Home and a hairline divider, followed by the spy glyph, the name (600, 13px), and a 6px accent dot when there are unsaved changes. The dot keeps its space when hidden. A hairline separates the name from Save, Undo, and Redo, in that order, styled like toolbar buttons. Long names truncate so all four buttons stay visible. Below 400px, the bar hides the decorative glyph and tightens the spacing to make room for the name. The name lets gestures through to the canvas. Export stays in the vertical toolbar and the preview fits below the document bar.

### Tour
A tutorial is a walk across the editor's controls on a practice diagram of its own, started from its row in Home's Tutorials group. Getting Started opens once on the practice wing when Home has no pending recovery or edits. It walks through adding an element, renaming Aerodynamics and undoing the rename. Four more exercises cover connections, loops, processes and export. Each starts with a short introduction. On iPad, Getting Started and the Editor Tour include a step covering touch, Apple Pencil, trackpad, mouse and hardware keyboard. The step remains available when the input changes. Try it opens the tool and switches to hands-on guidance. The full Editor Tour remains available from Home. Skip Tour, End Tour and Done leave the example open. The document bar identifies it as Practice Diagram and omits Save and the unsaved dot. Practice edits support Undo and Redo and stay in memory until the user leaves the diagram. Returning Home closes the example without a prompt or recovery entry. The window is dimmed by the dialog scrim (black at 40%) with one hole cut in it, 6px larger than the control and 10px-cornered, ringed by a 2px `accent-500` line. Undo and Redo are lit together. Home is introduced with the document bar. Beside the hole stands a plate (304px, the float shadow): a title in the expanded cut at 14px followed by its shortcuts as hairline keycaps, a sentence or three of body text, and a footer over a hairline with a ghost End Tour, the count in mono (`4 / 13`), a ghost Back, and the primary Next (Try it for a task or Done for the full tour on the last step). The plate goes right of what is lit, else below, above, or left, and over it only when it fills the window. A step whose control is not drawn is dropped from the count; one the toolbar has moved into More lights More and says so. While the spotlight is visible it holds every pointer and key: arrows and Enter step, Escape ends it, Tab stays in the plate. The verbs follow the input in use: tap for a finger, click and point for a pointer.

During practice the scrim disappears. A compact plate shows the current action beside the work, announces changes without moving focus, and leaves the editor live. The guide follows the draft and the diagram as the learner works. While adding an element, it explains the insertion points, the chooser and the custom fields in turn. The first insertion step keeps secondary instructions in a disclosure above the final insertion point. Its text scrolls above the on-screen keyboard, keeping End Tour in reach. End Tour dismisses it at any point. Once the task is complete, Done leaves the practice diagram open.

### Motion
State only. Color transitions on hover and press. Home fades in over 150ms, all at once. A flyout grows from the plate it belongs to (scale 0.95 to 1, 200ms, `cubic-bezier(0.16, 1, 0.3, 1)`). A control on the canvas grows in over 140ms from 30% scale and fades out over 120ms. The camera glides for 700ms on `cubic-bezier(0.32, 0.72, 0, 1)`. The stylesheet's entrances are removed under `prefers-reduced-motion`.

### Named Rules
**Pan and Edit.** Keep the two tools distinct by silhouette. Pan's upright cursor has a slim stem and a 1.05-unit stroke around its fill. Edit's pencil uses the toolbar's usual 1.75-unit outline. The solid key still identifies the current tool.

**The Finger Selects Rule.** A pointer reveals a control by hovering, and a finger cannot hover, so a finger is never given a hover-revealed control. In Edit mode a tap selects an element and the selection bar carries its actions; a tap on the element already selected opens it; once several are selected a tap adds or removes one; a tap on bare canvas lets the selection go. The corner discs (delete, save) are not drawn for a finger at all. Every visible **+** opens the chooser on the first tap. Which input is in use is read from the pointer events themselves, never from a media query: an iPad with a trackpad gets the hover path, and the same iPad under a finger gets this one.

**The No Standing Instruction Rule.** An editor bar appears only when it has something to act on, and carries actions, never a sentence telling the user what to tap. A bar with nothing to act on is not drawn. A tutorial's plate is the one exception, chosen by the user: it explains, but only while a tutorial is running, it can be skipped or ended at every step, and nothing of it is left behind when it ends.

**The Rows Not Cards Rule.** A list of like things is a table: one line each between hairlines, columns that can be read across and compared. Nothing in a list gets a border, a radius, or a shadow of its own, and a value is not put in a pill to make it look like data. Corners belong to controls and to plates that float. A tile is kept for the one place a picture is the content, a diagram on Home.

**The Note Is The P Rule.** The wordmark's p is the mark. Where the name is spelled out, use the wordmark; where there is room for one glyph, use the mark alone. Never set the mark beside the wordmark or beside the typed name, because that says p twice. Nothing is written under the wordmark: the name is enough.

**The Matrix Is The Mark Rule.** Wherever the app names a model, the spy glyph goes beside the name, with the same three roles: diagonal muted, feed-forward in ink, feedback in the accent. Do not recolor it, and do not use it as ornament where no model is being named.

## Do's and Don'ts

### Do:
- **Do** keep the diagram paper-faithful. Restyle the app around it; leave the notation's marks and default colors to `mdo-n2` and `src/utils/diagramStyle.ts`.
- **Do** make the navigation columns of Home and Settings ink in both appearances with `.ink`, and let every plate on or beside the canvas follow the theme.
- **Do** build floating surfaces as opaque plates: the panel color, a 10px radius, and `shadow-float`, whose ring is the hairline.
- **Do** use the solid key for the current tool and for one primary action per bar, dialog, or pane; tint an open panel's toggle at 15%.
- **Do** style from the `chrome-*` and `accent-*` roles so that one set of classes serves both appearances and all six palettes.
- **Do** head a screen, shelf, or panel with a title in the expanded cut, and label fields and control groups with the condensed section label.
- **Do** set variables, ids, paths, and counts in Geist Mono, and everything else in Mona Sans.
- **Do** format every shortcut with `src/utils/shortcuts.ts`, and give every button a `title` that names what it does and its shortcut.
- **Do** put the spy glyph beside a model's name wherever a model is named.
- **Do** change the mark or the wordmark in `assets/brand/` and regenerate with `bun run brand`; never edit a generated icon.
- **Do** list like things as a ruled table with an inspector beside it, and write a row's values out as text.
- **Do** keep text and controls at WCAG AA in both appearances and every palette, and keep the keyboard focus ring visible.
- **Do** gate hover styling on the pointer in use (`html[data-pointer]`, set from the pointer events), and grow free-standing controls to 44px under a coarse pointer.
- **Do** give a finger its actions on the selection bar, and keep hover-revealed controls for a pointer that can hover.
- **Do** move the toolbar's least-used buttons into More when the window is too short, and move an action bar beside or above the view pill when it would cover it.

### Don't:
- **Don't** use neon or glowing dark styling, glassy gradient SaaS styling, playful or toy-like styling, or austere enterprise and terminal grayness. These are the user's own rejections.
- **Don't** change the notation's colors or marks, and don't give a chrome element a notation color. The accent is ocean blue, not the partition teal.
- **Don't** put a second solid key on the toolbar, or make an open-panel toggle solid.
- **Don't** apply `.ink` to a plate on the canvas, and don't make a navigation column follow the theme.
- **Don't** blur, tint, or make translucent a surface that floats over the canvas, and don't add a second shadow for it.
- **Don't** set labels, buttons, headings, or sentences in monospace.
- **Don't** draw a list as a stack of bordered, rounded cards, or wrap a value in a pill inside a table or an inspector's list.
- **Don't** write ⌘, Ctrl, or a named key into a label by hand.
- **Don't** swap Pan's filled arrow for a hand.
- **Don't** set the mark beside the wordmark, write a tagline under it, or give the mark a gradient, a shadow, or a second color.
- **Don't** put instructional hint text in an editor bar, or draw a bar that has nothing to act on.
- **Don't** reveal a control to a finger from a hover or from the mouse events a tap leaves behind, and don't decide which input is in use from a media query.
- **Don't** wrap the toolbar or an action bar onto a second row or column, and don't print a shortcut on a bar before a hardware keyboard has been used.
- **Don't** use a small caps label as the heading of a screen or region, or place one above a title.
- **Don't** add per-appearance variants or new color tokens for one component; a palette supplies values, never tokens.
- **Don't** add page entrances or decorative motion; motion marks a change of state.
