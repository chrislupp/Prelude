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

const mockSaveDialog = vi.fn();
const mockWriteTextFile = vi.fn();
const mockWriteBinaryFile = vi.fn();
vi.mock("./desktop", () => ({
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
