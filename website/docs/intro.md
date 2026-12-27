---
title: Using Prelude
slug: /intro
---

# Using Prelude

Prelude is an editor for augmented N2 diagrams. Use it to show which analyses
in a model depend on each other, where data feeds back, and in what order
the analyses run. Prelude checks the diagram's structure. The calculations
still run in your analysis software.

## Read a diagram

Read each connection from **row to column**. The row tells you which
element sends the data. The column tells you which element receives it.

[![Pan mode with a pinned label identifying lift as the value sent from Aerodynamics to Structures.](./img/first-diagram.png)](./img/first-diagram.png)

1. Find **Aerodynamics** on the diagonal. Each box represents an **element** of the model.
2. Follow its row to the right until you reach a circle. This is a **connection**.
3. Follow the column down to **Structures**. The label on the circle names the variable, `lift`.

A connection in the opposite direction would appear below the diagonal,
in the **Structures** row and the **Aerodynamics** column.

An **augmented** N2 diagram can also show the solver, the optimizer that
varies the design, groups of elements, and arrows for the order of execution.

## Start here

- [Install the app](./install.md), then [open the example](./editor.md) to explore the controls.
- [Build the two-element diagram above](./quick-start.md) and save a copy.
- [Generate a diagram from OpenMDAO](./openmdao.md) or [open a JSON file](./files.md).
- [Choose a style](./styling.md) and [export an SVG or PDF](./exporting.md).
