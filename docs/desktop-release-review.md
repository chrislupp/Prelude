# Desktop release review

18 December 2026 · `develop` at `63d9d51` · macOS on Apple silicon

**Follow-up on the feature branch.** All four blockers below were fixed and
retested in the macOS Electron development app. The reproduction steps and
original images describe the baseline. Packaged builds still need the checks
at the end of this review.

- Enter on Cancel left the model unchanged. Adding a discipline with pending
  input and output text preserved both names in recovery and in the reopened file.
- Home offered Save, Don’t Save and Cancel. Cancel kept editing, Save wrote
  the model, and Don’t Save removed recovery while leaving the file untouched.
  An unfinished element edit must be finished or cancelled before navigation.
- The wing fit on entry at both window sizes, with the export controls clear
  of the page at 680 × 500. The SVG measured 468 × 324 pt. The PDF used the
  same page size and Helvetica in place of Arial. Changing the width to four
  inches and fitting again produced a 288 pt wide SVG.
- The tour, first insertion, File menu and offline Help now provide the routes
  described below. Feedback instructions direct testers to their inviter.
  The public links and repository visibility were left unchanged.

![Corrected wing PDF with the full diagram, group name and dashed boundary](desktop-review/wing-pdf-fixed.png)

Keep the visual system. The single filled tool, restrained panels and distinct
type colors make the matrix easy to follow in both appearances. Recent previews
help distinguish models. The best interaction was adding a process from
Optimizer straight to Aerodynamics. Problems named the skipped NLBGS solver
and showed the exact loop to use. That specificity would help at the first
edit and at export, too.

## Before inviting testers

### 1. Cancel can apply an edit

In Edit, open an element and change its name. Tab to **Cancel** and press
Enter. The new name appears on the canvas and the document becomes dirty.
This also creates an element in Add mode. From the output field, two Tabs
reach Cancel.

The inspector's [key handler](../src/components/AddElementModal.tsx) submits
on Enter as the event bubbles up from a button. Give focused controls their
own keyboard behavior. Verify Enter and Space on Cancel, Close, the variable
buttons and Add or Save. Cancelling must leave the model and undo stack
unchanged.

### 2. Add silently drops a typed variable

Create a custom discipline. Enter `mass` under Inputs and press Return.
Type `lift` under Outputs, then click **Add** directly. Reopen the element.
Only `mass` survived. The saved JSON and recovery file both lacked `lift`.

The [draft controller](../src/application/elementDraft.ts) keeps pending text
separate from the arrays it commits. Include valid pending names on Add and
Save, or keep the form open with an explanation at the field. Test both
sides, duplicates, and saving with text in both fields. Reopen the saved
diagram and verify the variables can be connected.

### 3. The exported figure differs from the preview

Start the Editor Tour, skip it, press E, and export once in each format
without adjusting the controls. Compare the white page with the files.

| Export preview, cropped to the page | Saved PDF, rendered at the same size |
| --- | --- |
| ![Preview with a dashed group named Multidisciplinary Analysis](desktop-review/wing-preview.png) | ![PDF with a solid unnamed group and serif labels](desktop-review/wing-pdf.png) |

- **Lost notation.** Both files omit “Multidisciplinary Analysis” and replace
  its dashed boundary with a solid one. PDF uses Times Roman in place of the
  preview's sans serif. The [editor](../src/pages/N2Diagram.tsx) restyles the
  drawing after layout. The [exporter](../src/utils/exportDiagram.ts) creates
  a separate drawing. Share the publication styling and verify the font
  mapping in [PDF conversion](../src/utils/svgToPdf.ts).
- **Default crop.** The 502-unit wing sits in a 468-unit frame, cutting 17
  units from each end. The preview shows the crop, but at 680 × 500 the
  export panel also covers Performance. Fit the complete diagram with a
  margin on entry, offer **Fit to page**, and keep manual cropping available.
  Reserve room for the panel when positioning the page.
- **Physical size.** For 6.5 × 4.5 inches, the PDF page is correctly 468 × 324
  points. The SVG has unitless dimensions of 468 × 324, which Chromium reads
  as pixels. At 96 pixels per inch that is 4.875 × 3.375 inches. Express
  physical units on the SVG root, retain the viewBox, and check both formats
  after import at actual size.

Use this example as a regression fixture. Compare rendered files with the
page in both appearances, then repeat with a custom size and an intentional
crop. Check labels, line styles, typeface, clipping and physical dimensions.

### 4. Leaving for Home obscures what happens to unsaved work

Open a saved wing, add a process, wait for recovery, then choose Home.
Accept “You have unsaved changes. Leave anyway?” The window still reports
an edited document and the recovery file remains. Home shows the saved
version in Recent and offers no way to resume the current edit. Opening
that tile loads the old version, clears recovery and asks nothing further.

Use **Save**, **Don't Save** and **Cancel** with the document name, as the
[desktop close prompt](../electron/main.ts) does. Resolve the choice before
[navigation](../src/context/NavigationContext.tsx) completes. A failed or
cancelled save must leave the editor and recovery intact. Explicit discard
should clear both the dirty state and recovery immediately. Also check a
pending inspector draft on an otherwise clean file. Changing a name before
the inspector's Save left the window reporting clean, with no recovery copy.

## First-session improvements

| Priority | Observation | Recommended change and check |
| --- | --- | --- |
| High | The first of 13 steps describes the chip. Only step 8 explains the practice diagram. Skip leaves a populated “Untitled Diagram”. | Identify the practice wing and explain Skip on step 1. Offer a direct route to Home or a blank diagram. Let testers opt into a short hands-on edit. |
| High | New opens an empty canvas in Pan. The first plus appears in Edit and is an unfocusable SVG group. | Offer a keyboard-focusable **Add first element** on the empty canvas that opens the existing chooser. Remove it after insertion. Check that a keyboard user can create a discipline from Home. |
| High | At 1024 × 650, clicking the center plus and pressing Enter without moving the pointer inserted SNOPT. At 1280 × 828 the same sequence opened Custom Element. | The [chooser](../src/components/AddElementMenu.tsx) can open under the pointer, changing the active row on mouse enter. Keep the initial choice stable until deliberate pointer or keyboard movement. |
| High | The macOS File menu contained only Close Window. New and Open work from Home. Save As is difficult to discover. | List the supported document actions and their shortcuts in File. Route them through the same save and navigation guards. Check availability from each screen. |
| High | Both Help destinations returned HTTP 404 without credentials on the review date, including [Keyboard Shortcuts](https://chrislupp.github.io/Prelude/docs/keyboard-shortcuts) and [Release Notes](https://github.com/chrislupp/Prelude/releases). | Verify both from a tester account before distribution. Offer local shortcuts and a feedback route if the project stays private. |
| High | The element Type selector and 11 Diagram Style color fields lacked accessible names. Home has nested main landmarks. | Associate visible labels with controls, name each hex field by its color role, and keep one main landmark. Verify with keyboard and VoiceOver. |
| Medium | Export leaves the panel open without a visible success message. Both formats suggest the generic name `n2-diagram`. | Suggest the document name and briefly confirm the filename after a successful write. Check cancellation and write failure separately. |

## Verification and trial plan

Reviewed the running Electron development app via `bun run dev` with temporary
diagrams and a fresh profile. Exercised light and dark appearances at content
sizes from 680 × 500 to 1280 × 828. Automated file picker responses supplied
temporary paths. The app performed file reads, writes and conversion. Inspected
the saved JSON, SVG and rendered PDF, checked selected screens with axe-core,
and inspected the Electron menu. Malformed JSON produced a named error, and
a renderer reload offered a working Restore action for committed edits.

With Bun 1.3.14, 73 focused inspector and export tests passed, all 1,982 tests
passed, and the desktop build succeeded. These are baseline results. The
follow-up results are recorded at the top.

Before distribution, repeat the workflow on packaged macOS, Windows and Linux
builds with native file dialogs. Check installation, quit and relaunch,
Help links, updates and the intended iCloud configuration. Those checks and
assistive technology testing remain outstanding.

For the first observed trial, ask an engineer to start a model, add two
disciplines, connect a variable, save and reopen it, then produce a figure at
a specified width. Give no tool names. Record where they first need help,
what they believe was saved, and whether the imported figure matches their
expectation. Repeat with the practice wing and a process that skips its solver.
