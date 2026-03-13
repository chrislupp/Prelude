import { exportSVG } from "mdo-n2";
import type { N2Data } from "mdo-n2";
import { save } from "@tauri-apps/plugin-dialog";
import { writeTextFile } from "@tauri-apps/plugin-fs";
import { invoke } from "@tauri-apps/api/core";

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
