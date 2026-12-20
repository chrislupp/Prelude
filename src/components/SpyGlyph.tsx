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

import type { SpyMatrix } from "../utils/spyMatrix";

interface SpyGlyphProps {
  matrix: SpyMatrix;
  /** Edge length in CSS pixels. */
  size?: number;
  className?: string;
}

/**
 * A model's coupling matrix as a mark: the diagonal in muted ink, feed-forward
 * couplings above it in full ink, and feedback below it in the accent — the
 * part of a model an engineer looks for first. Drawn wherever a model is
 * named, so a diagram is recognised by its structure before its filename is
 * read.
 *
 * Decorative beside a name that already identifies the model, so it is hidden
 * from assistive technology; the size in elements is given as text next to it.
 */
export default function SpyGlyph({ matrix, size = 28, className = "" }: SpyGlyphProps) {
  const { n, cells } = matrix;
  // One unit per cell; the gap closes as the matrix grows so a large model
  // still reads as a texture rather than a grey square.
  const gap = n <= 8 ? 0.18 : n <= 16 ? 0.12 : 0.04;
  const side = 1 - gap;
  const inset = gap / 2;
  return (
    <svg
      viewBox={`0 0 ${n} ${n}`}
      width={size}
      height={size}
      aria-hidden="true"
      shapeRendering={n > 16 ? "crispEdges" : undefined}
      className={`shrink-0 ${className}`}
      data-testid="spy-glyph"
    >
      {Array.from({ length: n }, (_, i) => (
        <rect key={`d${i}`} x={i + inset} y={i + inset} width={side} height={side} rx={n <= 16 ? 0.14 : 0} className="fill-chrome-500" />
      ))}
      {cells.map(([row, col]) => (
        <rect
          key={`${row}:${col}`}
          x={col + inset}
          y={row + inset}
          width={side}
          height={side}
          rx={n <= 16 ? 0.14 : 0}
          className={row > col ? "fill-accent-500" : "fill-chrome-100"}
        />
      ))}
    </svg>
  );
}
