// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { exportSVG } from "mdo-n2";
import type { N2Data } from "mdo-n2";
import { create } from "d3";
import { saveDialog, writeTextFile, writeBinaryFile } from "./desktop";
import { svgToPdfBytes } from "./svgToPdf";

export async function downloadSVG(data: N2Data) {
  const filePath = await saveDialog({
    title: "Export SVG",
    defaultPath: "n2-diagram.svg",
    filters: [{ name: "SVG Image", extensions: ["svg"] }],
  });
  if (!filePath) return;

  const svgString = exportSVG(data, { padding: 50, background: "#ffffff" });
  await writeTextFile(filePath, svgString);
}

export async function downloadPDF(data: N2Data) {
  const filePath = await saveDialog({
    title: "Export PDF",
    defaultPath: "n2-diagram.pdf",
    filters: [{ name: "PDF Document", extensions: ["pdf"] }],
  });
  if (!filePath) return;

  const svgString = exportSVG(data, { padding: 50, background: "#ffffff" });
  await writeBinaryFile(filePath, await svgToPdfBytes(svgString));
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
  const filePath = await saveDialog({
    title: "Export SVG",
    defaultPath: "n2-diagram.svg",
    filters: [{ name: "SVG Image", extensions: ["svg"] }],
  });
  if (!filePath) return;

  const svgString = renderFrameSVG(data, frame, figureSizePt, diagramScale, linkFontToScale);
  await writeTextFile(filePath, svgString);
}

export async function downloadFramePDF(
  data: N2Data,
  frame: ExportFrame,
  figureSizePt: FigureSize,
  diagramScale = 1,
  linkFontToScale = true,
): Promise<void> {
  const filePath = await saveDialog({
    title: "Export PDF",
    defaultPath: "n2-diagram.pdf",
    filters: [{ name: "PDF Document", extensions: ["pdf"] }],
  });
  if (!filePath) return;

  const svgString = renderFrameSVG(data, frame, figureSizePt, diagramScale, linkFontToScale);
  await writeBinaryFile(filePath, await svgToPdfBytes(svgString));
}
