// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import type { ElectronAPI, UpdateSettings, UpdateState } from "../../electron/preload";

export type { UpdateSettings, UpdateState, UpdateStatus, UpdateTrigger } from "../../electron/preload";

export function isElectron(): boolean {
  return typeof window !== "undefined" && !!window.electronAPI;
}

function api(): ElectronAPI {
  if (!window.electronAPI) {
    throw new Error("electronAPI unavailable — not running in Electron");
  }
  return window.electronAPI;
}

export interface FileFilter {
  name: string;
  extensions: string[];
}

export const saveDialog = (options: {
  title?: string;
  defaultPath?: string;
  filters?: FileFilter[];
}): Promise<string | null> => api().saveDialog(options);

export const openDialog = (options: { title?: string; filters?: FileFilter[] }): Promise<string | null> =>
  api().openDialog(options);
export const openRecent = (path: string): Promise<{ path: string; content: string } | null> =>
  api().openRecent(path);

export const readTextFile = (path: string): Promise<string> => api().readTextFile(path);
export const writeTextFile = (path: string, contents: string): Promise<void> =>
  api().writeTextFile(path, contents);
export const writeBinaryFile = (path: string, data: Uint8Array): Promise<void> =>
  api().writeBinaryFile(path, data);
export const exists = (path: string): Promise<boolean> => api().exists(path);
export const mkdir = (path: string, recursive = true): Promise<void> => api().mkdir(path, recursive);
export const readDir = (path: string) => api().readDir(path);
export const remove = (path: string): Promise<void> => api().remove(path);
export const homeDir = (): Promise<string> => api().homeDir();
export const join = (...parts: string[]): Promise<string> => api().join(...parts);

export const getAppVersion = (): Promise<string> => api().getAppVersion();
export const getUpdateState = (): Promise<UpdateState> => api().getUpdateState();
export const checkForUpdates = (): Promise<void> => api().checkForUpdates();
export const downloadUpdate = (): Promise<void> => api().downloadUpdate();
export const installUpdate = (): Promise<void> => api().installUpdate();
export const getUpdateSettings = (): Promise<UpdateSettings> => api().getUpdateSettings();
export const setUpdateSettings = (patch: Partial<UpdateSettings>): Promise<UpdateSettings> =>
  api().setUpdateSettings(patch);
export const openReleasePage = (): Promise<void> => api().openReleasePage();
export const onUpdateState = (listener: (state: UpdateState) => void): (() => void) =>
  api().onUpdateState(listener);
