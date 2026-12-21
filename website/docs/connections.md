---
id: connections
title: Connections
sidebar_position: 5
---

# Connections

A connection carries one variable from an element's **output** to another
element's **input**. It is drawn in the off-diagonal cell where the source's row
meets the target's column, with a coupling point where the two legs meet.

## Making one

Press <kbd>C</kbd> for **Edit connections**, then click the cell where the two
elements meet. The row gives the source and the column gives the target.
Faint circles mark available connections. They disappear when you leave this tool.

The panel that opens lists the source's outputs on the left and the target's
inputs on the right. Click one on each side and they are wired. A filled port
marks a variable that already carries a connection.

The panel offers existing outputs and inputs. You can’t add the same
connection twice or connect an element to itself. When you
[open a diagram file](file-format.md#connections), Prelude adds missing
variables referenced by connections and lists them in **Problems**.

## Drivers and solvers

A driver or a solver does not connect variable-to-variable in the usual sense —
it drives the whole element it points at. When one end of a cell is a driver or
a solver, that side collapses to a single port carrying the element's name, and
picking a variable on the other side is all that is needed.

## Reading them back

In **Pan mode**, hovering a coupling shows what it carries: every variable pair
between those two elements, with a single name shown once when the output and
input are the same. Click to pin that card to the canvas; drag it wherever it
reads best.

Hovering a coupling on a **collapsed** container aggregates what its hidden
members carry, so folding a group away does not hide what crosses its boundary.

## Above and below

Position is the meaning:

- **Above the diagonal** — feed-forward. The source runs before the target.
- **Below the diagonal** — feedback. The source runs after the target, so the
  pair has to be iterated.

If a coupling ends up on the wrong side, the order of the elements along the
diagonal is what to change, not the connection.
