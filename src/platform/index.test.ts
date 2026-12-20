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

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { getPlatform, resetPlatform, PlatformUnsupportedError } from "./index";
import {
  canMountEditor,
  canMountEditorForms,
  canMountHomeControls,
  canMountHomeShelf,
  canMountLibrary,
  canMountSettings,
  canMountTypes,
  mountEditor,
  mountEditorForms,
  mountHomeControls,
  mountHomeShelf,
  mountLibrary,
  mountSettings,
  mountTypes,
} from "../utils/desktop";

/** The subset of the preload API these tests exercise. */
function fakeElectronAPI() {
  return {
    getAppVersion: vi.fn(async () => "9.9.9"),
    readTextFile: vi.fn(async () => "contents"),
    mkdir: vi.fn(async () => undefined),
    join: vi.fn(async (...parts: string[]) => parts.join("/")),
    getUpdateState: vi.fn(async () => ({ status: "idle" })),
    appIconReach: "running",
    getAppIcon: vi.fn(async () => "dark"),
    setAppIcon: vi.fn(async (icon: string) => icon),
    onUpdateState: vi.fn(() => () => {}),
    setDocumentState: vi.fn(async () => undefined),
    resolveClose: vi.fn(async () => undefined),
    onCloseRequested: vi.fn((_listener: (choice: "save" | "discard") => void) => () => {}),
    cloudProviders: [] as string[],
    cloudUnconfigured: [] as string[],
    cloudAccount: vi.fn(async () => ({ ok: true, value: { status: "signedIn" } })),
    cloudWrite: vi.fn(async () => ({ ok: false, code: "conflict", message: "Changed elsewhere" })),
    cloudRemove: vi.fn(async () => ({ ok: true, value: undefined })),
  };
}

function installElectronAPI(api: unknown) {
  (window as unknown as Record<string, unknown>).electronAPI = api;
  resetPlatform();
}

beforeEach(() => {
  resetPlatform();
});

afterEach(() => {
  delete (window as unknown as Record<string, unknown>).electronAPI;
  resetPlatform();
});

describe("platform detection", () => {
  it.each([false, true])("keeps native Home controls optional on the web and Electron (preload=%s)", async (preload) => {
    if (preload) installElectronAPI(fakeElectronAPI());
    expect(canMountHomeControls()).toBe(false);
    const callbacks = { onCommand: vi.fn(), onPresentation: vi.fn() };
    await expect(mountHomeControls({ enabled: [], appearance: "system" }, callbacks)).resolves.toBeNull();
    expect(callbacks.onCommand).not.toHaveBeenCalled();
    expect(callbacks.onPresentation).not.toHaveBeenCalled();
  });

  // The desktop and the browser draw every control in React. A native mount
  // there is neither offered nor attempted, whatever the page passes it.
  it.each([false, true])("offers no native presentation on the web and Electron (preload=%s)", async (preload) => {
    if (preload) installElectronAPI(fakeElectronAPI());
    const guards = [canMountHomeShelf, canMountEditor, canMountEditorForms, canMountLibrary, canMountTypes, canMountSettings];
    expect(guards.map((guard) => guard())).toEqual(guards.map(() => false));
    const mounts = [mountHomeShelf, mountEditor, mountEditorForms, mountLibrary, mountTypes, mountSettings] as unknown as ((
      state: unknown,
      callbacks: unknown,
    ) => Promise<unknown>)[];
    for (const mount of mounts) await expect(mount({}, {})).resolves.toBeNull();
  });

  it("resolves the web bridge when no native bridge is present", () => {
    expect(getPlatform().name).toBe("web");
  });

  it("resolves the electron bridge when the preload API is exposed", () => {
    installElectronAPI(fakeElectronAPI());
    expect(getPlatform().name).toBe("electron");
  });

  it("resolves once and reuses the same bridge", () => {
    expect(getPlatform()).toBe(getPlatform());
  });

  it("re-detects the host after a reset", () => {
    expect(getPlatform().name).toBe("web");
    installElectronAPI(fakeElectronAPI());
    expect(getPlatform().name).toBe("electron");
  });
});

describe("web bridge", () => {
  it("reports no capabilities", () => {
    expect(getPlatform().capabilities).toEqual({
      fileStorage: false,
      nativeFileDialogs: false,
      autoUpdate: false,
      appIcon: "none",
      cloud: [],
      cloudUnconfigured: [],
      rendererMenu: false,
      tabSkipsButtons: false,
    });
    expect(getPlatform().cloudStores).toEqual({});
  });

  // Resolving these to an empty value would let a missing hasFileStorage()
  // guard silently drop a user's save.
  it.each([
    ["readTextFile", () => getPlatform().readTextFile("/x")],
    ["writeTextFile", () => getPlatform().writeTextFile("/x", "y")],
    ["writeBinaryFile", () => getPlatform().writeBinaryFile("/x", new Uint8Array())],
    ["saveDialog", () => getPlatform().saveDialog({})],
    ["openDialog", () => getPlatform().openDialog({})],
    ["openRecent", () => getPlatform().openRecent("/x")],
    ["exists", () => getPlatform().exists("/x")],
    ["mkdir", () => getPlatform().mkdir("/x")],
    ["readDir", () => getPlatform().readDir("/x")],
    ["remove", () => getPlatform().remove("/x")],
    ["homeDir", () => getPlatform().homeDir()],
    ["join", () => getPlatform().join("a", "b")],
    ["getAppIcon", () => getPlatform().getAppIcon()],
    ["setAppIcon", () => getPlatform().setAppIcon("dark")],
  ])("rejects %s rather than failing silently", async (_name, call) => {
    await expect(call()).rejects.toBeInstanceOf(PlatformUnsupportedError);
  });

  it("reports an unsupported update state instead of throwing", async () => {
    await expect(getPlatform().getUpdateState()).resolves.toMatchObject({ status: "unsupported" });
  });

  it("keeps update actions inert so callers need no guard", async () => {
    const platform = getPlatform();
    await expect(platform.checkForUpdates()).resolves.toBeUndefined();
    await expect(platform.downloadUpdate()).resolves.toBeUndefined();
    await expect(platform.installUpdate()).resolves.toBeUndefined();
    await expect(platform.openReleasePage()).resolves.toBeUndefined();
    expect(platform.onUpdateState(() => {})).toBeInstanceOf(Function);
  });

  it("reports an empty version rather than rejecting", async () => {
    await expect(getPlatform().getAppVersion()).resolves.toBe("");
  });

  it("holds the tab with the browser's prompt only while there are unsaved changes", () => {
    const platform = getPlatform();
    const unload = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    platform.setDocumentState(true, "wing.json");
    expect(unload()).toBe(true);
    platform.setDocumentState(false, "wing.json");
    expect(unload()).toBe(false);
  });
});

describe("electron bridge", () => {
  it("reports its capabilities, the app icon reaching only the running app", () => {
    installElectronAPI(fakeElectronAPI());
    expect(getPlatform().capabilities).toEqual({
      fileStorage: true,
      nativeFileDialogs: true,
      autoUpdate: true,
      appIcon: "running",
      cloud: [],
      cloudUnconfigured: [],
      rendererMenu: false,
      tabSkipsButtons: false,
    });
  });

  it("offers the clouds the main process named, one store each", () => {
    installElectronAPI({ ...fakeElectronAPI(), cloudProviders: ["icloud"] });
    const platform = getPlatform();
    expect(platform.capabilities.cloud).toEqual(["icloud"]);
    expect(platform.cloudStores.icloud?.label).toBe("iCloud");
    expect(platform.cloudStores.icloud?.accountManagement).toBe("app");
  });

  it("unwraps cloud results, turning a failure back into a coded error", async () => {
    const api = { ...fakeElectronAPI(), cloudProviders: ["icloud"] };
    installElectronAPI(api);
    const store = getPlatform().cloudStores.icloud!;
    await expect(store.account()).resolves.toEqual({ status: "signedIn" });
    expect(api.cloudAccount).toHaveBeenCalledWith("icloud");
    await expect(store.write({ name: "a", content: "{}" })).rejects.toMatchObject({
      name: "CloudError",
      code: "conflict",
      message: "Changed elsewhere",
    });
    await expect(store.remove("rec", "tag")).resolves.toBeUndefined();
    expect(api.cloudRemove).toHaveBeenCalledWith("icloud", "rec", "tag");
  });

  // The main process decides: only a packaged macOS app with a bundle this user
  // can write keeps the icon after quitting.
  it("reports the reach the main process passed to the preload", () => {
    installElectronAPI({ ...fakeElectronAPI(), appIconReach: "installed" });
    expect(getPlatform().capabilities.appIcon).toBe("installed");
  });

  it("asks the main process for the app icon, which keeps the choice", async () => {
    const api = fakeElectronAPI();
    installElectronAPI(api);

    await expect(getPlatform().getAppIcon()).resolves.toBe("dark");
    await expect(getPlatform().setAppIcon("light")).resolves.toBe("light");
    expect(api.setAppIcon).toHaveBeenCalledWith("light");
  });

  it("uses the document sheet and forwards only File command availability", async () => {
    const api = { ...fakeElectronAPI(), askDocument: vi.fn().mockResolvedValue("discard"), setFileMenuState: vi.fn().mockResolvedValue(undefined) };
    installElectronAPI(api);
    const bridge = getPlatform();
    expect(bridge.nativeDialog?.available()).toBe(true);
    expect(await bridge.nativeDialog?.ask({ kind: "unsavedChanges", name: "Wing" })).toBe("discard");
    expect(api.askDocument).toHaveBeenCalledWith("unsavedChanges", "Wing");
    bridge.setAppMenuState({ enabled: ["home", "save", "save-as"], checked: [], editingText: false });
    expect(api.setFileMenuState).toHaveBeenCalledWith(false, true, true);
    bridge.setAppMenuState({ enabled: ["home"], checked: [], editingText: false });
    expect(api.setFileMenuState).toHaveBeenLastCalledWith(false, true, false);
  });

  it("reports unsaved changes to the main process", () => {
    const api = fakeElectronAPI();
    installElectronAPI(api);
    getPlatform().setDocumentState(true, "wing.json");
    expect(api.setDocumentState).toHaveBeenCalledWith(true, "wing.json");
  });

  it("answers every close request, false when the handler throws", async () => {
    const api = fakeElectronAPI();
    installElectronAPI(api);
    const handler = vi.fn(async (choice: "save" | "discard") => {
      if (choice === "save") throw new Error("boom");
      return true;
    });
    getPlatform().onCloseRequested(handler);
    const listener = api.onCloseRequested.mock.calls[0][0];

    listener("discard");
    await vi.waitFor(() => expect(api.resolveClose).toHaveBeenLastCalledWith(true));
    listener("save");
    await vi.waitFor(() => expect(api.resolveClose).toHaveBeenLastCalledWith(false));
  });

  it("delegates to the preload API", async () => {
    const api = fakeElectronAPI();
    installElectronAPI(api);

    await expect(getPlatform().getAppVersion()).resolves.toBe("9.9.9");
    await expect(getPlatform().readTextFile("/a")).resolves.toBe("contents");
    expect(api.readTextFile).toHaveBeenCalledWith("/a");
  });

  it("defaults mkdir to recursive, matching the previous desktop helper", async () => {
    const api = fakeElectronAPI();
    installElectronAPI(api);

    await getPlatform().mkdir("/a");
    expect(api.mkdir).toHaveBeenCalledWith("/a", true);

    await getPlatform().mkdir("/b", false);
    expect(api.mkdir).toHaveBeenCalledWith("/b", false);
  });

  it("forwards variadic join parts", async () => {
    const api = fakeElectronAPI();
    installElectronAPI(api);

    await expect(getPlatform().join("a", "b", "c")).resolves.toBe("a/b/c");
    expect(api.join).toHaveBeenCalledWith("a", "b", "c");
  });
});
