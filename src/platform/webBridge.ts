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
