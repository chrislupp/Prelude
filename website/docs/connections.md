---
title: Connect inputs and outputs
---

# Connect inputs and outputs

A connection carries an output from one element to an input on another.
The source is on the **row** and the destination is on the **column**.
A single circle can represent several pairs of variables.

## Add the return connection

Open the two-element diagram from [Your first diagram](./quick-start.md).
The first connection goes from Aerodynamics to Structures. Add a second
connection in the opposite direction.

1. Choose **Connections**. Find the **Structures** row and follow it left to the faint circle directly below **Aerodynamics**.
2. Select that circle. Check the heading reads **Structures → Aerodynamics**. If the names are reversed, close the panel and select the other circle.
3. Choose `displacement` under **Outputs**, then `displacement` under **Inputs**. A line between filled dots confirms the connection.
4. Close the panel with **×**. Switch to **Pan** to inspect the two connections.

The upper circle shows `lift` and the lower circle shows `displacement`.
Open **Problems** to review the feedback loop warning and
[add a solver](./problems.md).

## Change a connection

In **Connections**, open the circle. The blue line shows the current pair.
Click the line to disconnect it, then choose the new output and input.
The two names can differ.

[![The connection panel shows lift linked to lift. Drag and thickness are other available variables.](../static/img/app-connections.png)](../static/img/app-connections.png)

In the [built-in example](./editor.md), Aerodynamics has two outputs, `lift` and `drag`.
Only `lift` goes to Structures. To see the connection for `drag`, open the
circle one column farther right, above Performance.

## Connect a driver or solver

On the driver or solver side, Prelude shows one fixed port. Select only
the variable on the discipline side. For example, in the **Optimizer** row
and **Aerodynamics** column, choose `twist` to make it a design variable.

## If you can't find a variable

- **No circle** — expand any [collapsed group](./views.md) and check you are in Connections. An element cannot connect to itself.
- **Missing input or output** — use [Edit](./elements.md) to add it. For a library element, check the selected version and options.
- **A connection paused** — check that both variables are active, their dimensions agree, and the receiving input is free. See [variable rules](./configuration.md#changing-a-connected-element).
