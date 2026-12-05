# iPad design review — December 2026

A critique of the redesign as it runs on iPadOS, made on 2026-12-04 with the
[impeccable](https://github.com/pbakaus/impeccable) skill's `critique`
command, at `develop` e398c70. The brief: the iPad should largely share the
desktop's design, touch needed real work, and a keyboard on an iPad must stay
a first-class way to drive it. This file is the working record: each finding
keeps its ID, and its **Status** is updated as fixes land. The whole-app,
desktop-focused review that came before it is in
[`design-review.md`](./design-review.md).

Work order agreed: **(a) the touch interaction model → (b) keyboard and
trackpad parity → (c) layout and safe-area bugs.**

Progress: **(a), (b), and (c) landed** on `feature/ipad-touch-review`. The
other findings are open; nothing has been decided against them.

Decisions (2026-12-04):
- Touch is select-first: a tap selects, and the selection bar carries the
  element's actions. The mouse and trackpad path is unchanged.
- A long press still toggles an element in the multi-selection.

## How it was run

- **Assessment A (design review)** and **Assessment B (detector and
  measurement)** ran as two isolated sub-agents. Mode: *Operate*.
- A drove the built app on two simulators — iPad Pro 11-inch (M5), upright,
  for touch, and iPad Pro 13-inch (M4), upright, for hardware-keyboard chords
  — with taps, long presses, and key events, in both appearances, on a
  specimen diagram that uses every element type.
- B ran `impeccable detect` over `src/pages`, `src/components`, and
  `src/App.tsx` (no primary findings), scanned seeded states of the web bundle
  over CDP, and measured every interactive element at four iPad sizes under a
  coarse and a fine pointer.
- **What the evidence is not.** The simulators could not be rotated on this
  machine, so landscape was judged from layout math and from the web bundle in
  Chromium at 1194×834 and 1376×1032. Trackpad hover, right-click, and pinch
  were read from source. Chromium is not WebKit. A simulator is not a device.

## Score

25/40 (Acceptable) before the fixes below.

| # | Heuristic | Score | Findings that earn the next point |
|---|---|---|---|
| 1 | Visibility of System Status | 2 | F2, F3, F16 → 3 |
| 2 | Match System / Real World | 3 | F11, F29, F18 → 4 |
| 3 | User Control and Freedom | 3 | F1, F19, F18 → 4 |
| 4 | Consistency and Standards | 2 | F4, F15, F17, F18, F21 → 3 |
| 5 | Error Prevention | 2 | F6, F10, F11 → 3 |
| 6 | Recognition Rather Than Recall | 2 | F7, F16 → 3 |
| 7 | Flexibility and Efficiency | 3 | F9, F8, F21 → 4 |
| 8 | Aesthetic and Minimalist Design | 3 | F4, F5, F22, F23 → 4 |
| 9 | Error Recovery | 3 | F13, F10 → 4 |
| 10 | Help and Documentation | 2 | F7, F21 → 3 |

## Findings

**Status** is one of: *Fixed* (with how it was checked), *Open*, or *Partly*.

### (a) Touch interaction model

| ID | P | What | Status |
|---|---|---|---|
| F1 | P0 | The add menu opened at the tap point with no edge handling; at the last slot on the diagonal only a sliver was on screen. | **Fixed.** The menu flips to the other side of the point and stays inside a 16px margin of the visual viewport (`placeAtPoint`). Under a finger it no longer focuses its search. Seen on the 11-inch simulator. |
| F2 | P1 | The first tap in Edit mode only revealed a control. WebKit's compatibility `mousemove` after a tap drove the hover reveal, and the engine then withheld the click. | **Fixed.** Hover reveals answer only a pointer that can hover; a tap selects, and the selection bar carries Edit and Delete. Seen on the 11-inch simulator: one tap selects, a second opens. |
| F3 | P1 | Opening an element focused its name; the on-screen keyboard covered the inspector's footer. | **Fixed.** No autofocus for an element opened by a tap; the inspector's bottom edge follows the keyboard (`--keyboard-inset`). Seen on the 11-inch simulator with the keyboard up. |
| F6 | P1 | Corner discs drew at 18pt with a 28pt hit area, 26pt apart, delete beside "+"; a revealed delete stayed armed. | **Fixed for touch.** The discs are not drawn for a finger; a trackpad's leftovers are put away when a finger lands. The "+" gets a 44pt target when a tap pins it. The discs are unchanged for a pointer. |

### (b) Keyboard and trackpad parity

| ID | P | What | Status |
|---|---|---|---|
| F8 | P1 | `hover:` styles were gated on `(hover: hover)`, which an iPad answers "none" even with a trackpad. | **Fixed, not seen on a device.** The variant follows `html[data-pointer]`, set from pointer events. Covered by unit tests; a trackpad could not be simulated. |
| F9 | P1 | Tab did not move between buttons, only ⌥Tab. | **Fixed.** `tabFocus.ts` moves focus where `tabSkipsButtons` is true. Seen on the 13-inch simulator: Tab walks Home's column with the focus ring and tooltip. |
| F16 | P2 | Long-press select gave no feedback; there were no context menus. | **Fixed.** A haptic tick on a long press (`selectionFeedback`), and a secondary click on an element opens a menu of the selection's actions. The menu was seen in Chromium; haptics need a device. |
| F21 | P2 | Tooltip chords differed from the menu's; Fit and Delete were not in the menu. | **Fixed.** View gains Fit to Screen (⇧1), Arrange gains Delete; ⌘0 is the same reset as 1:1; the pill's tooltips take their chords from the menu on iPadOS. ⇧1 and ⌫ seen on the 13-inch simulator. No in-app shortcut sheet was added: holding ⌘ lists the menu's commands. |

### (c) Layout and safe areas

| ID | P | What | Status |
|---|---|---|---|
| F4 | P1 | The Library's header was drawn under the status bar. | **Fixed.** `safe-pt` on a wrapper. Seen on the 11-inch simulator. |
| F5 | P1 | The selection and process bars covered the view pill in a narrow window. | **Fixed.** `ActionBar` moves beside or above the pill. Seen on both simulators and in Chromium at four sizes. |
| F13 | P2 | Opening Problems upright pushed the diagram off screen and closing did not bring it back. | **Fixed.** The camera pulls back to fit beside the panel, and closing restores where it was. Seen on the 11-inch simulator. |
| F22 | P2 | On an 11-inch iPad in landscape the toolbar ran into the view pill. | **Fixed.** The strip overflows into a More menu. Seen in Chromium at 1194×834 under a coarse pointer, and at 1280×560 under a fine one. |

Also fixed along the way: F23 (chips cut mid-word — the bars were held to half
the window's width), F24 (keycaps on a tablet with no keyboard), F27 (a
focus tooltip covering the next row on Home), and F28 (the Groups empty state
says "choose Save Group", which under a finger is now a labelled button on
the selection bar rather than an unlabelled disc).

Fixed afterwards (2026-12-04), from the user's own report on the Library's bar:
New Type was 44px tall beside 28px fields under a finger, and the filter sat
over the inspector column rather than the table it filters. The table and the
inspector now each head their own bar — the filter and grouping over the
table, New Type over the inspector — with one control height per bar (28px,
or 40px under a finger). That also closed F15 (the kind tabs give way to a
picker instead of wrapping) and the Library's part of F32 (the filter's text
is 16px under a finger).

Fixed afterwards (2026-12-05): F17. Settings lists Updates only where the app
updates itself, so iPadOS and the web have no such section — the App Store
updates the iPad. Covered by a unit test; not seen on a device.

### Open

| ID | P | What |
|---|---|---|
| F7 | P1 | The toolbar is icon-only and a finger never sees a label. |
| F10 | P1 | The Problems panel's fix and go-to buttons are 24px, 2px apart, and shown only on the active row. |
| F11 | P2 | Connection popover rows are 24pt; a tap on a wire deletes the connection at once; "Click its wire". |
| F12 | P2 | The inspector's chip crosses are 12px and its "+" buttons 35×30pt. |
| F14 | P2 | On an 11-inch iPad the diagram opens at 100% with its first element under the toolbar. |
| F18 | P2 | Leaving with unsaved changes uses `window.confirm`. |
| F19 | P2 | The recovery snapshot survives "Leave anyway". |
| F20 | P2 | Previewing a problem expands a collapsed group for good, with an undo entry and no dirty mark. |
| F25 | P3 | The Library inspector's footer sits in the home-indicator zone. |
| F26 | P3 | 15px checkboxes in the process bar and Settings. |
| F29 | P3 | A Recent tile cannot be removed or shared on iPadOS. |
| F30 | P3 | The connection route preview is hover-only. |
| F31 | P2 | In the Library's type tables only the name text is the row's button. |
| F32 | P2 | Text inputs are 10–14px, which iOS zooms on focus unless `user-scalable=no` holds; the zoom field is 21×16. *Partly:* the Library's filter is fixed. |
| F33 | P2 | Settings, the Library, and the insides of modals and popovers do not grow under a coarse pointer. |
| F34 | P2 | The Library's dimmed zero-count kind tabs measure 2.7:1. |
| F35 | P3 | Settings › Diagram Style has 11px body copy on ~100-character lines. |
| F36 | P3 | 13px is used across the Library and is not on `DESIGN.md`'s type ramp. |

## Questions left open

1. iPadOS windowed mode puts window controls at the top left, where the
   document chip and the Library's title are.
2. Whether a reviewer in a meeting wants a read-only "present" posture: Pan,
   tap to inspect, nothing destructive on screen.
3. Whether the add menu and the connection popover should dock on touch, as
   the inspector does.
