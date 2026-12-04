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

From here you can add a type, edit one, or remove one. Removing a type that
elements are using unlinks them: they keep the values they have and become
independent, rather than losing their variables.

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

Both lists filter by kind and by name.

Saved types are stored in a `.prelude` folder in your home directory, not inside
any diagram, so they survive reinstalling the app.

:::note
The library is a desktop feature. Where Prelude runs without file storage,
built-in types are still available but nothing new can be saved.
:::
