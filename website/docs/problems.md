---
id: problems
title: Problems
sidebar_position: 8
---

# Problems

A diagram can open and draw without trouble and still describe a model that
cannot run: two disciplines feeding each other with nothing to converge them, or
a connection pointing at an element that is no longer there. The canvas has no
way to show either, since neither has anything to draw. The **Problems** panel
lists them.

Open it with the warning-triangle button in the toolbar, just above Settings,
or with <kbd>Ctrl/⌘</kbd>+<kbd>Shift</kbd>+<kbd>M</kbd>. It opens beside the
toolbar and stays open while you work. A row disappears as soon as whatever it
describes is fixed. Opening the Views list closes it, and opening it closes
Views, because the two share the space beside the toolbar.

The button carries a count of errors and warnings, red when any of them is an
error and amber otherwise. Notes never count.

## What it reports

**Errors** mean the model, as written, is broken:

- a connection to an element that is not in the diagram. It draws as nothing,
  and it is dropped the next time the file is opened;
- connections that still carry an element's old id after the element was
  renamed. They are lost the next time the file is opened;
- a connection naming a variable one of its ends doesn't declare;
- an element connected to itself;
- two elements with the same id;
- a process step naming an element that is not in the diagram;
- a process step that goes to a group or partition rather than the elements in
  it. A process visits elements; see [Processes](processes.md). Choosing the
  row marks the arrows into and out of that step, opens the group if it is
  collapsed, and outlines the elements the step should go to.

**Warnings** mean the model is probably not what you meant:

- disciplines that feed each other in a loop with no solver to converge them;
- a solver connected to nothing. A solver converges a loop by trading the
  loop's feedback with its elements, so one wired to nothing converges nothing.
  Where its container has a loop, the fix routes that loop's feedback through
  it; where it doesn't, there is nothing to route, and the row only asks
  whether the solver is needed at all;
- a process that doesn't loop through a group's solver. A solver iterates what
  it converges, so a process through those elements has to cycle: the solver,
  its elements, then back to the solver. One that skips the solver, or visits
  it without coming back, draws a loop that never loops — which is what
  happens when the solver is added after the process was drawn;
- a connection sent or received by a group or partition. It draws, but the
  matrix only edits connections between elements, so there is no cell to change
  it from.

Names are not checked: two elements may share one. Ids are what connections
and process steps refer to, so those are what must be unique.

**When opened** lists what Prelude repaired while reading the file: a connection
dropped because it named an element that doesn't exist, or a variable added to
an element because a connection used it. These describe something that has
already happened rather than something still wrong: the connection is already
gone, the variable already there. So each one's fix is to dismiss it, and above
the fix it says what to check first, under **Check:**; choosing the row takes
you to the element involved. A dropped connection names both ends — the element
that lost it and the id that doesn't exist — so you can connect it again in the
matrix if it should still go somewhere. **Dismiss all** clears the section, and
opening another diagram does too. Ports added to a driver or solver are left out, since that is
how those elements get their ports.

**Notes** are collapsed, because they are usually deliberate: inputs nothing
feeds, outputs nothing reads, an element with no connections at all, and an
empty group. A design variable not yet wired to its optimizer shows up here, as
does an output kept only for post-processing.

## When a loop counts as solved

Only disciplines count. Drivers are left out, because an optimizer is fed back
its objective by design, and so are data blocks, which a discipline often both
writes and reads.

Once Prelude finds a set of disciplines that feed each other, it takes the
smallest group or partition holding all of them. The loop is solved if a solver
sits directly in that container or in any container enclosing it, the top level
included. An outer solver iterates everything inside it, so that is enough.
A solver in a sibling group is not.

## Going to a problem

Choosing a row takes the camera to the problem and outlines it, in whatever
mode you are in. It does not change the mode or the selection. The camera keeps
your zoom if the problem already fits, and never zooms past 100% to get closer.

- **Click a row** to reveal it fully. If the problem is inside a collapsed
  group, the group is expanded first. Like applying a saved view, that is one
  undo step and does not count as an unsaved change.
- **↑ and ↓** move through the rows without expanding anything. A problem
  hidden in a collapsed group outlines that group instead, so you can scan the
  list without the diagram reshaping itself under you.

Rows that are fixed in an editor offer to open it, with what is wrong marked
there. <kbd>Enter</kbd> does the same:

- **Open the connection**, for a connection naming a variable one of its ends
  doesn't declare. The connection editor opens over that cell with the
  undeclared variable in red and a line saying which element is missing it.
- **Open the process**, for a bad process step. The process editor opens with
  the step marked: a group can be expanded right there, and a step naming an
  element that no longer exists is shown by its old id until it is replaced or
  removed. The process won't save until it is fixed.

Closing either one hands the keyboard back to the panel.

## Fixing from the panel

Most problems are fixed on the diagram itself, and the row goes away when you
do. Where the panel can fix one itself, the row says what the fix will do under
the problem — "Fix: Remove the 2 connections to wing", "Fix: Add a solver to
Aerostructures", "Fix: Give the later one the id aero_1" — and the button at the
right of the row applies it. The fixes are:

- **Remove** takes away a connection to a missing element, a self-connection, a
  connection on a group, or a process step naming a missing element. Removing a
  step that leaves the same element twice in a row merges the two, and a process
  left with fewer than two steps is removed.
- **Repair** points a renamed element's connections back at its current id.
- **Expand** replaces a process step that names a group or partition with the
  elements inside it, in order; with a solver in the group, as a loop through
  it.
- **Add a solver** puts a solver first in the smallest container holding the
  loop, or at the top level, routes the loop's feedback through it, and loops
  every process that runs through what it converges through it — the solver,
  those elements, then back to the solver — so the process shows it iterating.
  It is called Solver until you rename it.
- **Route the feedback through the solver** wires a solver that is connected to
  nothing into its loop. Each connection running back up the diagonal inside
  the loop is replaced by two: the solver passes its guess of the value to the
  element that takes it, and the element that computes it hands it back to the
  solver. Connections running forward are left as they are.
- **Loop the process through the solver** does the same for a solver that
  already exists but a process skips or never returns to.
- **Declare** adds a variable a connection already uses to the element's
  outputs or inputs, where the element never listed it.
- **Dismiss** takes away a When opened row. Unlike the others it changes
  nothing in the diagram, so there is nothing to undo.
- **Renumber** gives every element after the first that shares an id a fresh
  one of its own. Connections into the id and process steps through it already
  meant the first, so they stay with it; each renumbered element keeps its own
  outgoing connections.

Every fix but Dismiss is a single undo step.

:::note
Undo and redo rebuild the diagram from its file form, which drops any
connection to a missing element on the way. So undoing past a Remove does not
bring back the connection it removed, and an undo can make such an error
disappear without anything having been removed.
:::

## Keys

With the panel open and holding the keyboard:

| Key | Action |
| --- | --- |
| <kbd>↑</kbd> / <kbd>↓</kbd> | Previous or next problem, without expanding anything |
| <kbd>Home</kbd> / <kbd>End</kbd> | First or last problem |
| <kbd>Enter</kbd> | Open the editor the problem is fixed in, or reveal it fully |
| <kbd>Delete</kbd> or <kbd>Backspace</kbd> | Remove or Dismiss, where the row offers it |
| <kbd>Tab</kbd> | Reach a row's other buttons: Repair, Expand, Add a solver, Renumber |
| <kbd>Esc</kbd> | Close the connection editor if it is open, otherwise the panel |

Tool-mode letters and shortcuts with <kbd>Ctrl/⌘</kbd> still work while the
panel has the keyboard.
