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

import type { ElectronAPI } from "../../electron/preload";
import { CLOUD_PROVIDER_LABELS } from "../../electron/cloudTypes";
import type { CloudProviderId, CloudResult } from "../../electron/cloudTypes";
import { CloudError } from "./types";
import type { CloudStore, PlatformBridge } from "./types";

/** Turns a failure that crossed IPC as a value back into the error it stood for. */
async function unwrap<T>(result: Promise<CloudResult<T>>): Promise<T> {
  const settled = await result;
  if (settled.ok) return settled.value;
  throw new CloudError(settled.code, settled.message);
}

function electronCloudStore(api: ElectronAPI, provider: CloudProviderId): CloudStore {
  return {
    label: CLOUD_PROVIDER_LABELS[provider],
    accountManagement: "app",
    account: () => unwrap(api.cloudAccount(provider)),
    signIn: () => unwrap(api.cloudSignIn(provider)),
    signOut: () => unwrap(api.cloudSignOut(provider)),
    list: () => unwrap(api.cloudList(provider)),
    read: (id) => unwrap(api.cloudRead(provider, id)),
    write: (request) => unwrap(api.cloudWrite(provider, request)),
    remove: (id, changeTag) => unwrap(api.cloudRemove(provider, id, changeTag)),
  };
}

/**
 * Passthrough to the preload contextBridge. Every method here is a one-liner by
 * design: validation belongs in the main process IPC handlers, not the renderer.
 */
export function createElectronBridge(api: ElectronAPI): PlatformBridge {
  return {
    name: "electron",
    capabilities: {
      fileStorage: true,
      nativeFileDialogs: true,
      autoUpdate: true,
      appIcon: api.appIconReach,
      cloud: api.cloudProviders,
      cloudUnconfigured: api.cloudUnconfigured,
      rendererMenu: false,
      tabSkipsButtons: false,
    },
    cloudStores: Object.fromEntries(api.cloudProviders.map((provider) => [provider, electronCloudStore(api, provider)])),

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

    nativeDialog: {
      available: () => true,
      ask: ({ kind, name }) => api.askDocument(kind, name).catch(() => "cancel" as const),
    },
    setDocumentState: (edited, name) => void api.setDocumentState(edited, name).catch(() => {}),
    // Always answers, even when the handler throws: the main process holds the
    // window until it hears back.
    onCloseRequested: (handler) =>
      api.onCloseRequested((choice) => {
        void handler(choice)
          .catch(() => false)
          .then((proceed) => api.resolveClose(proceed));
      }),

    // Electron owns the menu labels and accelerators. Only availability
    // crosses from the renderer, and command IDs return through AppMenuBridge.
    setAppMenu: () => {},
    setAppMenuState: ({ enabled }) => void api.setFileMenuState(enabled.includes("new"), enabled.includes("home"), enabled.includes("save")).catch(() => {}),
    onAppMenuCommand: (listener) => api.onMenuCommand(listener),

    selectionFeedback: () => {},
    onVerticalBar: () => () => {},
  };
}
