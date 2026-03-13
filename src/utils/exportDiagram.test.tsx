import { describe, it, expect, vi, beforeEach } from "vitest";
import { N2Data } from "mdo-n2";
import { downloadSVG, downloadPDF } from "./exportDiagram";

vi.mock("mdo-n2", async () => {
  const actual = await vi.importActual<typeof import("mdo-n2")>("mdo-n2");
  return {
    ...actual,
    exportSVG: vi.fn(() => '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300"><rect width="100%" height="100%" fill="#ffffff"/></svg>'),
  };
});

const mockSave = vi.fn();
vi.mock("@tauri-apps/plugin-dialog", () => ({
  save: (...args: unknown[]) => mockSave(...args),
}));

const mockWriteTextFile = vi.fn();
vi.mock("@tauri-apps/plugin-fs", () => ({
  writeTextFile: (...args: unknown[]) => mockWriteTextFile(...args),
}));

const mockInvoke = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => mockInvoke(...args),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("downloadSVG", () => {
  it("shows save dialog and writes SVG file", async () => {
    mockSave.mockResolvedValue("/tmp/diagram.svg");
    mockWriteTextFile.mockResolvedValue(undefined);

    const data = new N2Data();
    await downloadSVG(data);

    expect(mockSave).toHaveBeenCalledWith(expect.objectContaining({
      defaultPath: "n2-diagram.svg",
      filters: [{ name: "SVG Image", extensions: ["svg"] }],
    }));
    expect(mockWriteTextFile).toHaveBeenCalledWith(
      "/tmp/diagram.svg",
      expect.stringContaining("<svg"),
    );
  });

  it("does nothing when user cancels the dialog", async () => {
    mockSave.mockResolvedValue(null);

    const data = new N2Data();
    await downloadSVG(data);

    expect(mockWriteTextFile).not.toHaveBeenCalled();
  });
});

describe("downloadPDF", () => {
  it("shows save dialog and invokes Rust svg_to_pdf command", async () => {
    mockSave.mockResolvedValue("/tmp/diagram.pdf");
    mockInvoke.mockResolvedValue(undefined);

    const data = new N2Data();
    await downloadPDF(data);

    expect(mockSave).toHaveBeenCalledWith(expect.objectContaining({
      defaultPath: "n2-diagram.pdf",
      filters: [{ name: "PDF Document", extensions: ["pdf"] }],
    }));
    expect(mockInvoke).toHaveBeenCalledWith("svg_to_pdf", {
      svg: expect.stringContaining("<svg"),
      path: "/tmp/diagram.pdf",
    });
  });

  it("does nothing when user cancels the dialog", async () => {
    mockSave.mockResolvedValue(null);

    const data = new N2Data();
    await downloadPDF(data);

    expect(mockInvoke).not.toHaveBeenCalled();
  });
});
