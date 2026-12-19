---
id: styling
title: Diagram styles
sidebar_position: 9
---

# Diagram styles

A **diagram style** decides what the drawing looks like: the colour of each
element type, the boundary of a group or partition, the connection lines and
coupling points, the process lines, the text, and the shape of the boxes
themselves — how round the corners are, how heavy the stroke is, and how much
room a label gets.

Three styles ship with Prelude:

| Style | For |
| --- | --- |
| **Prelude Classic** | The default: the augmented-N2 palette, rounded boxes. |
| **Ink & Paper** | Greyscale, hairline strokes, squared corners — for a paper that prints in black and white. |
| **Vivid** | Saturated colours and heavier strokes — for a slide seen from the back of a room. |

Apply one from the diagram-style panel in **Settings**. Edit any value and the
style becomes yours; save it under a name to keep it, and it joins the list
alongside the built-ins.

An unedited built-in style is re-read from the app each time, so a style that
gains a setting in a new release reaches the diagrams already using it. An
edited style is left exactly as you saved it.

A style applies to the app, not to one file — it is how *you* want diagrams
drawn. A diagram file can also carry its own `style` block, which is what makes
a file look the same for whoever opens it; see
[Diagram file format](./file-format.md).

## App appearance

Choose a light or dark theme in **Settings → Appearance**. The canvas follows
the theme. Exports always use a white page.

On desktop and iPad, select **Show labels under toolbar icons** in Appearance
to add small captions to the editor toolbar. Labels start off.
