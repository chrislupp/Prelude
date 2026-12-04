---
id: element-types
title: Element types and the library
sidebar_position: 7
---

# Element types and the library

An **element type** is a reusable definition — a name, a kind, and a set of
inputs and outputs. Placing one gives you an element already carrying all of it,
so `SNOPT` is typed once and used everywhere.

There are two places types live, and both are tabs of the **Library**.

## In this diagram

The Library's *This Diagram* tab (<kbd>T</kbd> or the toolbar's Types button,
from the diagram) lists the types this diagram uses. **Back to Diagram** or
<kbd>Esc</kbd> returns to it. Types arrive here on their own: placing an element from the library copies
its type into the diagram, so a file always carries the definitions it needs and
opens the same way on another machine.

Each row is one type: its name, kind, the names of its inputs and outputs, and
how many elements use it. Select a row to edit it in the column on the right,
and press **Save** to write the change to the diagram; **New Type**
(<kbd>N</kbd>) opens a blank form in the same place. **Save to library** copies
the type into your catalog. **Remove** takes it out of the diagram; removing a
type that elements are using unlinks them: they keep the values they have and
become independent, rather than losing their variables.

## The library

The *Element Types* tab is the catalog that follows you between diagrams. It is
beside *This Diagram* when you come from a diagram, and is where the Library
opens from the launch screen (<kbd>Ctrl/⌘</kbd>+<kbd>L</kbd>). It has two kinds of entry:

- **Built-in types** ship with Prelude and are read-only: `SNOPT`, `IPOPT`,
  `SLSQP`, `UNO`, a genetic algorithm, a particle-swarm driver, and a
  design-of-experiments driver. **Duplicate to edit** gives you an editable copy
  of one.
- **Saved types** are yours. Create them with **New Type**, edit them in the
  right-hand pane, and save.

Both tables filter by kind and by name; each kind's tab shows how many types it
holds. **Group by kind** (<kbd>G</kbd>) puts the rows under a heading per kind
instead of in one alphabetical list. The choice applies to both tabs and is
remembered.

Saved types are stored in a `.prelude` folder in your home directory, not inside
any diagram, so they survive reinstalling the app.

:::note
The library is a desktop feature. Where Prelude runs without file storage,
built-in types are still available but nothing new can be saved.
:::
