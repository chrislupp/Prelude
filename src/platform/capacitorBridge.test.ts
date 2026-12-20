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
import { Directory } from "@capacitor/filesystem";
import { createCapacitorBridge, normalizePath, resolvePath } from "./capacitorBridge";
import { PlatformUnsupportedError } from "./types";
import settingsSnapshot from "../../docs/plans/fixtures/native-settings-snapshot.json";
import type { SettingsSnapshot } from "../application/settings";

const fs = vi.hoisted(() => ({
  stat: vi.fn(),
  readFile: vi.fn(),
  writeFile: vi.fn(),
  deleteFile: vi.fn(),
  rmdir: vi.fn(),
  mkdir: vi.fn(),
  readdir: vi.fn(),
}));

const native = vi.hoisted(() => ({
  openDocument: vi.fn(),
  saveDocument: vi.fn(),
  readBookmark: vi.fn(),
  writeBookmark: vi.fn(),
  getAppIcon: vi.fn(),
  setAppIcon: vi.fn(),
  account: vi.fn(),
  list: vi.fn(),
  read: vi.fn(),
  write: vi.fn(),
  remove: vi.fn(),
  selectionChanged: vi.fn(),
  addListener: vi.fn(),
  activate: vi.fn(),
  update: vi.fn(),
  deactivate: vi.fn(),
}));

vi.mock("@capacitor/core", () => ({ registerPlugin: () => native }));

// Named on its own: a package under node_modules is loaded as it stands, and
// does not see the mock of the core it registers itself with.
vi.mock("@capacitor/haptics", () => ({ Haptics: native }));

vi.mock("@capacitor/filesystem", () => ({
  Filesystem: fs,
  Directory: { Documents: "DOCUMENTS", Library: "LIBRARY" },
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
  it("wires native Home acquisition to the session transport", async () => {
    const remove = vi.fn(async () => {});
    native.addListener.mockResolvedValue({ remove });
    native.activate.mockImplementation(async ({ ownerId, revision }) => ({
      ownerId, revision, active: false, insets: { top: 0, right: 0, bottom: 0, left: 0 },
    }));
    native.deactivate.mockResolvedValue(undefined);
    const session = await createCapacitorBridge().mountHomeControls?.(
      { enabled: [], appearance: "system" }, { onCommand: vi.fn(), onPresentation: vi.fn() },
    );
    expect(session?.presentation.active).toBe(false);
    expect(native.addListener.mock.calls.map(([event]) => event)).toEqual(["command", "presentation"]);
    await session?.dispose();
    expect(remove).toHaveBeenCalledTimes(2);
    expect(native.deactivate).toHaveBeenCalledExactlyOnceWith({ ownerId: native.activate.mock.calls[0][0].ownerId });
  });

  it("falls back on a shell without the Home controls plugin", async () => {
    native.addListener.mockRejectedValue({ code: "UNIMPLEMENTED" });
    await expect(createCapacitorBridge().mountHomeControls?.(
      { enabled: [], appearance: "system" }, { onCommand: vi.fn(), onPresentation: vi.fn() },
    )).resolves.toBeNull();
    expect(native.activate).not.toHaveBeenCalled();
  });

  // The shell presents natively on the phone idiom only; an iPad's activate is
  // refused as UNAVAILABLE (`PreludePresentationGate`). That must leave no
  // session, so the page keeps its React controls, and no error behind.
  it("keeps the React presentation where the shell refuses native presentation", async () => {
    const remove = vi.fn(async () => {});
    native.addListener.mockResolvedValue({ remove });
    native.activate.mockRejectedValue({ code: "UNAVAILABLE", message: "Native presentation is for iPhone" });
    // As the shell answers for an owner it never admitted: nothing to release.
    native.deactivate.mockResolvedValue(undefined);
    const bridge = createCapacitorBridge();
    const home = { onCommand: vi.fn(), onPresentation: vi.fn() };
    await expect(bridge.mountHomeControls?.({ enabled: [], appearance: "system" }, home)).resolves.toBeNull();
    const settings = { onCommand: vi.fn(), onPresentation: vi.fn() };
    await expect(bridge.mountSettings?.(settingsSnapshot as SettingsSnapshot, settings)).resolves.toBeNull();
    expect(native.activate).toHaveBeenCalledTimes(2);
    expect(remove).toHaveBeenCalledTimes(native.addListener.mock.calls.length);
    for (const callback of [home.onCommand, home.onPresentation, settings.onCommand]) expect(callback).not.toHaveBeenCalled();
  });

  it("has storage, a document picker, and an installed app icon, but no updates", () => {
    expect(createCapacitorBridge().capabilities).toEqual({
      fileStorage: true,
      nativeFileDialogs: true,
      autoUpdate: false,
      appIcon: "installed",
      cloud: ["icloud"],
      cloudUnconfigured: [],
      // The menu bar is drawn from the renderer's description, and WebKit
      // here keeps Tab for text fields.
      rendererMenu: true,
      tabSkipsButtons: true,
    });
  });

  describe("iCloud", () => {
    const store = () => createCapacitorBridge().cloudStores.icloud!;

    it("uses the device's account, so signing in only reports it", async () => {
      native.account.mockResolvedValue({ status: "signedOut" });
      expect(store().accountManagement).toBe("system");
      await expect(store().signIn()).resolves.toEqual({ status: "signedOut" });
      await expect(store().signOut()).rejects.toMatchObject({ name: "CloudError" });
    });

    it("unwraps the list and a missing document", async () => {
      const info = { id: "a", name: "Wing", modified: 2, changeTag: "t" };
      native.list.mockResolvedValue({ documents: [info] });
      native.read.mockResolvedValue({});
      await expect(store().list()).resolves.toEqual([info]);
      await expect(store().read("a")).resolves.toBeNull();
      expect(native.read).toHaveBeenCalledWith({ id: "a" });
    });

    it("keeps the code a rejected call carries, and falls back to failed", async () => {
      native.write.mockRejectedValueOnce(Object.assign(new Error("Changed elsewhere"), { code: "conflict" }));
      await expect(store().write({ name: "Wing", content: "{}" })).rejects.toMatchObject({ code: "conflict" });
      native.write.mockRejectedValueOnce(Object.assign(new Error("Odd"), { code: "UNIMPLEMENTED" }));
      await expect(store().write({ name: "Wing", content: "{}" })).rejects.toMatchObject({ code: "failed" });
    });

    it("deletes with the version it was shown, or without one", async () => {
      native.remove.mockResolvedValue(undefined);
      await store().remove("a", "t");
      expect(native.remove).toHaveBeenLastCalledWith({ id: "a", changeTag: "t" });
      await store().remove("a");
      expect(native.remove).toHaveBeenLastCalledWith({ id: "a" });
      native.remove.mockRejectedValueOnce(Object.assign(new Error("Changed elsewhere"), { code: "conflict" }));
      await expect(store().remove("a", "t")).rejects.toMatchObject({ code: "conflict" });
    });
  });

  describe("app icon", () => {
    it("reads the icon the system has applied", async () => {
      native.getAppIcon.mockResolvedValue({ icon: "dark" });
      await expect(createCapacitorBridge().getAppIcon()).resolves.toBe("dark");
    });

    it("hands the choice to the system and reports what it applied", async () => {
      native.setAppIcon.mockResolvedValue({ icon: "dark" });
      await expect(createCapacitorBridge().setAppIcon("dark")).resolves.toBe("dark");
      expect(native.setAppIcon).toHaveBeenCalledWith({ icon: "dark" });
    });

    // Native answers are untyped strings; an unexpected one means the primary
    // set, which is the light icon.
    it("reads an unrecognised answer as the light icon", async () => {
      native.getAppIcon.mockResolvedValue({ icon: "AppIcon-Blue" });
      await expect(createCapacitorBridge().getAppIcon()).resolves.toBe("light");
    });

    it("passes a refusal through, so the picker can put its selection back", async () => {
      native.setAppIcon.mockRejectedValue(new Error("This device cannot change the app icon"));
      await expect(createCapacitorBridge().setAppIcon("dark")).rejects.toThrow("cannot change");
    });
  });

  // An export picker cannot name a location before the file exists, so this
  // host offers exportDocument instead; a caller reaching for saveDialog has
  // taken the wrong branch and should hear about it.
  it("rejects saveDialog, since it exports instead", async () => {
    await expect(createCapacitorBridge().saveDialog({})).rejects.toBeInstanceOf(PlatformUnsupportedError);
  });

  describe("document picker", () => {
    it("returns a bookmark identifier carrying the display name", async () => {
      native.openDocument.mockResolvedValue({ cancelled: false, name: "wing.json", bookmark: "Ym9vaw==" });
      await expect(createCapacitorBridge().openDialog({})).resolves.toBe("bookmark:wing.json:Ym9vaw==");
    });

    it("resolves to null when the picker is dismissed", async () => {
      native.openDocument.mockResolvedValue({ cancelled: true });
      await expect(createCapacitorBridge().openDialog({})).resolves.toBeNull();
    });

    it("exports through the picker and reports where it landed", async () => {
      native.saveDocument.mockResolvedValue({ cancelled: false, name: "wing.json", bookmark: "Ym9vaw==" });
      await expect(createCapacitorBridge().exportDocument?.("wing.json", "{}")).resolves.toBe(
        "bookmark:wing.json:Ym9vaw==",
      );
      expect(native.saveDocument).toHaveBeenCalledWith({ name: "wing.json", contents: "{}" });
    });

    // A PDF is bytes, which the bridge can only pass as text once encoded
    it("exports bytes base64-encoded", async () => {
      native.saveDocument.mockResolvedValue({ cancelled: false, name: "n2.pdf", bookmark: "Ym9vaw==" });
      await createCapacitorBridge().exportDocument?.("n2.pdf", new Uint8Array([37, 80, 68, 70]));
      expect(native.saveDocument).toHaveBeenCalledWith({ name: "n2.pdf", contents: "JVBERg==", encoding: "base64" });
    });
  });

  // A path is meaningless for a file outside the container, so those are
  // addressed by bookmark and must not reach the sandbox filesystem.
  describe("bookmarked files", () => {
    it("reads through the bookmark rather than the container", async () => {
      native.readBookmark.mockResolvedValue({ found: true, name: "wing.json", contents: "{}" });
      await expect(createCapacitorBridge().readTextFile("bookmark:wing.json:Ym9vaw==")).resolves.toBe("{}");
      expect(native.readBookmark).toHaveBeenCalledWith({ bookmark: "Ym9vaw==" });
      expect(fs.readFile).not.toHaveBeenCalled();
    });

    it("writes back through the bookmark", async () => {
      native.writeBookmark.mockResolvedValue({ written: true });
      await createCapacitorBridge().writeTextFile("bookmark:wing.json:Ym9vaw==", "{}");
      expect(native.writeBookmark).toHaveBeenCalledWith({ bookmark: "Ym9vaw==", contents: "{}" });
      expect(fs.writeFile).not.toHaveBeenCalled();
    });

    // Moved, deleted, or access revoked: better to say so than to write into
    // the void or hand back an empty diagram.
    it("reports a vanished file instead of failing silently", async () => {
      native.readBookmark.mockResolvedValue({ found: false });
      await expect(createCapacitorBridge().readTextFile("bookmark:wing.json:Ym9vaw==")).rejects.toThrow(
        "no longer available",
      );
      native.writeBookmark.mockResolvedValue({ written: false });
      await expect(createCapacitorBridge().writeTextFile("bookmark:wing.json:Ym9vaw==", "{}")).rejects.toThrow(
        "no longer available",
      );
    });

    it("drops a recent entry whose file is gone", async () => {
      native.readBookmark.mockResolvedValue({ found: false });
      await expect(createCapacitorBridge().openRecent("bookmark:wing.json:Ym9vaw==")).resolves.toBeNull();
    });

    // A stale bookmark still resolves, but comes back refreshed; storing the
    // refreshed one keeps it from decaying further.
    it("adopts a refreshed bookmark when reopening", async () => {
      native.readBookmark.mockResolvedValue({ found: true, name: "wing.json", contents: "{}", bookmark: "TkVX" });
      await expect(createCapacitorBridge().openRecent("bookmark:wing.json:T0xE")).resolves.toEqual({
        path: "bookmark:wing.json:TkVX",
        content: "{}",
      });
    });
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

  it("keeps app data out of the directory file sharing exposes", async () => {
    const bridge = createCapacitorBridge();
    const dir = await bridge.appDataDir();
    const templates = await bridge.join(dir, "templates", "solver.json");

    // File sharing exposes Documents and nothing else, so the store has to sit
    // under Library or the user can delete their whole type library from Files.
    expect(resolvePath(templates)).toEqual({
      path: "Prelude/templates/solver.json",
      directory: Directory.Library,
    });
  });

  it("keeps user diagrams in the directory file sharing exposes", async () => {
    // The other half of the same rule: a diagram is the user's to find, move,
    // and copy off the device, so an unmarked path still means Documents.
    expect(resolvePath("diagram.json")).toEqual({
      path: "diagram.json",
      directory: Directory.Documents,
    });
  });

  it("keeps updates inert rather than rejecting", async () => {
    const bridge = createCapacitorBridge();
    await expect(bridge.getUpdateState()).resolves.toMatchObject({ status: "unsupported" });
    await expect(bridge.checkForUpdates()).resolves.toBeUndefined();
  });
});

describe("selection feedback", () => {
  it("ticks through the haptics plugin", () => {
    native.selectionChanged.mockResolvedValue(undefined);
    createCapacitorBridge().selectionFeedback();
    expect(native.selectionChanged).toHaveBeenCalledTimes(1);
  });

  // It is feedback; nothing waits on it and nothing may break on it.
  it("never throws, whether the plugin rejects or is not there at all", () => {
    native.selectionChanged.mockRejectedValue(new Error("no Taptic Engine"));
    expect(() => createCapacitorBridge().selectionFeedback()).not.toThrow();
    native.selectionChanged.mockImplementation(() => {
      throw new TypeError("not implemented");
    });
    expect(() => createCapacitorBridge().selectionFeedback()).not.toThrow();
  });
});
