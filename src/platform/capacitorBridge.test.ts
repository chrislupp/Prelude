// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, it, expect, vi, beforeEach } from "vitest";
import { createCapacitorBridge, normalizePath } from "./capacitorBridge";
import { PlatformUnsupportedError } from "./types";

const fs = vi.hoisted(() => ({
  stat: vi.fn(),
  readFile: vi.fn(),
  writeFile: vi.fn(),
  deleteFile: vi.fn(),
  rmdir: vi.fn(),
  mkdir: vi.fn(),
  readdir: vi.fn(),
}));

vi.mock("@capacitor/filesystem", () => ({
  Filesystem: fs,
  Directory: { Documents: "DOCUMENTS" },
  Encoding: { UTF8: "utf8" },
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("normalizePath", () => {
  it.each([
    [["", ".prelude", "templates"], ".prelude/templates"],
    [["/a/b"], "a/b"],
    [["a//b", "c"], "a/b/c"],
    [["a", ".", "b"], "a/b"],
    [["a", "b", "..", "c"], "a/c"],
    [[""], ""],
  ])("collapses %j to %j", (parts, expected) => {
    expect(normalizePath(...parts)).toBe(expected);
  });

  // homeDir() is "" on this host, so every stored path arrives with a leading
  // empty segment. If that produced "/x" the sandbox lookups would all miss.
  it("makes a path built from homeDir() relative", () => {
    expect(normalizePath("", ".prelude", "recent.json")).toBe(".prelude/recent.json");
  });
});

describe("capacitor bridge", () => {
  it("has storage but no native dialogs and no updates", () => {
    expect(createCapacitorBridge().capabilities).toEqual({
      fileStorage: true,
      nativeFileDialogs: false,
      autoUpdate: false,
    });
  });

  // Reaching outside the sandbox is what would require security-scoped
  // bookmarks; until then these must fail loudly rather than look supported.
  it.each([
    ["saveDialog", (b: ReturnType<typeof createCapacitorBridge>) => b.saveDialog({})],
    ["openDialog", (b: ReturnType<typeof createCapacitorBridge>) => b.openDialog({})],
  ])("rejects %s", async (_name, call) => {
    await expect(call(createCapacitorBridge())).rejects.toBeInstanceOf(PlatformUnsupportedError);
  });

  it("reads and writes text under the Documents root", async () => {
    fs.readFile.mockResolvedValue({ data: "contents" });
    const bridge = createCapacitorBridge();

    await expect(bridge.readTextFile("/a/b.json")).resolves.toBe("contents");
    expect(fs.readFile).toHaveBeenCalledWith({ path: "a/b.json", directory: "DOCUMENTS", encoding: "utf8" });

    await bridge.writeTextFile("/a/b.json", "x");
    expect(fs.writeFile).toHaveBeenCalledWith(
      expect.objectContaining({ path: "a/b.json", directory: "DOCUMENTS", data: "x", recursive: true }),
    );
  });

  it("writes binary data as base64, with no encoding set", async () => {
    await createCapacitorBridge().writeBinaryFile("out.pdf", new Uint8Array([72, 105]));
    const call = fs.writeFile.mock.calls[0][0];
    expect(call.data).toBe(btoa("Hi"));
    expect(call.encoding).toBeUndefined();
  });

  it("reports existence from stat without letting the rejection escape", async () => {
    const bridge = createCapacitorBridge();
    fs.stat.mockResolvedValueOnce({});
    await expect(bridge.exists("a")).resolves.toBe(true);
    fs.stat.mockRejectedValueOnce(new Error("ENOENT"));
    await expect(bridge.exists("a")).resolves.toBe(false);
  });

  // Callers use mkdir to ensure a directory, not to claim a fresh one.
  it("treats mkdir on an existing directory as success", async () => {
    fs.mkdir.mockRejectedValue(new Error("Directory exists"));
    fs.stat.mockResolvedValue({});
    await expect(createCapacitorBridge().mkdir(".prelude")).resolves.toBeUndefined();
  });

  it("still reports a genuine mkdir failure", async () => {
    fs.mkdir.mockRejectedValue(new Error("no space"));
    fs.stat.mockRejectedValue(new Error("ENOENT"));
    await expect(createCapacitorBridge().mkdir(".prelude")).rejects.toThrow("no space");
  });

  it("maps directory entries to the shape the renderer expects", async () => {
    fs.readdir.mockResolvedValue({
      files: [
        { name: "a.json", type: "file" },
        { name: "nested", type: "directory" },
      ],
    });
    await expect(createCapacitorBridge().readDir(".prelude")).resolves.toEqual([
      { name: "a.json", isDirectory: false },
      { name: "nested", isDirectory: true },
    ]);
  });

  it("falls back to rmdir when the target is a directory", async () => {
    fs.deleteFile.mockRejectedValue(new Error("is a directory"));
    await createCapacitorBridge().remove("styles");
    expect(fs.rmdir).toHaveBeenCalledWith({ path: "styles", directory: "DOCUMENTS", recursive: true });
  });

  it("returns null from openRecent when the file is gone", async () => {
    fs.stat.mockRejectedValue(new Error("ENOENT"));
    await expect(createCapacitorBridge().openRecent("missing.json")).resolves.toBeNull();
  });

  it("resolves the sandbox root as an empty home", async () => {
    const bridge = createCapacitorBridge();
    await expect(bridge.homeDir()).resolves.toBe("");
    await expect(bridge.join("", ".prelude", "templates")).resolves.toBe(".prelude/templates");
  });

  it("keeps updates inert rather than rejecting", async () => {
    const bridge = createCapacitorBridge();
    await expect(bridge.getUpdateState()).resolves.toMatchObject({ status: "unsupported" });
    await expect(bridge.checkForUpdates()).resolves.toBeUndefined();
  });
});
