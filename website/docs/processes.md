---
id: processes
title: Processes
sidebar_position: 6
---

# Processes

A **process line** draws the order the problem is actually executed in, over the
top of the matrix that shows how it is wired. It is what turns an N2 chart into
a diagram of a solution procedure — the XDSM-style reading of an MDF or IDF
architecture.

## Drawing one

1. Press <kbd>X</kbd> for **Edit processes**.
2. Click elements in the order they run. Each click appends a numbered step to
   the bar at the bottom of the window. Clicking a group or partition, rather
   than an element inside it, appends every element in it in the order they
   sit on the diagonal. That works on a collapsed group too. A group with a
   solver becomes a loop: the solver, the elements it converges, then back to
   the solver, so the process line shows it iterating.
3. Leave **Arrows** ticked to draw an arrowhead on each segment, or untick it
   for a plain line.
4. Press <kbd>Enter</kbd>, or **Add process**, once you have at least two steps.

While drafting:

- <kbd>Backspace</kbd> or <kbd>Ctrl/⌘</kbd>+<kbd>Z</kbd> takes back the last
  step.
- Clicking a step in the bar removes that one.
- <kbd>Esc</kbd> leaves the draft.

## Steps are elements, never groups

A process goes to the disciplines, drivers and solvers that run, never to a
group or partition. A container is a boundary drawn around elements, not
something that runs, so an arrow into one says nothing about which of its
members runs next. That is why clicking a group adds its members instead of the
group.

When a group is collapsed, a process that runs through its members is drawn to
and from the collapsed group, since that is what the diagram shows. What the
process records is unchanged, and expanding the group draws each step again.

A process from a file or an older diagram may still name a group. The
[Problems](problems.md) panel reports each such step as an error, and its
**Expand** fix replaces the group with its elements. The process editor offers
the same thing and won't save until the group is gone.

## Editing one

Click an existing process line in Edit processes mode to reopen it. You can
change its steps, turn its arrows on or off, or delete it.

A diagram can carry more than one process line — an outer optimization loop and
an inner convergence loop, for instance.
