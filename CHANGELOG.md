# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Features

- Groups can now be saved and reused across diagrams. Select a group or partition in the editor and its boundary carries a bookmark button beside the delete one; the selection bar offers the same thing, as does ⌥⌘G — Ctrl+Alt+G on Windows and Linux. The dialog draws the group it is about to save, names it, and takes an optional description. Saved groups belong to you rather than to a diagram: they live beside your element types in the app-data store, so a group saved out of one diagram is there for every other one.
- A saved group is placed from the same "+" that places an element, under a Groups heading beneath the element types, and it arrives whole — members, the connections between them, nesting, and the element types those members are linked to. Ids are renumbered around whatever the diagram already uses, so placing the same group twice gives two independent copies rather than a collision, and a type the diagram already has is reused instead of copied in a second time. The whole placement is one undo. Connections that crossed the group's boundary are not saved, since they name elements the next diagram will not have; the dialog says how many before you commit, and the variables stay on the elements so they can be rewired once placed.
- The Library screen now holds both halves of what you have saved: Element Types as before, and Groups. Each saved group is shown as the diagram draws it, with its contents listed beside a larger drawing, where it can be renamed, described, or deleted. New Type has moved from the screen's header to the top of the list it adds to.

### Bug Fixes

- The Home view button now restores the whole diagram, not just the zoom. It expands every collapsed group and partition and glides back to the 100%, centered framing the diagram opens with; before, it only reset the zoom to 100% about the current center, leaving anything collapsed still collapsed and the diagram wherever it had been panned. Like collapsing a group, it can be undone and does not mark the diagram as changed.
- A saved view now keeps track of a group or partition whose id is changed. Views record which containers they collapse by id, so a renamed container used to be forgotten and would come back expanded when the view was applied.

### Documentation & Infrastructure

- Updated the dependencies carrying published advisories: `@xmldom/xmldom` to 0.8.15, and the `fast-uri` and `js-yaml` override pins to 3.1.6 and 4.3.2. Together they clear fifteen advisories reached through `electron-builder`, `electron-updater`, and the Capacitor CLI.
- Upgraded Vitest to 4, which clears the remaining advisory. Vitest 4 moved the pool options to the top level, so `poolOptions.forks.execArgv` — which passes `--no-experimental-webstorage` on Node 25 and above — became a key Vitest accepts and ignores. Without that flag Node's own `localStorage` global shadows the one Vitest copies in from jsdom, leaving it undefined and failing every test that reads it; the option is now spelled the way Vitest 4 reads it.
- Each platform ships one build. The Linux `.deb` is gone: the AppImage is the only Linux build that can update itself in place, and maintaining a second package meant paying for a second artifact on every release. The macOS zip stays, but it is not a download and nothing links it — electron-updater installs macOS updates from a zip and never from a disk image, so removing it would turn off auto-update on macOS.
- macOS builds are now Apple silicon only, rather than universal binaries carrying an Intel slice as well. The disk image and update archive are named `-arm64` in place of `-universal`, and the release job fails if the packaged app reports any architecture other than `arm64`.

  **An Intel Mac cannot run this build**, and Rosetta does not help — it translates Intel code for Apple silicon, not the reverse. An Intel install of 0.6.0 or earlier will be offered this release by the updater and should not take it; stay on 0.6.0.

- The repository moved from `chrislupp/Catinaccio` to `chrislupp/Prelude`, matching the application's name. The update feed, the release-notes link, and the changelog's release links all name the new repository. GitHub redirects the old URLs, so an already-installed copy keeps updating.
- Added a public website under `website/`: a landing page that offers the right installer for the visitor's platform, and a documentation section covering installation, a quick start, elements, connections, processes, the element-type library, diagram styles, exporting, the diagram file format, and the keyboard shortcuts. Download links are built from the app's version at deploy time and refreshed from the GitHub releases API on load, so they keep working when the API is unreachable.
- The landing page now leads with screenshots of the running app — the connection panel wiring a driver to a discipline, and the export frame sized to a 9 × 5.5 inch figure — each in a window of its own. Headings are set in DM Sans to follow the wordmark.
- The landing page is the hero and the export section. The sections that followed them restated the product without adding anything to it and are gone, along with the `mdo-n2` and `d3` dependencies the site had only for them.
- The page offers one build: the one for the machine asking for it, with "Other platforms" going to the release page, which carries every file and every older version. It no longer lists installers a visitor cannot use.
- Added `.github/workflows/pages.yml`, which builds the website on pull requests and publishes it to GitHub Pages on pushes to `main`. A release commit landing on `main` republishes the site, which is what moves the download links to the new version.

## [0.6.0] - 2026-08-22

### Features

- Recent diagrams are now shown as tiles carrying a picture of the diagram itself, rather than as a list of filenames. Each tile draws the diagram as it would appear once opened — the same element colors, group boundaries, and name tabs, following the app's theme and diagram style — so the shelf can be read at a glance instead of from filenames you have to remember the meaning of. Every diagram small enough is drawn at one shared scale and only larger ones are zoomed out to fit, so the tiles read as a set of drawings rather than a set of unrelated crops. The filename sits under the picture with the tail of its folder beneath it, both always on show, since a path that only appears on hover is a path a touchscreen never shows at all; the full path remains on the tooltip. The tiles are large enough to be tapped with a finger and respond to a press, and the launch screen now scrolls when the shelf outgrows a short window.
- A recent diagram whose file has gone missing now says so on its tile, and one that cannot be drawn is marked as having no preview. Both were previously indistinguishable from any other entry until you clicked them. Neither is removed for you: a tile that vanished while you were reaching for it would be worse than one that explains itself, so opening the entry remains what drops it.
- The app can now be themed. Settings, under Appearance, offers a set of themes alongside the existing light and dark choice: Prelude's own graphite-and-teal look, which stays the default, and the five themes T3 Code ships — T3 Chat, Grove, Ocean, Ember, and Iris. A theme carries both a light and a dark version, so the two settings are independent: pick the look, then pick when it is light or dark. The theme reaches the editor's workspace as well as its panels, so the area behind the diagram takes the theme's own page color instead of the fixed near-black it used to be. The colors of the elements themselves remain under Diagram Style, and exported figures are unaffected — they carry their own white background, as before.
- The editor's on-canvas controls now follow the theme along with the rest of the app: the add button and its insertion outline, the collapse toggle, the selection highlight, the connection popover, and the process editor's draft lines and numbered badges. These were the last part of the app still painting from fixed colors, so a themed toolbar used to sit above a teal-and-blue canvas whatever theme was chosen. Two consequences under Prelude, whose own colors are otherwise unchanged: the connection and process editing previews were blue and are now the same teal as every other control, and the variable names in the connection popover follow suit. The delete button stays red, because a green one in Grove would read as anything but destructive, and the export preview's page stays white paper on a gray surround.
- Appearance can now follow the system. Alongside Light and Dark there is a System setting, which tracks the operating system's own light and dark switch as it happens. Dark remains the default, so nothing changes unless you ask for it.
- Stripped the launch screen's backdrop to a flat fill in the theme's own page color. It carried a starfield, a radial sky gradient behind that, and a faint N2 motif of rounded boxes and connections in the top corner; all three are gone. The gradient was fixed navy at night and fixed blue-grey by day, which made this the one screen a theme never reached — choosing Grove or Ember restyled the panels and left the sky behind them blue.
- Removed the version and license line from the bottom of the launch screen. The version is still reported in Settings, under Updates.
- Rebuilt the launch screen around what you have already made. New, Open, and Library have moved off the middle of the page into a rail down the left edge, where they are three rows rather than three cards competing for the same attention — New is the only one filled in, since it is the one the screen is really offering, and each row keeps its keyboard shortcut on it. The rest of the page belongs to the recent diagrams, which now start at the top of the pane and lay out three across instead of being squeezed under a centred column. The logo, the Prelude wordmark set five sizes larger than anything near it, and the tagline are gone: the window title bar already carries the app's name, so the rail opens on the first action rather than spending the top of the screen saying what the screen is. Settings has moved from a button floating over the top-right corner to the foot of the rail, where it is named rather than left to a gear icon to explain. Below the tablet width the rail sits above the shelf instead of beside it, and each pane scrolls on its own.
- Gave the recent diagram tiles an outline that reads against the page. A tile's picture is drawn on the app's own background color, so without an outline the only thing marking where one tile ended was the strip of filename beneath it, and a diagram with empty corners appeared to be floating loose on the page. The outline is still quiet — a single hairline, one step clear of the background rather than the half-step it was.
- The launch screen's shortcuts now carry the action modifier: New is ⌘N, Open is ⌘O, and Library is ⌘L, spelled Ctrl+N, Ctrl+O, and Ctrl+L on Windows and Linux. They were previously the bare letters N, O, and L, which is the shape a shortcut takes on a canvas you cannot type into — not on a screen whose whole purpose is to leave for somewhere else. The bare letters no longer do anything, and Shift or Alt held with the chord leaves it alone, so ⌘⇧N stays free. Each chord is now named on the row's tooltip rather than printed on a keycap in the row, since it is something you need to be told once and the keycap had to be read every time the row was; screen readers are told through `aria-keyshortcuts`. In a plain browser tab the chords the browser keeps for itself never reach the page; the rail's buttons remain the way in there.
- The editor can now return to the launch screen from the keyboard, with ⇧⌘H — Ctrl+Shift+H on Windows and Linux. It goes through the same door as the toolbar's Home button, so a diagram with unsaved changes still asks before it is abandoned. Shift is part of the chord because plain ⌘H is the system's Hide on macOS, taken by the application menu before the page is ever told a key was pressed; a shortcut bound there would work on two platforms and appear broken on the third.
- Every keyboard shortcut the app names is now written the way the keyboard in front of you writes it. A Windows or Linux user was shown ⌘Z, ⇧⌘G, and ⌘-click — Mac notation for keys that machine does not have — on the undo, redo, and save tooltips, the selection bar, and the process editor's hints. These now read Ctrl+Z, Ctrl+Shift+G, and Ctrl-click there, and are unchanged on macOS and iPadOS. Named keys follow the same rule, so the process editor offers ⏎ and ⌫ on a Mac and Enter and Backspace elsewhere.
- Settings now sits at the bottom of the launch screen's rail, on the same icon and text axes as the actions above it. It used to hang in the middle of the empty space below them: on neither axis, and short of the bottom edge, so it read as a row that had fallen rather than one that had been placed. Nothing is drawn around it — the empty rail is the separation — and it names its shortcut, ⌘, on the tooltip, the way the actions above it do.
- An empty recent shelf is now drawn as the thing that would fill it: a small N2 matrix with its diagonal laid out and nothing connected yet, next to a line naming the two controls that would change that. It previously showed nothing at all, so a first run put three buttons in the middle of a blank page with no indication that anything was ever going to appear beside them.
- Settings is now a screen of its own rather than a dialog laid over the page behind it, reached from the launch screen's rail, from the editor's toolbar, or with ⌘, from either. Appearance now leads the section list, ahead of Diagram Style, since the app's own colors are the coarser choice and picking a diagram style against the wrong theme means picking it twice. There is no title bar across the top: the rail down the left holds the page's name, the sections, and — above both, under a back arrow — the way out, so no band spans the window repeating what the rail already says. The way out leads back where you came from: the launch screen normally, or the diagram you were editing if that is where you opened it, so a look at the color controls never costs an unsaved diagram. Escape and ⌘, both do the same. The screen is one unbroken sheet in the theme's surface color — white under a light appearance, where it used to be the page's grey with a white rail cut out of it — and the rail is marked off by a hairline rather than by a second shade. The panels sit in a column that starts where the rail ends rather than floating centred in what is left over, and the controls in them are spaced to group by what they belong to — element colors beside the colors of the marks between them, line sizes beside text and shape — instead of running as one undifferentiated list.
- Diagram styles are now chosen from pictures rather than from a dropdown of names. Each style is a card drawing the same specimen diagram in that style, so what "Ink & Paper" or "Vivid" actually looks like is visible before it is applied, and a style you saved yourself is recognisable without remembering what you named it. Above them sits a large preview of the style in force — as tall as the window can spare, since height rather than width is what sizes the drawing — which stays in view as you scroll through the color and line controls beneath it, so an edit can be judged as it is made. The specimen carries all seven element types, both an open and a collapsed container, feedback coupling above the diagonal, and a process line, so nothing that can be set here is left with nothing on screen carrying it. The previews follow the appearance, drawn the way the canvas in front of you would draw them — including the dark canvas's lifting of element colors — so a style cannot look one way in the picker and another in the editor. Under a light appearance they sit on white rather than on the canvas's pale grey, since white is the surface a diagram style is designed against: the element colors are tuned for it and exports carry it. Deleting one of your own styles is now offered on its card instead of only on the one currently applied.
- Colors are now set in a proper picker rather than by typing into a row of the table. Every color in the diagram-style table opens a dialog with a saturation and brightness square under a hue slider, the color you started from beside the one you are choosing with its hex code alongside them, and the color's RGB channels and CMYK ink percentages below — type into any of them and the rest follow. The diagram and the style preview update as you drag, and Cancel, Escape, or a click outside put back the color you opened with, so trying something costs nothing. The table itself now shows only the hex, which is the notation you read one off and paste one into; RGB and HSL used to sit in every row and made a column of eleven colors into a wall of numbers.
- The built-in diagram styles now carry their own box geometry rather than inheriting the layout's, so a style is a shape as well as a set of colors: Prelude Classic is roomier than the stock layout, Ink & Paper is a hairline box with squared-off corners and the widest margin around its label, and Vivid is a heavier stroke on a much rounder corner. The stock geometry left 8px between a label and the edge of its box, which reads as crowded at any real diagram size — and because every box sits on the diagonal, box size is also what decides how far apart the whole diagram is spread. A style you had applied and never edited picks the new geometry up on next launch, since an unedited built-in means whatever that template currently says; an edited one is left exactly as you left it.
- Diagram Style now sets how big an element box is, under Element boxes: a minimum and a maximum width, and the padding around a label inside the box. The padding is the total added, so half of it lands on each side. A box is its label plus that padding, held between the two widths, and every box sits on the diagram's diagonal — so these are what decide whether a diagram reads as crowded, and until now they were fixed at the values the layout shipped with. The two widths bound each other, since a maximum below the minimum is not a narrower box but a contradiction for the layout to resolve on its own. Corner radius and stroke width move here from Text & shape, which is now just Text.

### Bug Fixes

- Corner radius now reaches the diagram. It has been settable since diagram styles were introduced and has never done anything: mdo-n2 fixes an element's radius when the element is constructed, from the library's own default style rather than from the diagram's, and only width and height are recomputed against the real style during layout — so every box was drawn at the stock radius whatever the style said. The radius is now applied after the draw, alongside the other styling the app layers on top. Drivers and solvers are left alone, since the layout sets their radius from their own height to make the pill that identifies them.

- Animations on the launch screen and the toolbar flyouts are now suppressed for anyone who has asked their system to reduce motion. They were unconditional, so the staggered entrance played regardless of the setting.
- Fixed unreadable text in the connection editor. Four places named colors the palette does not define — a `chrome-500` and an `accent-200`, neither of which is a step on the ramp — and a color that is not defined produces no styling at all, so the text fell back to the document default of black and disappeared against the dark panel. It affected the variable name you have just armed for wiring, the "No inputs."/"No outputs." lines, and the outline of an unconnected port. The document now inherits primary text rather than black, so a mistake of this kind is legible instead of invisible, and the test suite fails on a reference the ramp cannot answer.
- Lightened the muted label color in dark mode, which was too dark to read. It sat at 3.2:1 against a panel and 2.9:1 against a hover row, under the 4.5:1 the accessibility guidelines ask for and below even the 3:1 floor meant for large text — and it is the color the app's smallest type is set in, the 10-point section headings and hint lines. It now measures at least 4.5:1 against both the page and the panels in every theme and both appearances, and stays a distinct step below secondary text. Light mode already passed and is unchanged apart from T3 Chat, whose muted text is slightly deepened for the same reason.
- The element library and the Element Types screen no longer treat a modifier combo as their single-key shortcut. Both bound a bare N to "new type" without checking for a modifier, so ⌘N — the launch screen's New Diagram — opened a draft type on those screens instead, and any Cmd or Ctrl chord ending in N did the same. The editor page already guarded against this.
- Clicking a recent diagram that is no longer there now removes it from the list instead of leaving it to fail again. A file that has been renamed, moved, or deleted cannot be recovered by clicking it a second time, so the entry disappears as the reason is given. An entry that opens but turns out not to hold a valid diagram is kept, since the file itself is still where you left it.
- Opening a recent diagram no longer asks you to confirm it first. The list only ever contains files you have already chosen, so the extra dialog stood between you and the file you had just clicked without telling you anything you did not already know.
- Replaced the system alerts on the launch screen with a dialog that says what went wrong in the app's own terms. A file that is not a diagram, one that is not valid JSON, and one that is over the import limit are now distinguished, and the underlying technical message is kept alongside rather than made the headline.

### Documentation & Infrastructure

- The Windows installer now asks where to install, the way the rest of Windows does. It was electron-builder's one-click default: a single screen with a progress bar that chose `%LOCALAPPDATA%\Programs\Prelude` for you, installed for the current user, and launched the app — no directory page, no way to put it on another drive, and no indication that it had made either choice on your behalf. It is now the assisted installer, which offers the choice between installing for everyone on the machine and for you alone, then the install directory, with the same defaults as before preselected — so a user who clicks through the pages gets exactly what the old installer did silently. Choosing an all-users install asks for elevation; because the Windows build ships unsigned on purpose, that prompt names an unknown publisher. Updates are unaffected: electron-updater runs the installer silently and it installs over the location already recorded for the app, wherever it was put.

- Keyboard shortcuts are now matched and named in one module, `src/utils/shortcuts.ts`, rather than spelled out at each call site. Chords are compared with the modifiers not asked for required to be absent, which is what keeps ⌘H and ⇧⌘H apart, and labels are derived per platform rather than written into the markup. The repository guidance records both, along with the rule that a new chord be checked against the application menu first — a menu accelerator is consumed before the renderer is told a key was pressed.
- Covered the modifier-click multi-selection in the editor, which had no test on the mouse path — only the long press that stands in for it on a tablet. Both modifiers are exercised, so the gesture cannot quietly become Mac-only.
- Added safe-area padding utilities for panes that own a screen edge. The existing safe-area helpers are margins, which pull a pane away from the edge and leave a strip of bare shell beside it — fine for a control floating near a corner, wrong for a full-height sidebar, whose background should run to the edge while its contents clear the notch.
- Gave the test suite a timeout the Windows continuous integration runner can meet. The first test in a file that renders a diagram containing an element pays for loading the native canvas the text measurement runs on, which is negligible on a developer machine but has taken as long as eighteen seconds on that runner — over the five-second default, failing two tests that are otherwise among the fastest in the suite.
- Diagram thumbnails can now be asked to draw a container boundary style other than the applied one, and to crop tight to the drawing rather than frame it against the shelf's shared scale. Both are what a lone preview of an unapplied style needs; the recent-files shelf is unchanged.
- Color parsing and conversion moved out of the diagram-style panel into `src/utils/color.ts`, which now also converts to and from HSV and CMYK. The CMYK figures are the plain arithmetic conversion with no profile behind them, and are documented as a way to state a color rather than a promise about ink: whole-percent inks cannot address every 8-bit color, so the hex stays the value of record and the inks are derived for display.

## [0.5.0] - 2026-08-18

### Features

- Element types can now be used straight from the add-element menu on the diagram. The menu lists your saved types and the built-in ones alongside the types the diagram already defines, so placing an optimizer no longer means visiting the Element Types screen first to copy it across. Choosing a library type adds it to the diagram behind the scenes, as part of the same step that places the element — and as a single undo. Placing the same type again links to the copy already there rather than accumulating near-duplicates, and a type you have edited in this diagram keeps your edits.
- Choosing a type from the add-element menu now places the element immediately, without stopping at a form. The element takes the type's name and its ports, since the type already answers everything the form used to ask. Every element of a type carries that type's name, so the id is what tells them apart: it is numbered from the name, starting at one — `doe_1`, `doe_2`, and so on. Anything you want to change afterwards — the name, the id, where it sits — is a click on the element away. Adding a custom element still opens the form, because there is nothing to default from.
- Unified how driver and solver couplings are made with the rest of the diagram. They were set apart, by clicking the driver itself and ticking variables off a list of every element in the diagram at once; they are now made from the matrix cell, exactly like any other connection — the cell that crosses the driver's row with an element's column drives that element, and the cell that crosses its column feeds back into it. Because a driver couples by variable name rather than pairing an output to an input, only the other element's candidates are listed, and one click on a variable couples or releases it.
- Clicking a cell now always opens the connection popover, including where the two elements leave only one possible pairing. That case used to wire itself and close, which made the same click do two different things depending on how many variables happened to be declared, and left the connection you had just made unexplained. It now takes one more click and shows you what was wired.
- Simplified the Element Types screen to the types this diagram actually uses. It previously showed the library in a second column purely so types could be shuttled into the diagram before use, which is now unnecessary. Editing a type, saving one up to the library, and removing one all work as before, and the type filter and name search now narrow that single list. The library itself is still managed on the Element Library screen.

### Documentation & Infrastructure

- Stopped continuous integration building the same commit twice. A pull request opened from a branch that is also built on push — `develop` into `main`, which is how every release is made — matched both triggers, and the two runs were grouped separately, so neither replaced the other. They now share a group keyed on the branch, leaving the pull request's run, which covers Windows as well.

## [0.4.0] - 2026-08-14

### Features

- Added an iPadOS application shell built with Capacitor, alongside a web build target for the existing renderer. `bun run build:web` produces the bundle the shell loads, and `bun run sync:ios` copies it into the generated Xcode project in `ios/`. The shell declares itself an editor for JSON diagrams so Prelude can open them from Files, exposes its documents for file sharing, and reserves the safe-area insets so the diagram can run edge to edge without the chrome sliding under the rounded corners or home indicator. The web bundle ships a tighter Content Security Policy than the desktop app, dropping the local websocket entries that only the desktop dev server needs. Building it requires a full Xcode installation.
- Added file storage for the iPadOS app. Element types, diagram styles, and the recent-files list are kept in the app's own document store, where they survive a restart and are reachable from Files. Because everything stays inside that store, a remembered file still opens on the next launch without the app having to ask for access again.
- Added opening and saving diagrams on iPadOS through the system file browser, so diagrams can live anywhere you have access to — iCloud Drive, a connected drive, or another app's folder — rather than only inside Prelude's own. A file opened from elsewhere stays remembered: it reappears under Recent and saving writes straight back to it, without asking again.
- Made the on-canvas controls reachable by touch. The "+" between elements and the per-element corner buttons were revealed by pointer movement, which a touch screen never reports, so on a tablet they could not be reached at all; a tap now reveals the same control in the same place, while a drag past a small threshold is still treated as a pan. Mouse input is untouched, so hovering on a desktop behaves exactly as before, and an iPad with a trackpad still gets true hover.
- Added Cmd+Plus, Cmd+Minus, and Cmd+0 as zoom in, zoom out, and reset on the diagram, alongside the existing Shift variants.

- Added a long press as the touch equivalent of Cmd-clicking an element, so a selection can be built for grouping without a keyboard or trackpad attached. A brief tap still opens the element editor, and a slow click with a mouse or trackpad is untouched.
- Enlarged the diagram toolbar's buttons and spacing on touch devices, where the previous size was below the comfortable minimum for a fingertip.
### Bug Fixes

- Moved saved element types, diagram styles, and the recent-files list on iPadOS into the app's protected storage. They previously sat in a hidden folder among your documents, where file sharing could expose them: a single deletion in Files would have taken the entire type library with it, and the folder being hidden meant the loss would not have been obvious until the types were missing. They are now kept where the Files app cannot reach them, and are still included in a device backup. Anything saved by an earlier version moves across by itself the first time you launch. Your diagrams are unaffected and stay where you put them.
- Fixed the iPadOS app scrolling as a page instead of filling the screen. Every screen is sized to the viewport and clears the status bar and home indicator itself, but the app shell reserved that same space a second time, leaving the layout 52 points taller than the window it had to fit. The result was a scroll bar down the side of an app that has nothing to scroll, and chrome that drifted away from the edges it is anchored to when the page was dragged.
- Fixed pinching on an iPad trackpad not zooming the diagram. Pinching on the screen worked, but the same gesture on a Magic Keyboard trackpad did nothing, because iPadOS reports it only to the app and never to the content inside it. The two gestures now behave the same, and both leave the toolbar and controls at their own size instead of scaling the whole interface.
- Fixed the on-screen controls overlapping the status bar and home indicator on iPadOS. The diagram is meant to run edge to edge, but the settings button, toolbar, view controls, selection bar, and export panel were anchored to the screen edge with nothing reserved for the hardware that occupies it, so the settings button sat underneath the clock and battery.
- Fixed hover styling sticking on touch devices. Hover effects were applied unconditionally, so on a tablet the first tap left a control looking hovered until you tapped elsewhere, making a hover hint read as a selection. They now apply only where the pointer can actually hover.
- Fixed popovers and menus not closing when you tapped outside them on a touch device, which left the element menu, the connection popover, and the driver connections panel stuck open.
- Corrected the launch screen footer, which advertised a hardcoded `v0.1.0` regardless of the running build. It now reports the actual application version alongside the license.

### Documentation & Infrastructure

- Added a Windows installer to the release pipeline. Every release now publishes a 64-bit Windows installer alongside the macOS and Linux downloads, together with the feed the application reads to update itself, so Windows installations receive new versions the same way the other platforms do. The installer is not code signed, so Windows SmartScreen warns before the first run until the download builds a reputation; the code-signing requirement remains enforced for macOS.
- Added a Windows job to continuous integration, run on pull requests only. It builds, tests, and packages the application on Windows, so a break that only shows up there is caught while it can still be fixed on a branch, rather than during a release that has already been tagged.
- Pinned patched releases of `brace-expansion`, `dompurify`, `fast-uri`, `js-yaml`, `nanoid`, `postcss`, and `undici`, clearing fourteen advisories reported against transitive dependencies. All but `dompurify` and `js-yaml` are build tooling that never reaches a shipped application; each pin stays within the version range its dependent already asked for, so no dependency was moved across a major version.
- Pinned `uuid` to a patched release. The iPadOS tooling pulled an old copy in through the Capacitor CLI, which carried a moderate advisory (GHSA-w5hq-g745-h8pq). It is build tooling only and never reached a shipped application.
- Relicensed Prelude under the Apache License, Version 2.0. The `LICENSE` file now carries the Apache-2.0 text, a `NOTICE` file records attribution, and every first-party source file carries an SPDX header.
- Moved host detection behind a platform bridge in `src/platform/`, so the renderer asks what the host can do rather than whether it is Electron. `src/utils/desktop.ts` remains the renderer's only door to native capability; behind it, `hasFileStorage()` and `canAutoUpdate()` replace the former `isElectron()` checks. File operations on a host without storage now reject instead of resolving to an empty value, so a missing guard cannot silently discard a save.

## [0.3.0] - 2026-08-02

### Features

- Added automatic update checking and in-app installation. Prelude checks for a new release shortly after launch and whenever you pick "Check for Updates…" from the application menu, then shows a dismissible notice with the release notes. Nothing is downloaded or installed without your say-so: you choose Download, watch the progress, and then either restart immediately or leave it to install the next time you quit. If a diagram has unsaved changes, restarting asks before discarding them.
- Added an Updates section to Settings showing the running version, a "Check now" action, and two saved preferences: whether Prelude checks for updates automatically, and whether it offers prerelease builds. Where automatic updates do not apply — an unpackaged build, or a Linux `.deb` install managed by your package manager — the section explains why and links to the releases page instead.
- Added an application menu with the standard File, Edit, View, Window, and Help entries, hosting "Check for Updates…" and a Release Notes link.
- Added an Element Library screen, reachable from the launch screen with the new Library action or the `L` key, for viewing and editing your saved element types without opening a diagram. It uses the same two columns as the Element Types screen: the catalog on the left, and an editor for the selected type on the right. Edits stay a draft until you press Save, with an unsaved marker and a prompt before anything would discard them; built-in types are shown read-only and can be duplicated into an editable copy.
- Rebuilt the Element Types page as two side-by-side columns that scroll independently: an Available catalog on the left, merging your saved types with the built-ins, and the types this diagram defines on the right. An arrow on the card's edge moves a type between them — right to add it to the diagram, left to remove it. Cards are a uniform size showing the name, type, and first few ports; clicking one opens a detail view with the complete input and output lists and every action for that type. Adding puts a copy in the right column, where it is scrolled into view and briefly highlighted; the source card stays put, marked "In diagram", so you can add another copy. Element type tabs (All, Explicit, Implicit, Solver, Driver, Datablock) and a name filter narrow the left column only.
- Added built-in element types that ship with Prelude and need no setup, starting with the DOE, Genetic Algorithm, IPOPT, Particle Swarm, SLSQP, SNOPT, and UNO drivers. They sit alongside your saved types in the element catalog, tagged read-only, and Duplicate copies one into your own library where you can edit it.

### Bug Fixes

- Distinguished pointer navigation so physical mouse wheels zoom, two-finger touchpad scrolling pans in either axis, and touchpad pinch continues to zoom.
- Fixed trusted merged-release builds to perform macOS code signing, disabled electron-builder's implicit CI publishing, and added recovery for existing release tags.
- Removed the conflicting Vitest dependency override so npm installs complete successfully.

### Security

- Updated React Router to 8.3.0 and pinned `brace-expansion` to 5.0.8, clearing two high-severity advisories: a CSRF bypass in React Router's RSC mode, which Prelude does not use, and a denial of service in `brace-expansion` reached through electron-builder's packaging tools. React Router 8 ships only as `react-router`, so the `react-router-dom` wrapper is dropped; `react` and `react-dom` now require 19.2.7 or later, which React Router 8 depends on.

### Documentation & Infrastructure

- Corrected the release recovery guidance in `CLAUDE.md`. Manually dispatching the workflow only recovers transient build failures; because every build job checks out the release tag, a failure caused by the tagged tree itself rebuilds identically and has to be fixed by removing the unpublished tag and release commit and re-running the release PR. Also updated the pipeline description, which still claimed releases carry only a macOS DMG.
- Added the package author, description, and license identifier to `package.json`. The Linux `.deb` target requires a maintainer address and failed the release build without one; the packaged `.deb` now also reports its description and license instead of leaving them blank.
- Added `electron-updater` as a runtime dependency and an explicit GitHub publish configuration for the update feed. Update checks fail quietly while the repository is private and begin working once its releases are public.
- Added a universal macOS `zip` target alongside the DMG, and a Linux release job building the AppImage and `.deb`. The macOS updater installs from the zip, so a DMG-only release cannot self-update; both platform jobs now verify their update feed lists the right installer before publishing. Windows installers remain unbuilt pending a code-signing certificate, though the application already supports updating there.
- Extended Vitest to cover the `electron/` main-process sources alongside `src/`.
- Disabled Node's process-wide web storage in Vitest workers on Node 25 and later so jsdom localStorage tests remain isolated and reliable.
- Fixed the secret-scanning workflow to run from the repository checkout with least-privilege access to pull request metadata.

## [0.2.0] - 2026-07-23

### Features

- Diagram style templates and a dedicated Settings editor for colors, line weights, typography, and container boundaries.
- HEX, RGB, and HSL color inputs that stay synchronized, plus a `Cmd/Ctrl + ,` shortcut for Settings.
- Dashed group boundaries, group name tabs, and richer connection-path previews.
- Driver coupling controls for namespaced variables and a click-to-wire patch-bay connection editor.
- Consolidated view controls into a bottom-left control pill, improved home/fit camera transitions, and centralized diagram styling.

### Bug Fixes

- Fixed Settings to retain a stable window size while switching sections.
- Fixed Bun development startup by bootstrapping Electron's on-demand binary and preventing `ELECTRON_RUN_AS_NODE` from affecting the app.

### Security

- Updated vulnerable dependencies and added Electron IPC sender validation, sandboxing, restricted filesystem access, and a restrictive CSP.
- Hardened Electron permissions, navigation, file grants, app-data path handling, import/write limits, custom `prelude://` loading, and package-time fuses.

### Documentation & Infrastructure

- Replaced the linked sibling `mdo-n2` checkout with the published npm package for local, CI, and release builds.
- Added agent guidance that requires changelog entries to accompany feature, fix, security, dependency, tooling, and release changes.
- Added CI builds/tests and dependency/secret scans for pull requests into `develop`, plus a label-driven macOS-only release pipeline that validates a universal, signed, and notarized DMG.

## [0.1.0] - 2026-07-15

Initial Prelude release: an augmented N2 diagram editor for creating, editing, viewing, and exporting multidisciplinary design diagrams.

### Features

- Interactive N2 diagrams with pan, zoom, fit-to-screen, toolbar modes, keyboard shortcuts, and a landing page workflow.
- Element, type, template, input/output, group, and partition editing, including nested containers and ID validation.
- Connection and process editing, variable suggestions, direct diagram process drafting, and in-view connection inspection.
- Save, Save As, Open, recent-file, dirty-state, undo/redo, and persistent saved-template workflows.
- SVG and PDF export with an artboard-style export mode, alignment, scale, and font-size controls.
- Collapsible groups and partitions, animated diagram morphing, and saved diagram views.
- Persistent dark and light themes, an instrument-chrome visual design, Prelude branding, and desktop icons.

### Bug Fixes

- Fixed export-mode reversion, diagram bounding-box calculations, and process-line hover styling.

### Documentation & Infrastructure

- Migrated the desktop shell from Tauri to Electron.
- Migrated package management and development scripts to Bun.
- Added a Vitest suite covering core diagram editing, file workflows, and interface behavior.

### Note

Prelude is pre-1.0 software. Its user interface, file format, and APIs may
change before the first stable major release.

[0.1.0]: https://github.com/chrislupp/Prelude/releases/tag/0.1.0

[0.2.0]: https://github.com/chrislupp/Prelude/releases/tag/0.2.0

[0.3.0]: https://github.com/chrislupp/Prelude/releases/tag/0.3.0

[0.4.0]: https://github.com/chrislupp/Prelude/releases/tag/0.4.0

[0.5.0]: https://github.com/chrislupp/Prelude/releases/tag/0.5.0

[Unreleased]: https://github.com/chrislupp/Prelude/compare/0.6.0...HEAD
[0.6.0]: https://github.com/chrislupp/Prelude/releases/tag/0.6.0
