---
title: Export a figure
---

# Export a figure

Choose **Export** in the toolbar. The white page shows what will appear in
the file. The editor controls stay outside the figure. Keep a [JSON copy](./files.md)
if you plan to edit the diagram later.

## Size a figure for a paper

Suppose you have 4.5 inches of space for the [solver loop](./processes.md).

1. Choose **PDF** for a document that accepts PDF figures, or **SVG** to edit the vector artwork in another application.
2. Set the unit to **in**, then enter **4.5** for width and **2.5** for height. You can also use millimeters or centimeters.
3. Choose **Fit to page** to center the drawing with a margin. Turn on **Auto-fit on page resize** to keep fitting as you try other dimensions.
4. Check the labels and outer edges in the preview. Choose **Export** at the bottom of the panel and select a destination.

[![PDF export of the loop with width 4.5 inches, height 2.5 inches, and Auto-fit on page resize checked.](./img/export.png)](./img/export.png)

## Fix a cropped diagram or small text

- **Part of the diagram is missing** — choose **Fit to page** or reduce **Scale**. Scale changes the drawing inside the page without changing the page dimensions.
- **The labels are too small** — unlink **Font** from **Scale** with the chain button. Enter a size in points and check that the labels fit. Prelude warns below 8 pt.
- **The page includes too much space** — adjust the page dimensions or drag the frame edge to position the crop. Use **Center** to align the drawing horizontally or vertically.

Manually moving the frame or changing the scale, font, or link turns off
auto-fit. **Fit to page** links the font and scale again. Check the preview
after each adjustment. You can export with a warning or press Escape to cancel.
