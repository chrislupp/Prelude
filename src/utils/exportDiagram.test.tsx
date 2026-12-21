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

import { describe, it, expect, vi, beforeEach } from "vitest";
import { N2Data, N2Element } from "mdo-n2";
import { TUTORIALS } from "../tutorials";
import { downloadSVG, downloadPDF, downloadFrameSVG, downloadFramePDF } from "./exportDiagram";

vi.mock("mdo-n2", async () => {
  const actual = await vi.importActual<typeof import("mdo-n2")>("mdo-n2");
  return {
    ...actual,
    exportSVG: vi.fn(() => '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300"><rect width="100%" height="100%" fill="#ffffff"/></svg>'),
  };
});

const mockSaveDialog = vi.fn();
const mockWriteTextFile = vi.fn();
const mockWriteBinaryFile = vi.fn();
const mockCanExport = vi.fn(() => false);
const mockExportDocument = vi.fn();
vi.mock("./desktop", () => ({
  canExportDocuments: () => mockCanExport(),
  exportDocument: (...args: unknown[]) => mockExportDocument(...args),
  saveDialog: (...args: unknown[]) => mockSaveDialog(...args),
  writeTextFile: (...args: unknown[]) => mockWriteTextFile(...args),
  writeBinaryFile: (...args: unknown[]) => mockWriteBinaryFile(...args),
}));

const mockSvgToPdfBytes = vi.fn();
vi.mock("./svgToPdf", () => ({
  svgToPdfBytes: (...args: unknown[]) => mockSvgToPdfBytes(...args),
}));

beforeEach(() => {
  vi.clearAllMocks();
  mockCanExport.mockReturnValue(false);
});

// iPadOS and iOS cannot name a location before the file exists
describe("on a host that exports instead of saving", () => {
  it("hands the SVG to the export picker without a save dialog", async () => {
    mockCanExport.mockReturnValue(true);
    await downloadSVG(new N2Data());
    expect(mockSaveDialog).not.toHaveBeenCalled();
    expect(mockExportDocument).toHaveBeenCalledWith("n2-diagram.svg", expect.stringContaining("<svg"));
  });

  it("hands the PDF over as bytes", async () => {
    mockCanExport.mockReturnValue(true);
    const bytes = new Uint8Array([37, 80, 68, 70]);
    mockSvgToPdfBytes.mockResolvedValue(bytes);
    await downloadPDF(new N2Data());
    expect(mockSaveDialog).not.toHaveBeenCalled();
    expect(mockExportDocument).toHaveBeenCalledWith("n2-diagram.pdf", bytes);
  });
});

describe("downloadSVG", () => {
  it("shows save dialog and writes SVG file", async () => {
    mockSaveDialog.mockResolvedValue("/tmp/diagram.svg");
    mockWriteTextFile.mockResolvedValue(undefined);

    const data = new N2Data();
    await downloadSVG(data);

    expect(mockSaveDialog).toHaveBeenCalledWith(expect.objectContaining({
      defaultPath: "n2-diagram.svg",
      filters: [{ name: "SVG Image", extensions: ["svg"] }],
    }));
    expect(mockWriteTextFile).toHaveBeenCalledWith(
      "/tmp/diagram.svg",
      expect.stringContaining("<svg"),
    );
  });

  it("does nothing when user cancels the dialog", async () => {
    mockSaveDialog.mockResolvedValue(null);

    const data = new N2Data();
    await downloadSVG(data);

    expect(mockWriteTextFile).not.toHaveBeenCalled();
  });
});

describe("downloadPDF", () => {
  it("shows save dialog and writes PDF bytes from the SVG", async () => {
    mockSaveDialog.mockResolvedValue("/tmp/diagram.pdf");
    const bytes = new Uint8Array([1, 2, 3]);
    mockSvgToPdfBytes.mockResolvedValue(bytes);
    mockWriteBinaryFile.mockResolvedValue(undefined);

    const data = new N2Data();
    await downloadPDF(data);

    expect(mockSaveDialog).toHaveBeenCalledWith(expect.objectContaining({
      defaultPath: "n2-diagram.pdf",
      filters: [{ name: "PDF Document", extensions: ["pdf"] }],
    }));
    expect(mockSvgToPdfBytes).toHaveBeenCalledWith(expect.stringContaining("<svg"));
    expect(mockWriteBinaryFile).toHaveBeenCalledWith("/tmp/diagram.pdf", bytes);
  });

  it("does nothing when user cancels the dialog", async () => {
    mockSaveDialog.mockResolvedValue(null);

    const data = new N2Data();
    await downloadPDF(data);

    expect(mockSvgToPdfBytes).not.toHaveBeenCalled();
    expect(mockWriteBinaryFile).not.toHaveBeenCalled();
  });
});

describe("publication output", () => {
  it.each(["svg", "pdf"])("uses the preview styling, point dimensions and document name for %s", async format => {
    const data = TUTORIALS[0].diagram();
    data.isDarkMode = true;
    mockSaveDialog.mockResolvedValue(`/tmp/Proof.${format}`);
    mockSvgToPdfBytes.mockResolvedValue(new Uint8Array([1]));
    const save = format === "svg" ? downloadFrameSVG : downloadFramePDF;
    const name = await save(data, { x: 17, y: -36, w: 468, h: 324 }, { width: 468, height: 324 }, 0.88, true, "Wing");
    expect(name).toBe(`Proof.${format}`);
    expect(mockSaveDialog).toHaveBeenCalledWith(expect.objectContaining({ defaultPath: `Wing.${format}` }));
    const source = format === "svg" ? mockWriteTextFile.mock.calls[0][1] : mockSvgToPdfBytes.mock.calls[0][0];
    const doc = new DOMParser().parseFromString(source, "image/svg+xml");
    expect(doc.documentElement.getAttribute("width")).toBe("468pt");
    expect(doc.documentElement.getAttribute("height")).toBe("324pt");
    expect(doc.querySelector(".group-name-tab text")?.textContent).toBe("Multidisciplinary Analysis");
    expect(doc.querySelector<SVGRectElement>("#mda")?.style.strokeDasharray).toBeTruthy();
    expect(doc.querySelector(".group-name-tab rect")).toBeNull();
    expect(data.isDarkMode).toBe(true);
  });

  it("reports no filename after cancellation", async () => {
    mockSaveDialog.mockResolvedValue(null);
    expect(await downloadFrameSVG(new N2Data(), { x: 0, y: 0, w: 12, h: 12 }, { width: 12, height: 12 })).toBeUndefined();
    expect(mockWriteTextFile).not.toHaveBeenCalled();
  });
});

describe("downloadFrameSVG font/scale linking", () => {
  function oneElementData() {
    const data = new N2Data();
    data.disciplines.push(new N2Element("Aero", "aero", "explicit"));
    return data;
  }
  const frame = { x: 0, y: 0, w: 400, h: 300 };
  const figureSizePt = { width: 400, height: 300 };

  async function exportedSVG(scale: number, link: boolean): Promise<Document> {
    mockSaveDialog.mockResolvedValue("/tmp/diagram.svg");
    mockWriteTextFile.mockResolvedValue(undefined);
    await downloadFrameSVG(oneElementData(), frame, figureSizePt, scale, link);
    const written = mockWriteTextFile.mock.calls[0][1] as string;
    return new DOMParser().parseFromString(written, "image/svg+xml");
  }

  it("scales the frame to the exact export region via viewBox", async () => {
    const doc = await exportedSVG(1, true);
    expect(doc.querySelector("svg")!.getAttribute("viewBox")).toBe("0 0 400 300");
  });

  it("leaves text to grow with the diagram when linked", async () => {
    const doc = await exportedSVG(2, true);
    expect(doc.querySelector("g[transform*='scale(2)']")).not.toBeNull();
    // Font is untouched (14px default) — the scale transform enlarges it
    expect(doc.querySelector("text")!.style.fontSize).toBe("14px");
  });

  it("counter-scales text to hold its point size when unlinked", async () => {
    const doc = await exportedSVG(2, false);
    // 14 / 2 = 7px, so after the 2x transform it prints back at 14pt
    expect(doc.querySelector("text")!.style.fontSize).toBe("7px");
  });
});
