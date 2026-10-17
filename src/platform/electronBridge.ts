// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import type { ElectronAPI } from "../../electron/preload";
import type { PlatformBridge } from "./types";

/**
 * Passthrough to the preload contextBridge. Every method here is a one-liner by
 * design: validation belongs in the main process IPC handlers, not the renderer.
 */
export function createElectronBridge(api: ElectronAPI): PlatformBridge {
  return {
    name: "electron",
    capabilities: { fileStorage: true, nativeFileDialogs: true, autoUpdate: true, appIcon: api.appIconReach },

    getAppVersion: () => api.getAppVersion(),

    saveDialog: (options) => api.saveDialog(options),
    openDialog: (options) => api.openDialog(options),
    openRecent: (path) => api.openRecent(path),
    readTextFile: (path) => api.readTextFile(path),
    writeTextFile: (path, contents) => api.writeTextFile(path, contents),
    writeBinaryFile: (path, data) => api.writeBinaryFile(path, data),
    exists: (path) => api.exists(path),
    mkdir: (path, recursive = true) => api.mkdir(path, recursive),
    readDir: (path) => api.readDir(path),
    remove: (path) => api.remove(path),
    homeDir: () => api.homeDir(),
    join: (...parts) => api.join(...parts),
    // A dotfile in the home directory, the desktop convention. The main
    // process independently pins config access to this same path.
    appDataDir: async () => api.join(await api.homeDir(), ".prelude"),

    getAppIcon: () => api.getAppIcon(),
    setAppIcon: (icon) => api.setAppIcon(icon),

    getUpdateState: () => api.getUpdateState(),
    checkForUpdates: () => api.checkForUpdates(),
    downloadUpdate: () => api.downloadUpdate(),
    installUpdate: () => api.installUpdate(),
    getUpdateSettings: () => api.getUpdateSettings(),
    setUpdateSettings: (patch) => api.setUpdateSettings(patch),
    openReleasePage: () => api.openReleasePage(),
    onUpdateState: (listener) => api.onUpdateState(listener),

    setDocumentState: (edited, name) => void api.setDocumentState(edited, name).catch(() => {}),
    // Always answers, even when the handler throws: the main process holds the
    // window until it hears back.
    onCloseRequested: (handler) =>
      api.onCloseRequested((choice) => {
        void handler(choice)
          .catch(() => false)
          .then((proceed) => api.resolveClose(proceed));
      }),

    // The main process builds Electron's menu from roles; see electron/menu.ts.
    setAppMenu: () => {},
    setAppMenuState: () => {},
    onAppMenuCommand: () => () => {},
    onVerticalBar: () => () => {},
  };
}
