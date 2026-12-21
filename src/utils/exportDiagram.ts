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

import { exportSVG } from "mdo-n2";
import type { N2Data } from "mdo-n2";
import { create, select } from "d3";
import { applyDiagramStyle } from "./diagramStyle";
import { canExportDocuments, exportDocument, saveDialog, writeTextFile, writeBinaryFile } from "./desktop";
import { svgToPdfBytes } from "./svgToPdf";

const FORMATS = {
  svg: { title: "Export SVG", name: "n2-diagram.svg", filter: { name: "SVG Image", extensions: ["svg"] } },
  pdf: { title: "Export PDF", name: "n2-diagram.pdf", filter: { name: "PDF Document", extensions: ["pdf"] } },
};

/**
 * Asks where the figure goes, then writes it. A host that exports rather than
 * saves in place (iPadOS, iOS) can only offer the file once it exists, so there
 * the figure is made first and handed over whole.
 */
async function saveFigure(format: keyof typeof FORMATS, make: () => string | Promise<Uint8Array>, stem?: string) {
  const { title, name: fallback, filter } = FORMATS[format];
  const name = stem ? `${stem}.${format}` : fallback;
  if (canExportDocuments()) {
    await exportDocument(name, await make());
    return;
  }
  const filePath = await saveDialog({ title, defaultPath: name, filters: [filter] });
  if (!filePath) return;
  const contents = await make();
  if (typeof contents === "string") await writeTextFile(filePath, contents);
  else await writeBinaryFile(filePath, contents);
  return filePath.split(/[\\/]/).pop();
}

export async function downloadSVG(data: N2Data) {
  await saveFigure("svg", () => exportSVG(data, { padding: 50, background: "#ffffff" }));
}

export async function downloadPDF(data: N2Data) {
  await saveFigure("pdf", () => svgToPdfBytes(exportSVG(data, { padding: 50, background: "#ffffff" })));
}

interface ExportFrame {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface FigureSize {
  width: number;
  height: number;
}

/** Keep each label's own size (including smaller group names) when unlinked. */
export function holdTextSize(group: SVGGElement, scale: number) {
  const originals = Array.from(group.querySelectorAll("text"), text => {
    const size = text.style.fontSize;
    text.style.fontSize = `${parseFloat(size || "14") / scale}px`;
    return { text, size };
  });
  return () => { for (const { text, size } of originals) text.style.fontSize = size; };
}

function renderFrameSVG(
  data: N2Data,
  frame: ExportFrame,
  figureSizePt: FigureSize,
  diagramScale: number,
  linkFontToScale: boolean,
): string {
  const prevExportMode = data.isExportMode;
  const prevDark = data.isDarkMode;
  const svg = create("svg");
  // Name tabs measure real text. Detached SVG text measures zero in Chromium.
  const holder = document.createElement("div");
  holder.style.cssText = "position:fixed;left:-100000px;visibility:hidden";
  holder.append(svg.node()!);
  document.body.append(holder);
  try {
    data.isExportMode = true;
    data.isDarkMode = false;
    const g = svg.append("g");
    if (diagramScale !== 1) {
      const cx = frame.x + frame.w / 2;
      const cy = frame.y + frame.h / 2;
      g.attr("transform", `translate(${cx},${cy}) scale(${diagramScale}) translate(${-cx},${-cy})`);
    }
    data.createDiagram(0, 0, g);
    applyDiagramStyle(select(g.node()!), data, false);
    g.selectAll(".group-name-tab rect").remove();
    if (!linkFontToScale && diagramScale !== 1) holdTextSize(g.node()!, diagramScale);

    svg
      .attr("xmlns", "http://www.w3.org/2000/svg")
      .attr("width", `${figureSizePt.width}pt`)
      .attr("height", `${figureSizePt.height}pt`)
      .attr("viewBox", `${frame.x} ${frame.y} ${frame.w} ${frame.h}`);

    // Background rect covering the viewBox
    svg
      .insert("rect", ":first-child")
      .attr("x", frame.x)
      .attr("y", frame.y)
      .attr("width", frame.w)
      .attr("height", frame.h)
      .attr("fill", "#ffffff");

    const node = svg.node();
    if (!node) throw new Error("Failed to create SVG element");
    return new XMLSerializer().serializeToString(node);
  } finally {
    holder.remove();
    data.isDarkMode = prevDark;
    data.isExportMode = prevExportMode;
  }
}

export async function downloadFrameSVG(
  data: N2Data,
  frame: ExportFrame,
  figureSizePt: FigureSize,
  diagramScale = 1,
  linkFontToScale = true,
  stem?: string,
) {
  const contents = renderFrameSVG(data, frame, figureSizePt, diagramScale, linkFontToScale);
  return saveFigure("svg", () => contents, stem);
}

export async function downloadFramePDF(
  data: N2Data,
  frame: ExportFrame,
  figureSizePt: FigureSize,
  diagramScale = 1,
  linkFontToScale = true,
  stem?: string,
) {
  const contents = renderFrameSVG(data, frame, figureSizePt, diagramScale, linkFontToScale);
  return saveFigure("pdf", () => svgToPdfBytes(contents), stem);
}
