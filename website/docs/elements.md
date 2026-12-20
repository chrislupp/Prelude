---
id: elements
title: Elements
sidebar_position: 4
---

# Elements

Everything on the diagonal is an **element**: a discipline, a driver, a solver,
a block of data, or a container holding others.

## Adding one

In **Edit**, choose **Add first element** on an empty diagram. After that,
the **+** at the end of the diagonal adds the next element.

Choose the **+** before the first element or between elements to insert there.
The **+** inside a group or partition, usually near the top right, adds its
last member. The **+** on the bottom-right corner inserts **after** the
container. Expand a collapsed group to see its members and insertion points.

On a keyboard, press **Tab** from the canvas
to focus the final **+**, then **Enter** to open the chooser. Use **Position**
above the search field to choose an earlier spot.

Choose what to add from the same menu.

- **Custom Element** — name it, type it, and list its inputs and outputs here.
- **In this diagram** — a type this diagram already uses.
- **Library** — anything in your [type library](./element-types.md). Choosing
  one copies the type into this diagram.

Choose the type name to place it with the available defaults. Optional fields
can stay blank. To adjust the [options](./element-types.md#options-and-variable-rules)
first, choose the sliders beside the name. For example, the sliders beside
**Scirocco Kulfan** open **Add Scirocco Kulfan** with `npanel` set to 200.

When a required value is missing or the combination is invalid, setup opens
automatically. The fields show the available defaults. The read-only
**Preview** updates the inputs, outputs and array dimensions as you change
options. Choose **Add** to place the element. You can change the options
later in **Edit**.

A type that lists [versions](./element-types.md#versions) starts with its default
version. To choose another from the menu, open its versions with the arrow beside it — or
<kbd>→</kbd> from the keyboard — and choose one. The sliders beside an
individual version open its own options and preview. Changing **Version**
in setup also updates the fields and preview.

Where you click decides where on the diagonal the element lands, and that is
also its position in the execution order — the thing that determines which of
its couplings are feed-forward and which are feedback.

## Element types

| Type | What it is |
| --- | --- |
| **Explicit** | A discipline that computes its outputs directly from its inputs. |
| **Implicit** | A discipline whose outputs satisfy a residual, so it must be solved. |
| **Driver** | An optimizer or a design-of-experiments driver: the thing that sets design variables and reads objectives and constraints. |
| **Solver** | A nonlinear or linear solver converging a coupled set of disciplines. |
| **Data block** | Fixed data entering the problem rather than a computation. |
| **Group** | A container: a set of elements solved together, drawn as a solid boundary with a name tab. |
| **Partition** | A container drawn with a dashed boundary, for a division that is not a solve. |

The type decides how the element is drawn — its colour and, for containers, its
boundary. [Diagram styles](./styling.md) control what each type looks like.

## Editing one

Press <kbd>A</kbd> for **Edit mode** and click an element. The editor opens with
its name, id, type, inputs and outputs. An element that follows a type also shows the type's
version it uses, which can be changed here, and where the type comes from.

On a touchscreen the first tap selects the element, and a bar at the bottom of
the window offers **Edit** and **Delete**; a second tap on the same element
opens it too. With a keyboard, select an element and press <kbd>Enter</kbd>.
Right-clicking an element opens a menu with the same choices.

Renaming a variable here keeps the connections that use it. Removing one removes
the connections that depended on it, because a coupling with no variable behind
it would be a claim the model cannot support.

## Moving one

In **Edit**, drag an element along the diagonal. The other elements and their
connections shift to preview the new order. Release when the dashed outline
marks the position you want. If there’s no outline, the element springs back.
Press <kbd>Esc</kbd> to cancel a drag or use **Undo** after a move.

Drag inside an expanded group or partition to make the element a member.
To move it out, drag to a position outside the boundary, such as the
bottom-right corner. To move a whole group, drag its boundary.

## Deleting one

Hover an element and use the **×** at its corner, or select it and press
<kbd>Delete</kbd>. On a touchscreen, tap the element and choose **Delete** on
the bar at the bottom of the window. Deleting a container asks first:

- **Ungroup** removes the boundary and keeps its contents, which move up to the
  container's own level.
- **Delete all** removes the container and everything inside it.

## Groups and partitions

In **Edit mode**, <kbd>Ctrl/⌘</kbd>-click two or more elements — a bar at the
bottom of the window collects them — then:

- <kbd>Ctrl/⌘</kbd>+<kbd>G</kbd> wraps them in a **group**
- <kbd>Ctrl/⌘</kbd>+<kbd>Shift</kbd>+<kbd>G</kbd> wraps them in a **partition**

On a touchscreen, a long press on an element does the same as
<kbd>Ctrl/⌘</kbd>-click; once two or more are selected, a tap adds or removes
one.

You can also change membership with the keyboard. Open the container in
the element editor and use **Members** to add or remove elements.

A group's **name tab** can be dragged onto a different edge of its boundary in
Edit mode, for when the default corner collides with something.

## Collapsing

In **Pan mode** (<kbd>V</kbd>), a chevron appears at the top-right of every
container. Collapsing folds it into a single box; every connection that crossed
the boundary re-routes to that box, so the chart stays readable at a level of
detail you choose. Expanding puts it back.

Collapse is a view, not an edit, which is why it lives in the mode you look
around in rather than the ones you change things in. Saved views remember which
containers were collapsed — press <kbd>1</kbd>–<kbd>9</kbd> in Pan mode to jump
to one.
