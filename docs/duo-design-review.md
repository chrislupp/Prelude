# iPhone Duo design review — December 2026

A critique of Prelude on the iPhone Duo's outer screen (466 × 678 pt, with the
system's vertical bar down the trailing edge), made on 2026-12-04 with the
[impeccable](https://github.com/pbakaus/impeccable) skill's `critique` command.
This file is the working record: each finding keeps its ID, and its **Status**
is updated as fixes land. The iPad's review is in
[`ipad-design-review.md`](./ipad-design-review.md) and the desktop's in
[`design-review.md`](./design-review.md).

## What was decided

Two builds were reviewed: `develop` (the Ink & Paper React design, which had no
layout for the Duo: 18/40) and `feature/iphone-duo` (the native UIKit design
made for it: 17/40).

Decisions (owner, 2026-12-04):

- **The Duo is its own class of device.** iPhone and iPhone Duo use the native
  presentation and follow Apple's guidance for the Duo: content edge to edge,
  system-style controls in the vertical bar. Ink & Paper's material rules
  (opaque plates, ink columns) are for the desktop and the iPad and are not
  applied to the phone. An ink column in the Duo's bar was proposed and rejected.
- **The native work was merged, not rebuilt.** `feature/iphone-duo` was merged
  into `develop` on `feature/iphone-duo-native`. Native presentation mounts on
  the phone idiom only; the desktop, the web build, and the iPad keep the React
  presentation unchanged.
- **The editor's bar is headed by Home, Save, More.** Undo and Redo are in More
  on the Duo.
- Behaviour settled on `develop` applies on the phone too: a tap selects, a
  second tap opens, a long press toggles the multi-selection; no instruction
  text in the editor; bars never wrap.

Apple's guidance was read from the tech talks *Raise the bar with iPhone Duo*
and *Prepare your app for iPhone Duo*; the Human Interface Guidelines page for
the Duo could not be read. Its points that shaped this work: the top of the
vertical bar is for the way back, then prominent actions; items overflow from
the least important, and badged and frequent items stay; control placement is
consistent between screens; content may run behind the bar while interactive
controls stay in the safe area.

## How it was run

- Two isolated design reviews (one per build) and one detector-and-measurement
  pass, each on its own Duo simulator. The web view was driven by script and
  hardware key events; native controls cannot be tapped in the simulator, so
  their commands were replayed through the bridge.
- **What the evidence is not.** The inner display and rotation cannot be shown
  by the simulator. No real finger, pinch, or on-screen keyboard was exercised.
  Buttons of system alerts and menus could not be pressed; their outcomes are
  covered by unit tests. A simulator is not a device.

## Findings on the native design

IDs are those of the review of `feature/iphone-duo` (N1–N68). **Status** is
*Fixed* (with how it was checked), *Open*, or *Not a defect*.

### Fixed

| ID | P | What | Status |
|---|---|---|---|
| N1 | P1 | A diagram opened at 100% centred, its first element off screen. | **Fixed.** On the phone it opens anchored on its first element, at 100% if it fits and never below 70%. Seen on the simulator; desktop and iPad keep the centred camera (tested). |
| N3 | P2 | Fit ignored the Views panel. | **Fixed.** The panel and the safe areas count as covered. Seen on the simulator. |
| N5, N17 | P1 | A 52 pt gap pushed Edit processes into More, where the current tool could not be seen. | **Fixed.** A fixed 8 pt gap; all four tools fit under Home, Save, More. Overflow order is tested and never takes the current tool or a badged Problems. Landscape is computed, not seen. |
| N9 | P2 | The current tool was a faint grey lens. | **Fixed.** The theme's solid accent. Seen in light and dark. |
| N18, N23 | P1 | A tap opened the form; selecting was a hidden long press; corner discs overlapped. | **Fixed** by the merge: develop's touch model. Seen on the simulator. |
| N19 | P1 | The selection bar had no Edit or Delete. | **Fixed.** Seen on the simulator; a selection of several deletes as one undo step. |
| N20–N22, N35 | P1 | The selection and process bars wrapped to two rows and clipped chips. | **Fixed.** One row: a name or a count, the primary action first, Delete in red, the rest in a ⋯ menu. Seen on the simulator. |
| N25–N30 | P1 | The element form was a black slab over the diagram, with Cancel on top, Save below the fold, ports as red buttons, and no Escape. | **Fixed.** A system sheet at half height with Cancel and Save in its bar, list rows, menu rows, Escape and ⌘Return. The edited element glides into view above the sheet. Seen on the simulator; pulling to full height is covered by tests only. |
| N32 | P1 | Deleting a group asked in a broken table. | **Fixed.** A system alert: Ungroup, Delete All, Cancel. Shown on the simulator; buttons not pressed. |
| N33, N34 | P2 | Standing instruction text. | **Fixed.** Removed; kept as accessibility hints. |
| N36 | P1 | Primary buttons were white on light blue, 1.63:1. | **Fixed.** The accent's own ink; 4.51:1 at worst across six palettes, computed. |
| N40 | P1 | Leaving with unsaved changes used `window.confirm`, with no Save. | **Fixed.** A system alert with Save, Discard Changes, Cancel on the phone; Save leaves only once saved. Decision logic is unit-tested; buttons not pressed. |
| N43 | P1 | Nothing marked New as Home's primary action. | **Fixed.** The system's prominent style. Seen on the simulator. |
| N44–N47 | P2 | Home's headings, recovery row, and file extensions. | **Fixed.** Seen on the simulator. |
| N48, N49 | P1 | Five ways back; Library's and Types' own top bars were cut by the display's corner. | **Fixed.** Back is the first control in the bar on Settings, Library, and Element Types. Seen on the simulator. |
| N50 | P1 | Native chrome followed the system's appearance, not the app's. | **Fixed.** Applied at the window. All four combinations seen on the simulator. |
| N58 | P2 | Validation shown before typing. | **Fixed** in the editing forms, and in both new-type forms: a draft says what is wrong once it has been edited. Seen on the iPhone simulator. |
| N61–N64, N66 | P2 | Library and Types rows and empty states. | **Fixed.** Seen on the simulator. |
| N65 | P2 | Library and Element Types used the system's background, not the theme's page color. | **Fixed.** The page color behind, the surface color on rows, as Settings has. Seen on the iPhone simulator, dark theme only. |
| N69 | P0 | iPhone without a strip, upright: the zoom bar fills the foot, so the selection and process bars went across the top, over the first element a diagram opens on, hiding what was just selected. | **Fixed.** The bar stands at the foot: centered where that clears the zoom bar, beside it where there is room (a phone on its side, where the row keeps to that room), otherwise on top of it. An element the arriving bar would cover glides clear at the same zoom. Seen on the iPhone simulator upright and on its side; tested in Swift and in the page's tests. On the Duo the bar was already at the foot; the glide applies there too but was not seen. |
| N70 | P1 | iPhone on its side: Export fitted the page into the 88 pt above its panel, cut by the screen's top, with the canvas beside the panel empty. | **Fixed.** Where more room is left beside the panel than above it, the panel counts against its side. Seen on the iPhone simulator; tested in Swift. |
| N71 | P1 | A tap on an element's edge opened its form: the press landed on the canvas and WebKit gave the click to the element, which then read as a mouse's. | **Fixed.** The last pointer anywhere answers for a handle that saw no press. Seen on the iPhone simulator; tested. |
| N72 | P2 | Export's size and font fields, and the Library form's name field, drew as solid black boxes in the dark theme. | **Fixed.** A fill, as the neighbouring fields have. Seen on the iPhone simulator. |

### Not a defect on this device

N4 (the diagram runs behind the bar's glass), N51 and the review's "Conflicts
with Ink & Paper" list: these measured the phone against the desktop's material
rules, which do not apply to it.

### Open

| ID | P | What |
|---|---|---|
| N2 | P1 | Fit shows the whole model at about 43%, with 5–6 pt labels. Fit is a true fit; a readable overview (stepping along the diagonal, or the spy glyph as a navigator) is undecided. |
| N6 | P1 | Undo and Redo are two taps away, in More. Kept: the owner chose Home, Save, More. |
| N7, N8 | P2 | Export is a mode that lives only in More, among unrelated rows. |
| N10 | P2 | Two house glyphs (leave; reset the camera), and one grid glyph for both Library and Element Types. Partly: Home is now a house with the coupling ring for a door, on every device, so the two houses differ; the camera's is still a house. The desktop's "1:1" does not fit there: the phone's home camera can be 70%. |
| N11 | P1 | The editor does not name the open document. |
| N12 | P2 | The zoom percentage is behind the Views button. |
| N14 | P2 | A saved view's Update, Rename, and Delete are three small touching buttons; Delete is one tap. |
| N37 | P1 | In Export the diagram can run past the page's edge on entry. The dark-marks-on-white part no longer occurs. |
| N38, N39 | P2 | Export hides the camera controls; its size fields are unlabelled. |
| N41, N42 | P2 | In Problems the "Fix:" sentence reads as a link but the target is a small wrench. |
| N52–N57, N59 | P2 | Settings: repeated headings, a long Diagram Style scroll, sheets that run under the bar. Partly: Settings now has one large title. |
| N60 | P1 | A type has three different forms (element form, new type, Library type). The element form is rebuilt; the other two are not. |
| N67, N68 | P2 | No help reachable by touch; shortcuts are never shown on native controls. |

Also open, from the merge:

- **iCloud shelves on the phone's Home.** The native shelf carries recents and
  recovery only. A cloud diagram already in Recent opens.
- **Provenance and versions on the phone.** The native type and element forms
  neither show nor edit them; an edit there keeps what it cannot see.
- **A process draft's last step** can sit partly under the process bar. The first
  step is moved clear when the bar arrives (N69); a later step tapped beside the
  bar, in its row, is not.
- **The insertion panel** (the list a canvas "+" opens) is still a dark table
  with Cancel as a row and "builtin · driver" as its subtitles. Seen on the
  iPhone simulator; not rebuilt.
- **A regular iPhone** (no strip) was walked through on the simulator in
  December 2026, upright and on its side. Fit there shows the specimen at 35%
  (N2), and in Export the rail changes to Home, Undo, Redo, Save, More over the
  tools.

## Questions left open

1. Is the outer screen for editing, or for reading with editing on unfold?
2. What the inner display and landscape really look like: nothing here has been
   seen on a device.
3. Whether the editor should name the open document, and where (N11).
