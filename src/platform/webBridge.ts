// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { DEFAULT_UPDATE_SETTINGS, createInitialUpdateState } from "../../electron/updateTypes";
import { PlatformUnsupportedError } from "./types";
import type { PlatformBridge } from "./types";

/**
 * The host with no native bridge at all: a plain browser tab, and the starting
 * point for any future host that has not implemented file storage yet.
 *
 * File operations throw rather than resolving to an empty value, so a missing
 * `hasFileStorage()` guard surfaces as a loud bug instead of silent data loss.
 * Update operations stay inert because the UI renders an "unsupported" state
 * for them and never needs to branch at the call site.
 */
export function createWebBridge(): PlatformBridge {
  // The browser's own leave-page prompt is the only one a tab can show, and it
  // offers no Save, so there is nothing for onCloseRequested to receive.
  const holdUnload = (event: BeforeUnloadEvent) => {
    event.preventDefault();
    event.returnValue = "";
  };
  const unsupported = (operation: string) => () => Promise.reject(new PlatformUnsupportedError(operation));

  return {
    name: "web",
    capabilities: { fileStorage: false, nativeFileDialogs: false, autoUpdate: false, appIcon: "none", cloud: [], cloudUnconfigured: [], rendererMenu: false, tabSkipsButtons: false },
    cloudStores: {},

    getAppVersion: () => Promise.resolve(""),

    saveDialog: unsupported("saveDialog"),
    openDialog: unsupported("openDialog"),
    openRecent: unsupported("openRecent"),
    readTextFile: unsupported("readTextFile"),
    writeTextFile: unsupported("writeTextFile"),
    writeBinaryFile: unsupported("writeBinaryFile"),
    exists: unsupported("exists"),
    mkdir: unsupported("mkdir"),
    readDir: unsupported("readDir"),
    remove: unsupported("remove"),
    homeDir: unsupported("homeDir"),
    join: unsupported("join"),
    appDataDir: unsupported("appDataDir"),

    getAppIcon: unsupported("getAppIcon"),
    setAppIcon: unsupported("setAppIcon"),

    getUpdateState: () => Promise.resolve(createInitialUpdateState("", "unsupported")),
    checkForUpdates: () => Promise.resolve(),
    downloadUpdate: () => Promise.resolve(),
    installUpdate: () => Promise.resolve(),
    getUpdateSettings: () => Promise.resolve({ ...DEFAULT_UPDATE_SETTINGS }),
    setUpdateSettings: () => Promise.resolve({ ...DEFAULT_UPDATE_SETTINGS }),
    openReleasePage: () => Promise.resolve(),
    onUpdateState: () => () => {},

    setDocumentState: (edited) => {
      if (edited) window.addEventListener("beforeunload", holdUnload);
      else window.removeEventListener("beforeunload", holdUnload);
    },
    onCloseRequested: () => () => {},

    setAppMenu: () => {},
    setAppMenuState: () => {},
    onAppMenuCommand: () => () => {},

    selectionFeedback: () => {},
    onVerticalBar: () => () => {},
  };
}
