// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { exportSVG } from "mdo-n2";
import type { N2Data } from "mdo-n2";
import { create } from "d3";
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
async function saveFigure(format: keyof typeof FORMATS, make: () => string | Promise<Uint8Array>) {
  const { title, name, filter } = FORMATS[format];
  if (canExportDocuments()) {
    await exportDocument(name, await make());
    return;
  }
  const filePath = await saveDialog({ title, defaultPath: name, filters: [filter] });
  if (!filePath) return;
  const contents = await make();
  if (typeof contents === "string") await writeTextFile(filePath, contents);
  else await writeBinaryFile(filePath, contents);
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

function renderFrameSVG(
  data: N2Data,
  frame: ExportFrame,
  figureSizePt: FigureSize,
  diagramScale: number,
  linkFontToScale: boolean,
): string {
  const prevExportMode = data.isExportMode;
  data.isExportMode = true;

  try {
    const svg = create("svg");

    // If scaling, wrap diagram content in a scale group centered on frame
    if (diagramScale !== 1) {
      const g = svg.append("g");
      const cx = frame.x + frame.w / 2;
      const cy = frame.y + frame.h / 2;
      g.attr(
        "transform",
        `translate(${cx},${cy}) scale(${diagramScale}) translate(${-cx},${-cy})`,
      );
      data.createDiagram(0, 0, g);
      // Unlinked: counter-scale text so its point size stays constant on paper.
      // Linked: leave text to scale with everything else (uniform diagram zoom).
      if (!linkFontToScale) {
        g.selectAll("text").each(function () {
          const textEl = this as SVGTextElement;
          const current = parseFloat(textEl.style.fontSize || "14");
          textEl.style.fontSize = `${current / diagramScale}px`;
        });
      }
    } else {
      data.createDiagram(0, 0, svg);
    }

    svg
      .attr("xmlns", "http://www.w3.org/2000/svg")
      .attr("width", figureSizePt.width)
      .attr("height", figureSizePt.height)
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
    data.isExportMode = prevExportMode;
  }
}

export async function downloadFrameSVG(
  data: N2Data,
  frame: ExportFrame,
  figureSizePt: FigureSize,
  diagramScale = 1,
  linkFontToScale = true,
): Promise<void> {
  const contents = renderFrameSVG(data, frame, figureSizePt, diagramScale, linkFontToScale);
  await saveFigure("svg", () => contents);
}

export async function downloadFramePDF(
  data: N2Data,
  frame: ExportFrame,
  figureSizePt: FigureSize,
  diagramScale = 1,
  linkFontToScale = true,
): Promise<void> {
  const contents = renderFrameSVG(data, frame, figureSizePt, diagramScale, linkFontToScale);
  await saveFigure("pdf", () => svgToPdfBytes(contents));
}
