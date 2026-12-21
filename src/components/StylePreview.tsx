/*
    Prelude: An augmented N2 diagram editor for multidisciplinary design
    optimization

    SPDX-License-Identifier: Apache-2.0
    Copyright 2026 Christopher Lupp

    Licensed under the Apache License, Version 2.0 (the "License");
    you may not use this file except in compliance with the License.
    You may obtain a copy of the License at

        http://www.apache.org/licenses/LICENSE-2.0

    Unless required by applicable law or agreed to in writing, software
    distributed under the License is distributed on an "AS IS" BASIS,
    WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
    See the License for the specific language governing permissions and
    limitations under the License.

    Distribution A: This work has been cleared for public release, distribution
    unlimited, case number: AFRL-2026-2487.

    The views expressed are those of the authors and do not reflect the
    official guidance or position of the United States Government, the
    Department of Defense or of the United States Air Force.

    Statement from DoD: The Appearance of external hyperlinks does not
    constitute endorsement by the United States Department of Defense (DoD) of
    the linked websites, of the information, products, or services contained
    therein. The DoD does not exercise any editorial, security, or other
    control over the information you may find at these locations.
*/

import { useMemo } from "react";
import type { N2StyleInput } from "mdo-n2";
import { useTheme } from "../context/ThemeContext";
import { previewDataUrl } from "../utils/diagramPreview";
import { renderStyleSpecimen } from "../utils/styleSpecimen";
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
      renderStyleSpecimen(style, boundary, dark, sheet),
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
