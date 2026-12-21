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

import { contextBridge, ipcRenderer } from "electron";
import type { IpcRendererEvent } from "electron";
import { parseAppIconReach } from "./appIcon";
import type { AppIcon } from "./appIcon";
import type { UpdateSettings, UpdateState, UpdateStatus } from "./updateTypes";
import { CLOUD_UNCONFIGURED_ARG, parseCloudProviders } from "./cloudTypes";
import type {
  CloudAccount,
  CloudDocument,
  CloudDocumentInfo,
  CloudProviderId,
  CloudResult,
  CloudWriteRequest,
} from "./cloudTypes";

export type { AppIcon, AppIconReach } from "./appIcon";
export type { UpdateSettings, UpdateState, UpdateStatus, UpdateTrigger } from "./updateTypes";
export type { CloudAccount, CloudDocument, CloudDocumentInfo, CloudProviderId, CloudResult, CloudWriteRequest } from "./cloudTypes";

const UPDATE_STATUSES: UpdateStatus[] = [
  "idle",
  "checking",
  "available",
  "downloading",
  "downloaded",
  "up-to-date",
  "unavailable",
  "error",
  "unsupported",
];

function isNullableString(value: unknown): boolean {
  return value === null || typeof value === "string";
}

/**
 * Only the main process can send on this channel, but preload is the seam the
 * renderer trusts, so a malformed payload is dropped here rather than forwarded.
 */
function isUpdateState(value: unknown): value is UpdateState {
  const state = value as Record<string, unknown> | null;
  if (!state || typeof state !== "object") return false;
  if (!UPDATE_STATUSES.includes(state["status"] as UpdateStatus)) return false;
  if (typeof state["currentVersion"] !== "string") return false;
  if (!["percent", "transferred", "total", "bytesPerSecond"].every((key) => Number.isFinite(state[key]))) return false;
  if (!["availableVersion", "releaseName", "releaseNotes", "releaseDate", "message"].every((key) => isNullableString(state[key]))) {
    return false;
  }
  return true;
}

export interface SaveDialogOptions {
  title?: string;
  defaultPath?: string;
  filters?: { name: string; extensions: string[] }[];
}

export interface OpenDialogOptions {
  title?: string;
  filters?: { name: string; extensions: string[] }[];
}

export interface DirEntry {
  name: string;
  isDirectory: boolean;
}

const electronAPI = {
  saveDialog: (options: SaveDialogOptions): Promise<string | null> =>
    ipcRenderer.invoke("dialog:save", options),
  openDialog: (options: OpenDialogOptions): Promise<string | null> =>
    ipcRenderer.invoke("dialog:open", options),
  openRecent: (path: string): Promise<{ path: string; content: string } | null> =>
    ipcRenderer.invoke("dialog:openRecent", path),
  readTextFile: (path: string): Promise<string> => ipcRenderer.invoke("fs:readTextFile", path),
  writeTextFile: (path: string, contents: string): Promise<void> =>
    ipcRenderer.invoke("fs:writeTextFile", path, contents),
  writeBinaryFile: (path: string, data: Uint8Array): Promise<void> =>
    ipcRenderer.invoke("fs:writeBinaryFile", path, data),
  exists: (path: string): Promise<boolean> => ipcRenderer.invoke("fs:exists", path),
  mkdir: (path: string, recursive: boolean): Promise<void> =>
    ipcRenderer.invoke("fs:mkdir", path, recursive),
  readDir: (path: string): Promise<DirEntry[]> => ipcRenderer.invoke("fs:readDir", path),
  remove: (path: string): Promise<void> => ipcRenderer.invoke("fs:remove", path),
  homeDir: (): Promise<string> => ipcRenderer.invoke("path:homeDir"),
  join: (...parts: string[]): Promise<string> => ipcRenderer.invoke("path:join", ...parts),

  getAppVersion: (): Promise<string> => ipcRenderer.invoke("app:getVersion"),
  /** Set by the main process at window creation; see APP_ICON_REACH_ARG. */
  appIconReach: parseAppIconReach(process.argv),
  getAppIcon: (): Promise<AppIcon> => ipcRenderer.invoke("appIcon:get"),
  setAppIcon: (icon: AppIcon): Promise<AppIcon> => ipcRenderer.invoke("appIcon:set", icon),
  /** Set by the main process at window creation; see CLOUD_PROVIDERS_ARG. */
  cloudProviders: parseCloudProviders(process.argv),
  cloudUnconfigured: parseCloudProviders(process.argv, CLOUD_UNCONFIGURED_ARG),
  cloudAccount: (provider: CloudProviderId): Promise<CloudResult<CloudAccount>> =>
    ipcRenderer.invoke("cloud:account", provider),
  cloudSignIn: (provider: CloudProviderId): Promise<CloudResult<CloudAccount>> =>
    ipcRenderer.invoke("cloud:signIn", provider),
  cloudSignOut: (provider: CloudProviderId): Promise<CloudResult<void>> => ipcRenderer.invoke("cloud:signOut", provider),
  cloudList: (provider: CloudProviderId): Promise<CloudResult<CloudDocumentInfo[]>> =>
    ipcRenderer.invoke("cloud:list", provider),
  cloudRead: (provider: CloudProviderId, id: string): Promise<CloudResult<CloudDocument | null>> =>
    ipcRenderer.invoke("cloud:read", provider, id),
  cloudWrite: (provider: CloudProviderId, request: CloudWriteRequest): Promise<CloudResult<CloudDocumentInfo>> =>
    ipcRenderer.invoke("cloud:write", provider, request),
  cloudRemove: (provider: CloudProviderId, id: string, changeTag?: string): Promise<CloudResult<void>> =>
    ipcRenderer.invoke("cloud:remove", provider, id, changeTag),

  getUpdateState: (): Promise<UpdateState> => ipcRenderer.invoke("updates:getState"),
  checkForUpdates: (): Promise<void> => ipcRenderer.invoke("updates:check"),
  downloadUpdate: (): Promise<void> => ipcRenderer.invoke("updates:download"),
  installUpdate: (): Promise<void> => ipcRenderer.invoke("updates:install"),
  getUpdateSettings: (): Promise<UpdateSettings> => ipcRenderer.invoke("updates:getSettings"),
  setUpdateSettings: (patch: Partial<UpdateSettings>): Promise<UpdateSettings> =>
    ipcRenderer.invoke("updates:setSettings", patch),
  openReleasePage: (): Promise<void> => ipcRenderer.invoke("updates:openReleasePage"),

  setFileMenuState: (home: boolean, diagram: boolean, canSave: boolean): Promise<void> => ipcRenderer.invoke("menu:fileState", home, diagram, canSave),
  onMenuCommand: (listener: (id: string) => void) => {
    const handler = (_event: IpcRendererEvent, id: unknown) => {
      if (typeof id === "string" && ["new", "open", "save", "save-as", "home", "shortcuts", "openmdao", "release-notes", "feedback"].includes(id)) listener(id);
    };
    ipcRenderer.on("menu:command", handler);
    return () => ipcRenderer.removeListener("menu:command", handler);
  },
  askDocument: (kind: "unsavedChanges" | "discardRecovery", name: string): Promise<"save" | "discard" | "cancel"> =>
    ipcRenderer.invoke("document:ask", kind, name),
  setDocumentState: (edited: boolean, name: string): Promise<void> =>
    ipcRenderer.invoke("document:setState", edited, name),
  resolveClose: (proceed: boolean): Promise<void> => ipcRenderer.invoke("document:resolveClose", proceed),
  onCloseRequested: (listener: (choice: "save" | "discard") => void): (() => void) => {
    const handler = (_event: IpcRendererEvent, choice: unknown) => {
      if (choice === "save" || choice === "discard") listener(choice);
    };
    ipcRenderer.on("document:closeRequested", handler);
    return () => ipcRenderer.removeListener("document:closeRequested", handler);
  },

  onUpdateState: (listener: (state: UpdateState) => void): (() => void) => {
    // The IpcRendererEvent carries `sender` and `ports`; forwarding it would leak
    // a live ipcRenderer handle into the renderer world. Only the validated
    // plain object crosses the bridge.
    const handler = (_event: IpcRendererEvent, state: unknown) => {
      if (isUpdateState(state)) listener(state);
    };
    ipcRenderer.on("updates:state", handler);
    // removeListener with the exact handler (never removeAllListeners, which
    // would clobber other subscribers) and idempotent for StrictMode remounts.
    return () => ipcRenderer.removeListener("updates:state", handler);
  },
};

export type ElectronAPI = typeof electronAPI;

contextBridge.exposeInMainWorld("electronAPI", electronAPI);
