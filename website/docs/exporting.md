---
id: exporting
title: Exporting
sidebar_position: 10
---

# Exporting

Prelude exports a **figure**, not a screenshot of the app: you state the size the
figure has to be, place the diagram inside that frame, and get an SVG or a PDF
at exactly those dimensions.

Press <kbd>E</kbd> for export mode. The canvas dims, a white **figure frame**
appears over the diagram, and the export panel opens at the bottom right.
Prelude centers the diagram and scales it down as needed to leave a margin.
On desktop and iPad, **Fit to page** repeats this after you change the page size
or crop. It links the labels to the diagram so they scale together.
Select **Auto-fit on page resize** to fit now and whenever the page size changes.
Dragging the frame or adjusting scale, font size or the font link turns it off.

The panel warns if the page will crop your diagram or if the effective font
size falls below 8 pt. You can still export the figure.

## The frame

The frame is the page your figure will occupy. Drag its edge to move it over the
part of the diagram you want. What falls inside the frame is what gets exported.

- **Width and height** set the figure's real size, in **inches**, **millimetres**,
  or **centimetres**. Changing the unit converts the numbers rather than
  reinterpreting them.
- **Center** positions the diagram in the frame horizontally or vertically.

## Scale and text

- **Scale** enlarges or reduces the diagram inside the frame without changing
  the frame itself. Use it to fit more of the diagram onto a fixed figure size.
- **Font** sets the label size in points, so you can match the body text of the
  document the figure is going into.
- The **link** button ties the font to the scale. Linked, text shrinks with the
  diagram and the drawing keeps its proportions; unlinked, the font size is
  absolute and stays legible however far the diagram is scaled down.

## Format

| Format | Use it for |
| --- | --- |
| **SVG** | Vector, editable afterwards, and what LaTeX and Word both accept via conversion. |
| **PDF** | Vector, and drops straight into a LaTeX document with `\includegraphics`. |

**Export** opens a save dialog. Exports are rendered on white regardless of the
theme you were editing in, so a figure made in dark mode still prints correctly.

<kbd>Esc</kbd> leaves export mode without exporting anything.
