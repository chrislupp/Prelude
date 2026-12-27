---
title: Add and edit elements
---

# Add and edit elements

Each box on the diagonal represents an element. Use a **discipline** to
represent an analysis and list its inputs and outputs.

## Choose a kind

| Kind | When to use it |
| --- | --- |
| Explicit Discipline | Calculate outputs directly from the inputs. |
| Implicit Discipline | Solve equations for the outputs. |
| Driver | Set design variables and read objectives or constraints. An optimizer is one example. |
| Solver | Iterate a coupled set of analyses until they agree. |
| Datablock | Represent stored data, such as material properties. |
| Group or Partition | Put a [boundary around related elements](./groups.md). |

## Place an element

Choose **Edit** (the pencil). On a blank canvas use **Add first element**.
Otherwise choose the **+** at the position you want on the diagonal.
The first button inserts before everything else and the last one appends.

- Choose **Custom Element** to supply your own name, ID, inputs and outputs. The [first diagram guide](./quick-start.md) walks through the fields.
- Search for a type such as **SLSQP** to insert a ready-made optimizer. Choose the sliders beside a name to review its settings first. See [the Library](./element-types.md).
- To reuse several elements together, choose a [saved group](./groups.md#reuse-a-group) under **Groups**.

With a keyboard, Tab from the canvas to the final **+** and press Enter.
Use the **Position** field to change the insertion point.

## Change a name or variable

In **Edit**, click the element. On a touchscreen, tap once to select, then
tap it again or choose **Edit** on the selection bar. With the keyboard,
Tab to the canvas, move with the arrow keys and press Enter.

[![Edit Element panel for Aerodynamics with two inputs and two outputs.](./img/inspector.png)](./img/inspector.png)

The **Name** appears on the box. The **ID** identifies the element in the
diagram file and must be unique. Two elements can share a name.

To add a variable, type it under **Inputs** or **Outputs** and press Enter.
The **×** removes the variable and its connections. Choose **Save** to
apply the changes, then save the diagram itself.

If the lists are read-only, the element follows a [type](./element-types.md).
Check its version and options before changing the type for every element.

## Move or remove an element

Drag the box along the diagonal. Release when the dashed outline marks the
destination. Press Escape to cancel. A move changes where the connections
appear relative to the diagonal. Their sources and targets stay the same.

To remove an element, right-click it and choose **Delete**, or point to it
and use the corner **×**. On a touchscreen, select it and choose **Delete**.
Use **Undo** in the top bar to reverse a mistake.
