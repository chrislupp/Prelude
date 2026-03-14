import { exportSVG } from "mdo-n2";
import type { N2Data } from "mdo-n2";
import { save } from "@tauri-apps/plugin-dialog";
import { writeTextFile } from "@tauri-apps/plugin-fs";
import { invoke } from "@tauri-apps/api/core";
import { create } from "d3";

export async function downloadSVG(data: N2Data) {
  const filePath = await save({
    title: "Export SVG",
    defaultPath: "n2-diagram.svg",
    filters: [{ name: "SVG Image", extensions: ["svg"] }],
  });
  if (!filePath) return;

  const svgString = exportSVG(data, { padding: 50, background: "#ffffff" });
  await writeTextFile(filePath, svgString);
}

export async function downloadPDF(data: N2Data) {
  const filePath = await save({
    title: "Export PDF",
    defaultPath: "n2-diagram.pdf",
    filters: [{ name: "PDF Document", extensions: ["pdf"] }],
  });
  if (!filePath) return;

  const svgString = exportSVG(data, { padding: 50, background: "#ffffff" });
  await invoke("svg_to_pdf", { svg: svgString, path: filePath });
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

function renderFrameSVG(data: N2Data, frame: ExportFrame, figureSizePt: FigureSize): string {
  const prevExportMode = data.isExportMode;
  data.isExportMode = true;

  try {
    const svg = create("svg");
    data.createDiagram(0, 0, svg);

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
): Promise<void> {
  const filePath = await save({
    title: "Export SVG",
    defaultPath: "n2-diagram.svg",
    filters: [{ name: "SVG Image", extensions: ["svg"] }],
  });
  if (!filePath) return;

  const svgString = renderFrameSVG(data, frame, figureSizePt);
  await writeTextFile(filePath, svgString);
}

export async function downloadFramePDF(
  data: N2Data,
  frame: ExportFrame,
  figureSizePt: FigureSize,
): Promise<void> {
  const filePath = await save({
    title: "Export PDF",
    defaultPath: "n2-diagram.pdf",
    filters: [{ name: "PDF Document", extensions: ["pdf"] }],
  });
  if (!filePath) return;

  const svgString = renderFrameSVG(data, frame, figureSizePt);
  await invoke("svg_to_pdf", { svg: svgString, path: filePath });
}
