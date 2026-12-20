---
id: quick-start
title: Quick start
sidebar_position: 3
---

# Quick start

This builds an aerostructural wing driven by an optimizer, where aerodynamics
and structures are coupled in both directions — the example every MDO course
opens with, and the smallest one that has real feedback in it.

## 1. Start a diagram

If **Getting Started** is open, choose **Go to Home** on the first step.
Home also offers short practice exercises and the full **Editor Tour**.
For a finished model you can edit and save, choose **Open editable wing example**
when Recent is empty. To build the model yourself, choose **New** on Home (<kbd>Ctrl/⌘</kbd>+<kbd>N</kbd>) for a blank canvas.

## 2. Add the disciplines

Choose **Add first element** to open the chooser in Edit mode.
Use the **+** at the end of the diagonal to add each subsequent element.
To insert one earlier, choose the **+** at that gap.

The chooser offers these options as they become available.

- **Custom Element** — define a new one here.
- **In this diagram** — types this diagram already uses.
- **Library** — every type in your library, including the drivers that ship with
  Prelude.

Pick **Custom Element** and fill in the name, the type, and the inputs and
outputs. Add these four, in order:

| Name | Type | Inputs | Outputs |
| --- | --- | --- | --- |
| Optimizer | Driver | Leave empty | Leave empty |
| Aerodynamics | Explicit | `twist`, `displacement` | `lift`, `drag` |
| Structures | Implicit | `thickness`, `lift` | `displacement`, `stress`, `mass` |
| Performance | Explicit | `drag`, `mass` | `range` |

Order matters: it is the order along the diagonal, and it decides which
couplings end up above the diagonal and which end up below.

:::tip
Instead of typing the optimizer by hand, pick **SLSQP** or **SNOPT** from the
Library section — they come with the app already typed as drivers.
:::

## 3. Wire the couplings

Switch to **Edit connections** with <kbd>C</kbd>. The row gives the source
and the column gives the target.

1. Click the circle in the **Optimizer** row and **Aerodynamics** column.
   The driver has one fixed port. Click **twist** under Aerodynamics to connect it.
2. In the **Aerodynamics** row and **Structures** column, click **lift** under
   Outputs and **lift** under Inputs. Between disciplines, select both ends.

Use this table to check the first two connections and add the rest. For any row
involving the optimizer, select only the variable on the discipline side.

| Source → target | Variables to select |
| --- | --- |
| `Optimizer` → `Aerodynamics` | `twist` |
| `Optimizer` → `Structures` | `thickness` |
| `Aerodynamics` → `Structures` | `lift` → `lift` |
| `Structures` → `Aerodynamics` | `displacement` → `displacement` |
| `Aerodynamics` → `Performance` | `drag` → `drag` |
| `Structures` → `Performance` | `mass` → `mass` |
| `Performance` → `Optimizer` | `range` |
| `Structures` → `Optimizer` | `stress` |

The `Structures → Aerodynamics` link lands **below** the diagonal. That is the
feedback that makes the wing problem coupled, and seeing it is the reason to
draw the chart at all.

Open **Problems**. Aerodynamics and Structures form a loop without a solver.
Select the warning and choose the wand to add one. The **Solve a Loop**
exercise on Home lets you practice this separately.

## 4. Save it

<kbd>Ctrl/⌘</kbd>+<kbd>S</kbd> writes a `.json` file wherever you choose. It is
plain text; see [Diagram file format](./file-format.md) if you want to read or
generate one.

## 5. Export a figure

Press <kbd>E</kbd> for the export panel, choose **SVG** or **PDF**, set the
figure size, and click **Export**. [Exporting](./exporting.md) covers the frame,
the scale, and the font controls in full.

## Next

- [Elements](./elements.md) — groups, partitions, and collapsing
- [Processes](./processes.md) — drawing the solution procedure over the matrix
- [Keyboard shortcuts](./keyboard-shortcuts.md)
