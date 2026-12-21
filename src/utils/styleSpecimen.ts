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

import type { N2StyleInput } from "mdo-n2";
import type { BoundaryStyle } from "./styleTemplates";
import { previewDataUrl, renderDiagramPreview } from "./diagramPreview";
import { STYLE_SAMPLE_DIAGRAM } from "./styleSample";

/** Shared specimen input, renderer, crop and theme semantics for DOM and UIKit. */
export function renderStyleSpecimen(style: N2StyleInput, boundary: BoundaryStyle, dark: boolean, background: string) {
  return renderDiagramPreview(STYLE_SAMPLE_DIAGRAM, { style, container: boundary, dark, background, minExtent: { width: 0, height: 0 } });
}
/** Only the trusted specimen producer can supply this rasterizer's SVG. */
export async function renderStyleSpecimenPNG(style: N2StyleInput, boundary: BoundaryStyle, dark: boolean, background: string, width: number, height: number, signal: AbortSignal): Promise<string | null> {
  if (signal.aborted || !Number.isInteger(width) || !Number.isInteger(height) || width < 64 || width > 1024 || height < 64 || height > 768) return null;
  await document.fonts?.ready;
  if (signal.aborted) return null;
  const svg = renderStyleSpecimen(style, boundary, dark, background);
  if (!svg) return null;
  return new Promise(resolve => {
    const image = new Image();
    const finish = (png: string | null) => { clearTimeout(timer); signal.removeEventListener("abort", abort); image.onload = null; image.onerror = null; resolve(png); };
    const abort = () => { image.src = ""; finish(null); };
    const timer = setTimeout(() => finish(null), 10000);
    signal.addEventListener("abort", abort, { once: true });
    image.onerror = () => finish(null);
    image.onload = () => {
      try {
        if (signal.aborted || !image.naturalWidth || !image.naturalHeight) { finish(null); return; }
        const canvas = document.createElement("canvas"); canvas.width = width; canvas.height = height;
        const context = canvas.getContext("2d");
        if (!context) { finish(null); return; }
        context.fillStyle = background; context.fillRect(0, 0, width, height);
        const scale = Math.min(width / image.naturalWidth, height / image.naturalHeight);
        const w = image.naturalWidth * scale, h = image.naturalHeight * scale;
        context.drawImage(image, (width - w) / 2, (height - h) / 2, w, h);
        const png = canvas.toDataURL("image/png").split(",")[1];
        finish(png?.length <= 2_000_000 ? png : null);
      } catch { finish(null); }
    };
    image.src = previewDataUrl(svg);
  });
}
