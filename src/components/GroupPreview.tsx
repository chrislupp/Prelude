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
import { useTheme } from "../context/ThemeContext";
import { useDiagramStyle } from "../context/DiagramStyleContext";
import { renderDiagramPreview, previewDataUrl } from "../utils/diagramPreview";

interface GroupPreviewProps {
  /** The group file, as text. */
  content: string;
  /**
   * A shelf of previews shares one scale, so a small group does not fill its
   * tile as completely as a large one. A lone preview crops tight instead —
   * there is nothing beside it to keep a scale with.
   */
  crop?: boolean;
  className?: string;
}

/**
 * Draws a saved group the way the canvas would draw it, through the same
 * renderer the recent-files shelf uses.
 *
 * The markup goes through an `<img>` rather than into the page: it is derived
 * from a file on disk, and an image is an inert box for it.
 */
export default function GroupPreview({ content, crop = false, className = "" }: GroupPreviewProps) {
  const { theme, tokens } = useTheme();
  const { styleInput } = useDiagramStyle();

  const svg = useMemo(
    () =>
      renderDiagramPreview(content, {
        style: styleInput,
        background: tokens.chrome[950],
        dark: theme === "dark",
        ...(crop ? { minExtent: { width: 0, height: 0 } } : {}),
      }),
    [content, styleInput, theme, tokens, crop],
  );

  if (!svg) {
    return (
      <span
        className={`flex items-center justify-center text-chrome-600 ${className}`}
        data-testid="group-preview-empty"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.25}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className="h-7 w-7"
        >
          <rect x="3" y="3" width="18" height="18" rx="2" />
          <path d="M3 9h18M9 9v12" />
        </svg>
      </span>
    );
  }

  return (
    <img
      src={previewDataUrl(svg)}
      alt=""
      draggable={false}
      data-testid="group-preview"
      className={`object-contain ${className}`}
    />
  );
}
