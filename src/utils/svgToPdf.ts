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

import { jsPDF } from "jspdf";
import "svg2pdf.js";

/** Reads an SVG's intrinsic pixel size, falling back to its viewBox. */
function svgSize(svg: SVGSVGElement): { width: number; height: number } {
  const w = parseFloat(svg.getAttribute("width") ?? "");
  const h = parseFloat(svg.getAttribute("height") ?? "");
  if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) return { width: w, height: h };

  const vb = svg.getAttribute("viewBox");
  if (vb) {
    const [, , vw, vh] = vb.split(/[\s,]+/).map(Number);
    if (Number.isFinite(vw) && Number.isFinite(vh) && vw > 0 && vh > 0) return { width: vw, height: vh };
  }
  return { width: 800, height: 600 };
}

/**
 * Renders an SVG string to PDF bytes entirely in the renderer (no native code).
 * svg2pdf.js needs the SVG mounted in a live DOM to resolve geometry/styles, so
 * the element is attached off-screen for the duration of the conversion.
 */
export async function svgToPdfBytes(svgString: string): Promise<Uint8Array> {
  const parsed = new DOMParser().parseFromString(svgString, "image/svg+xml");
  const svg = document.importNode(parsed.documentElement, true) as unknown as SVGSVGElement;

  const { width, height } = svgSize(svg);

  // jsPDF already uses points. Keep svg2pdf from converting the root's
  // physical units a second time, and map Arial to its built-in equivalent.
  svg.setAttribute("width", String(width));
  svg.setAttribute("height", String(height));
  for (const text of svg.querySelectorAll("text")) {
    if (/^(?:["']?Arial["']?|sans-serif)(?:,|$)/i.test(text.style.fontFamily)) {
      text.style.fontFamily = "helvetica";
      // jsPDF has regular and bold. A CSS weight like 500 otherwise
      // requests a nonexistent face and silently falls back to Times.
      const weight = parseInt(text.style.fontWeight, 10);
      if (Number.isFinite(weight)) text.style.fontWeight = weight >= 600 ? "bold" : "normal";
    }
  }

  const holder = document.createElement("div");
  holder.style.position = "fixed";
  holder.style.left = "-100000px";
  holder.style.top = "0";
  holder.style.opacity = "0";
  holder.style.pointerEvents = "none";
  holder.appendChild(svg);
  document.body.appendChild(holder);

  try {
    const doc = new jsPDF({
      orientation: width >= height ? "landscape" : "portrait",
      unit: "pt",
      format: [width, height],
    });
    await doc.svg(svg, { x: 0, y: 0, width, height });
    return new Uint8Array(doc.output("arraybuffer"));
  } finally {
    document.body.removeChild(holder);
  }
}
