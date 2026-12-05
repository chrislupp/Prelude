// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp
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
