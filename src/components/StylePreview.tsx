// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useMemo } from "react";
import type { N2StyleInput } from "mdo-n2";
import { useTheme } from "../context/ThemeContext";
import { previewDataUrl, renderDiagramPreview } from "../utils/diagramPreview";
import { STYLE_SAMPLE_DIAGRAM } from "../utils/styleSample";
import type { BoundaryStyle } from "../utils/styleTemplates";

/**
 * The surface a light-appearance preview is drawn on.
 *
 * White rather than `chrome-950`, which is what the light canvas uses and is a
 * pale grey: white is the sheet a diagram style is designed against — mdo-n2's
 * element colors are tuned for it and exports carry it — so a grey one shows
 * the style against a background it will never actually be printed on. The dark
 * appearance keeps the canvas's own color, which is the whole point of it.
 */
const LIGHT_SHEET = "#ffffff";

interface StylePreviewProps {
  style: N2StyleInput;
  boundary: BoundaryStyle;
  /** Sizing for the frame the drawing is fitted into. */
  className?: string;
  testId?: string;
}

/**
 * The specimen diagram drawn in one particular style — the picture a style
 * choice is actually made from. A row of color swatches says what a style
 * contains; this says what it looks like, which is the only question being
 * asked here.
 *
 * The style is passed in rather than read from context, because the main use is
 * previewing a style that is *not* applied: a template card has to show what
 * choosing it would do. The appearance still comes from context: light and dark
 * are two different surfaces to look at a style on, and the preview is only
 * useful if it is the one currently in front of you.
 *
 * Cropped tight (`minExtent` zeroed) instead of framed against the thumbnail
 * floor: a preview standing alone has no neighbours to keep a scale with, so
 * the empty margin the floor leaves would only shrink the drawing.
 */
export default function StylePreview({ style, boundary, className = "", testId }: StylePreviewProps) {
  const { theme, tokens } = useTheme();
  const dark = theme === "dark";
  const sheet = dark ? tokens.chrome[950] : LIGHT_SHEET;

  const svg = useMemo(
    () =>
      renderDiagramPreview(STYLE_SAMPLE_DIAGRAM, {
        style,
        container: boundary,
        background: sheet,
        dark,
        minExtent: { width: 0, height: 0 },
      }),
    [style, boundary, sheet, dark],
  );

  return (
    <span
      className={`flex items-center justify-center overflow-hidden ${className}`}
      style={{ background: sheet }}
      data-testid={testId}
    >
      {svg ? (
        // Shown through <img> for the same reason a recent-file thumbnail is:
        // the markup stays inert, and none of its styling can reach the page.
        <img src={previewDataUrl(svg)} alt="" draggable={false} className="h-full w-full object-contain" />
      ) : null}
    </span>
  );
}
