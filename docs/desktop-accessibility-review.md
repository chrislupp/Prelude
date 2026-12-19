# Desktop accessibility and usability review

18 December 2026 · `develop` at `3082428` · macOS on Apple silicon

**Follow-up.** The findings and screenshots below describe the original build.
The updated Electron development build supports keyboard insertion, editing,
wiring and process creation. I verified a two-element diagram, including
cancelling a process with Enter, and checked focus in Views and New Type.
At 800 × 510, submitting a custom element with a missing ID and ten outputs
returned focus to ID and kept the outputs. Targeted axe scans included the
Library and invalid element inspector in both appearances. Packaged builds,
Windows, Linux and a live screen reader session remain untested.

**Fix the two ways Enter can change the diagram against the user's intent first.**
Then make Custom Element searchable and show what prevents Add. The reported
difficulty could arise at several points, even when the diagram itself is valid.

## When Enter does the wrong thing

### 1. Focused Custom Element can insert a driver

On a diagram with the default library, open the insertion chooser. With focus
in search, press Down once, Tab once, then Enter. The focus ring and tooltip
identify **Custom Element**, but Enter inserts **DOE** immediately. The reverse
also works. From a fresh search, Tab twice to DOE and press Enter. The custom
inspector opens instead.

![The focus ring and tooltip identify Custom Element while the highlight remains on DOE.](desktop-review/chooser-focus.png)

The [chooser](../src/components/AddElementMenu.tsx) intercepts Enter from its
buttons and uses the highlighted index. Tab moves focus independently. Keep
Enter on the search field tied to the highlighted result, let a focused
button handle its own Enter and Space, and synchronize the highlight on focus.
Expose the active result to assistive technology while focus stays in search.
Verify both sequences above, plus opening a version picker and selecting a
filtered result. Each activation should trigger exactly one action.

### 2. Cancel can add a process

In Processes, click two elements in order. Tab to **Cancel** and press Enter.
The dashed preview becomes a solid line. The diagram went from zero process
paths to one, and the recovery snapshot contained the new two-step process.
I also reproduced the commit with **Home** focused.

![Cancel has keyboard focus and the tooltip says Discard this process.](desktop-review/process-cancel.png)

The [process keyboard handler](../src/pages/N2Diagram.tsx) commits on Enter
even when a button has focus. Restrict draft shortcuts to the canvas and
respect handled events. Verify Cancel with Enter, Space and a click. The
diagram, recovery data and undo history should stay unchanged. Enter on the
canvas and on Add process should still commit once.

## Custom Element from discovery to recovery

### Finding the command

**Add first element** is easy to reach. On a new diagram it is the first
Tab stop. The chooser focuses search, but typing `custom` returns **No
matches**. The command is only included when the search string is empty.
Keep **Custom Element** available for matching queries, including
`custom` and `element`. Preserve direct insertion when searching for a type
by name. Use **Add Custom Element** as the inspector heading so the same
words carry through the task.

### Understanding why Add is unavailable

Enter a name, clear the proposed ID and edit the name again. The ID stays
empty. A name such as `Δ` or `力` also leaves the ID empty on a fresh draft.
Enter does nothing in Name, and the disabled Add button is skipped by Tab.
Hovering Add says “Enter a name and an ID first” even when the name is present.

![The name, input and output are filled in. Add is disabled with no visible explanation.](desktop-review/custom-missing-id.png)

A duplicate ID does get an inline message. At 800 × 510, enter a duplicate
ID, then enough outputs to scroll the inspector. Tab from the last output
through the plus button to Cancel. The message is now outside the viewport,
and the next Tab went to Pan. The ID field had no programmatic link to the
message and no invalid state in the accessibility tree.

![The duplicate ID message is above the visible fields. The footer still shows a disabled Add.](desktop-review/custom-hidden-error.png)

The [draft](../src/application/elementDraft.ts) already reports errors for
name, ID, type, parent and document. The [inspector](../src/components/AddElementModal.tsx)
only displays duplicate ID and document errors. The [ID generator](../src/utils/elementNaming.ts)
keeps ASCII letters and digits, and manual edits stop automatic updates.

**Recommended interaction**

1. Mark Name and ID as required, both visibly and programmatically. Explain
   “ID is suggested from the name. You can edit it.” Keep a user's manual ID.
2. After leaving an invalid field or attempting Add, show the specific remedy
   beside the field. Use “Enter a unique ID, for example aero” for an empty ID
   and “This ID is already in use. Choose another.” for a duplicate. Associate
   the message with the field and expose its invalid state.
3. Keep Add keyboard reachable for correctable errors. On an invalid attempt,
   preserve the draft, focus and scroll to the first invalid field, and give
   the error in a short, announced footer message. For a stale document, keep
   submission blocked and explain how to reopen the form. Clear resolved errors.
4. In Inputs and Outputs, explain that Enter or + adds another variable and
   Add includes the last typed value. Entering `lift` twice on the same side
   cleared the second entry without feedback. Announce “Output lift already
   exists” and retain the existing chip. Keep the successful behavior observed
   when adding a discipline with a pending input and output.

Test a fresh draft, whitespace, a manual ID, a duplicate, a non-Latin name,
and a scrolled form in both appearances. A keyboard user should be able to
identify and repair each problem without hovering or retyping other fields.

## Other desktop findings

| Priority | Observed behavior | Recommended check |
| --- | --- | --- |
| High | After the first element, Tab cycles through the toolbar and view controls. The [canvas](../src/pages/N2Diagram.tsx) exposes the diagram as an image. I found no keyboard route to a second insertion point, element, coupling cell or process step. | Start with a persistent **Add element** command in Edit and a keyboard choice of placement. Provide one focusable canvas entry with arrow navigation, named targets and activation. Verify a two-element diagram, connection and process from the keyboard alone. |
| Medium | The active [tool](../src/components/Toolbar.tsx) and chosen [export format](../src/components/ExportControls.tsx) are visually highlighted. The accessibility tree showed plain buttons even after switching to PDF. | Expose the current selection for both sets. Check that exactly one tool and one format report selected state after mouse and shortcut changes. |
| Medium | Opening [Views](../src/components/ViewControls.tsx) left focus on the trigger. Tab went to Home, and Escape left the panel open. In contrast, Problems took focus and closed on Escape. | Put keyboard focus inside Views when opened, expose expanded state, and return focus on dismissal. Escape during rename should cancel the rename first. |
| Medium | After clicking the Aerodynamics → Structures cell, focus landed on the body. At 1024 × 650 it took 18 Tabs to reach the first output. The two variable buttons were both named “lift”. | Move focus to the wiring panel and identify source, destination and direction in accessible names. Return to the cell on close. |
| Medium | In [Library](../src/pages/LibraryEditor.tsx), N opened New Type but left focus on the body. Tab started at Element Types. The four enabled [empty kind filters](../src/components/KindFilter.tsx) looked disabled. Axe measured text contrast of 2.40:1 in light and 2.53:1 in dark. | Focus Name on creation and restore focus after cancellation. Remove the opacity reduction on enabled filters and verify at least 4.5:1 in both appearances. |
| Low | The [view pill](../src/components/ViewControls.tsx) shows **1:1** but its accessible name is “Actual size”. | Include the visible text in the name, for example “1:1 Actual size”, so voice users can refer to it by what they see. |

## Scope and evidence

I exercised the Electron development build with isolated app data and a
temporary profile. I used keyboard and pointer input, inspected focus, the
accessibility tree and recovery JSON, and ran targeted axe-core scans. I
sampled the Editor Tour, Home, Library, Settings, editing, connections,
processes, Problems, Views and export controls in light and dark appearances.
Window sizes ranged from 800 × 510 to 1280 × 828. I also checked the
inspector at 200% interface zoom. The screenshots use test diagrams.

This review covers the macOS development build. Windows, Linux, packaged
builds and a live screen reader session remain unverified. The checks
describe observed behavior and proposed fixes. The earlier
[desktop release review](desktop-release-review.md) covers file and export fidelity.
