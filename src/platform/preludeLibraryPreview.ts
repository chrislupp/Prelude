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

import { renderDiagramPreview, previewDataUrl } from "../utils/diagramPreview";
import type { PreviewOptions } from "../utils/diagramPreview";

/** Renderer/D3 owns all geometry. Native receives a bounded PNG, never markup or a URL. */
export async function renderLibraryPNG(content: string, options: PreviewOptions): Promise<string | null> {
  await document.fonts?.ready;
  const svg = renderDiagramPreview(content, options);
  if (!svg) return null;
  return new Promise(resolve => {
    const image = new Image();
    const timer = setTimeout(() => { image.onload = null; image.onerror = null; resolve(null); }, 10000);
    const finish = (png: string | null) => { clearTimeout(timer); image.onload = null; image.onerror = null; resolve(png); };
    image.onerror = () => finish(null);
    image.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = 640; canvas.height = 480;
        const context = canvas.getContext("2d");
        if (!context || !image.naturalWidth || !image.naturalHeight) { finish(null); return; }
        context.fillStyle = options.background; context.fillRect(0, 0, 640, 480);
        const scale = Math.min(640 / image.naturalWidth, 480 / image.naturalHeight);
        const width = image.naturalWidth * scale, height = image.naturalHeight * scale;
        context.drawImage(image, (640 - width) / 2, (480 - height) / 2, width, height);
        const png = canvas.toDataURL("image/png").split(",")[1];
        finish(png?.length <= 2_000_000 ? png : null);
      } catch { finish(null); }
    };
    image.src = previewDataUrl(svg);
  });
}
