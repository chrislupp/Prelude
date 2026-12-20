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

// The renderer's only door to native capability. Nothing here knows which host
// it is talking to — that lives in src/platform, behind a capability record.

import { getPlatform } from "../platform";
import type {
  AppIcon,
  CloudProviderId,
  CloudStore,
  MenuState,
  NativeMenuGroup,
  NativeHomeControlsCallbacks,
  NativeHomeControlsSession,
  NativeHomeControlsState,
  DirEntry,
  OpenDialogOptions,
  PlatformCapabilities,
  SaveDialogOptions,
  UpdateSettings,
  UpdateState,
  VerticalBar,
} from "../platform";

export type {
  AppIcon,
  CloudAccount,
  CloudDocument,
  CloudDocumentInfo,
  CloudErrorCode,
  CloudProviderId,
  CloudStore,
  CloudWriteRequest,
  DirEntry,
  MenuPlacement,
  MenuState,
  NativeMenuEntry,
  NativeMenuGroup,
  HomeControlCommand,
  NativeContentInsets,
  NativeHomeControlsCallbacks,
  NativeHomeControlsSession,
  NativeHomeControlsState,
  NativeHomePresentation,
  FileFilter,
  OpenDialogOptions,
  PlatformCapabilities,
  SaveDialogOptions,
  ScreenRect,
  UpdateSettings,
  UpdateState,
  UpdateStatus,
  UpdateTrigger,
  VerticalBar,
} from "../platform";
export { CloudError, PlatformUnsupportedError } from "../platform";
import { PlatformUnsupportedError } from "../platform";

/** Everything this host can do. Prefer the named predicates below. */
export const capabilities = (): PlatformCapabilities => getPlatform().capabilities;

/** Open, save, and an app-data directory that survives a restart. */
export const hasFileStorage = (): boolean => capabilities().fileStorage;

/** In-app update checking and installation. */
export const canAutoUpdate = (): boolean => capabilities().autoUpdate;

/**
 * Whether the host puts up its own open/save dialogs. Where this is false but
 * `hasFileStorage()` is true, the app must pick the location itself —
 * `saveDialog` and `openDialog` reject.
 */
export const hasNativeFileDialogs = (): boolean => capabilities().nativeFileDialogs;

/**
 * How far a change of app icon reaches here: the running app's Dock or taskbar
 * icon, the installed icon, or — for "none" — nowhere, so offer no choice.
 */
export const appIconScope = (): PlatformCapabilities["appIcon"] => capabilities().appIcon;

/** The clouds diagrams can be saved to here, in the order to offer them. */
export const cloudProviders = (): readonly CloudProviderId[] => capabilities().cloud;

/** Clouds this build lacks credentials for. Settings explains them; nothing else offers them. */
export const unconfiguredCloudProviders = (): readonly CloudProviderId[] => capabilities().cloudUnconfigured;

/** The store for one of `cloudProviders()`. Throws for any other. */
export const cloudStore = (provider: CloudProviderId): CloudStore => {
  const store = getPlatform().cloudStores[provider];
  if (!store) throw new PlatformUnsupportedError(`cloud storage (${provider})`);
  return store;
};

/** Which host this is. For diagnostics — never branch behavior on it. */
export const platformName = (): string => getPlatform().name;

// File operations reject where hasFileStorage() is false. Guard before calling.
export const saveDialog = (options: SaveDialogOptions): Promise<string | null> => getPlatform().saveDialog(options);

/** Whether this host picks a location and writes in one step. */
export const canExportDocuments = (): boolean => typeof getPlatform().exportDocument === "function";

/** Permits acquisition; the acknowledged presentation decides whether to hide web controls. */
export const canMountHomeControls = (): boolean => typeof getPlatform().mountHomeControls === "function";

/** Missing/older native support leaves Home's existing controls available. */
export const mountHomeControls = (
  state: NativeHomeControlsState,
  callbacks: NativeHomeControlsCallbacks,
): Promise<NativeHomeControlsSession | null> => getPlatform().mountHomeControls?.(state, callbacks) ?? Promise.resolve(null);

/** Resolves to the saved file's identifier, or null if the user cancelled. */
export const exportDocument = (name: string, contents: string | Uint8Array): Promise<string | null> => {
  const platform = getPlatform();
  if (!platform.exportDocument) throw new PlatformUnsupportedError("exportDocument");
  return platform.exportDocument(name, contents);
};
export const openDialog = (options: OpenDialogOptions): Promise<string | null> => getPlatform().openDialog(options);
export const openRecent = (path: string): Promise<{ path: string; content: string } | null> =>
  getPlatform().openRecent(path);
export const readTextFile = (path: string): Promise<string> => getPlatform().readTextFile(path);
export const writeTextFile = (path: string, contents: string): Promise<void> =>
  getPlatform().writeTextFile(path, contents);
export const writeBinaryFile = (path: string, data: Uint8Array): Promise<void> =>
  getPlatform().writeBinaryFile(path, data);
export const exists = (path: string): Promise<boolean> => getPlatform().exists(path);
export const mkdir = (path: string, recursive = true): Promise<void> => getPlatform().mkdir(path, recursive);
export const readDir = (path: string): Promise<DirEntry[]> => getPlatform().readDir(path);
export const remove = (path: string): Promise<void> => getPlatform().remove(path);
export const homeDir = (): Promise<string> => getPlatform().homeDir();
export const join = (...parts: string[]): Promise<string> => getPlatform().join(...parts);

/** Where app data lives on this host. Prefer `appDataPath()` in `appData.ts`. */
export const appDataDir = (): Promise<string> => getPlatform().appDataDir();

// App icon operations reject where appIconScope() is "none". Guard before calling.
export const getAppIcon = (): Promise<AppIcon> => getPlatform().getAppIcon();
export const setAppIcon = (icon: AppIcon): Promise<AppIcon> => getPlatform().setAppIcon(icon);

/** Empty string where the host cannot report one. */
export const getAppVersion = (): Promise<string> => getPlatform().getAppVersion();

// Update operations stay inert rather than rejecting where canAutoUpdate() is false.
export const getUpdateState = (): Promise<UpdateState> => getPlatform().getUpdateState();
export const checkForUpdates = (): Promise<void> => getPlatform().checkForUpdates();
export const downloadUpdate = (): Promise<void> => getPlatform().downloadUpdate();
export const installUpdate = (): Promise<void> => getPlatform().installUpdate();
export const getUpdateSettings = (): Promise<UpdateSettings> => getPlatform().getUpdateSettings();
export const setUpdateSettings = (patch: Partial<UpdateSettings>): Promise<UpdateSettings> =>
  getPlatform().setUpdateSettings(patch);
export const openReleasePage = (): Promise<void> => getPlatform().openReleasePage();
export const onUpdateState = (listener: (state: UpdateState) => void): (() => void) =>
  getPlatform().onUpdateState(listener);

/** Tells the host whether to hold a close or quit for unsaved changes. */
export const setDocumentState = (edited: boolean, name: string): void => getPlatform().setDocumentState(edited, name);
/** See `PlatformBridge.onCloseRequested`. */
export const onCloseRequested = (handler: (choice: "save" | "discard") => Promise<boolean>): (() => void) =>
  getPlatform().onCloseRequested(handler);

// The native menu bar, where the host draws one; inert elsewhere.
export const setAppMenu = (menu: NativeMenuGroup[]): void => getPlatform().setAppMenu(menu);
export const setAppMenuState = (state: MenuState): void => getPlatform().setAppMenuState(state);
export const onAppMenuCommand = (listener: (id: string) => void): (() => void) =>
  getPlatform().onAppMenuCommand(listener);

/** Whether the menu bar's chords are the renderer's own (see `rendererMenu`). */
export const hasRendererMenu = (): boolean => capabilities().rendererMenu;

/** Whether Tab passes over buttons here, so the renderer has to move focus itself. */
export const tabSkipsButtons = (): boolean => capabilities().tabSkipsButtons;

/** A tick under the finger for a touch that changed the selection; inert without haptics. */
export const selectionFeedback = (): void => getPlatform().selectionFeedback();

/** See `PlatformBridge.onVerticalBar`. */
export const onVerticalBar = (listener: (bar: VerticalBar) => void): (() => void) =>
  getPlatform().onVerticalBar(listener);

/** Native Library is optional; browser/desktop and older shells retain the DOM. */
export const canMountLibrary = (): boolean => typeof getPlatform().mountLibrary === "function";
export const mountLibrary: import("../platform/preludeLibraryContract").MountNativeLibrary =
  (state, callbacks) => getPlatform().mountLibrary?.(state, callbacks) ?? Promise.resolve(null);

export const canMountSettings = (): boolean => typeof getPlatform().mountSettings === "function";
export const mountSettings: import("../platform/preludeSettingsContract").MountNativeSettings = (state, callbacks) => getPlatform().mountSettings?.(state, callbacks) ?? Promise.resolve(null);

export const canMountEditorForms = (): boolean => typeof getPlatform().mountEditorForms === "function";
export const mountEditorForms: import("../platform/preludeEditorFormsContract").MountNativeEditorForms =
  (state, callbacks) => getPlatform().mountEditorForms?.(state, callbacks) ?? Promise.resolve(null);

export const canMountEditor = (): boolean => typeof getPlatform().mountEditor === "function";
export const mountEditor: import("../platform/preludeEditorContract").MountNativeEditor =
  (state, callbacks) => getPlatform().mountEditor?.(state, callbacks) ?? Promise.resolve(null);

export const canMountTypes = (): boolean => typeof getPlatform().mountTypes === "function";
export const mountTypes: import("../platform/preludeTypesContract").MountNativeTypes =
  (state, callbacks) => getPlatform().mountTypes?.(state, callbacks) ?? Promise.resolve(null);

/** Tells a native shell the theme's colors; a no-op wherever the renderer draws every control. */
export const applyNativeTheme = (theme: import("../platform/preludeTheme").NativeTheme): Promise<void> =>
  getPlatform().applyTheme?.(theme) ?? Promise.resolve();
export const canMountHomeShelf = (): boolean => typeof getPlatform().mountHomeShelf === "function";
export const mountHomeShelf: import("../platform/preludeHomeShelfContract").MountNativeHomeShelf =
  (state, callbacks) => getPlatform().mountHomeShelf?.(state, callbacks) ?? Promise.resolve(null);

/**
 * Whether the shell asks questions with its own alert. Synchronous,
 * so a caller that cannot use it keeps `window.confirm` in the same event turn.
 */
export const canAskNativeDialog = (): boolean => getPlatform().nativeDialog?.available() ?? false;
/** Null when no native alert could be shown: ask the way the page always has. */
export const askNativeDialog = (
  request: import("../platform/preludeDialog").NativeDialogRequest,
): Promise<import("../platform/preludeDialog").NativeDialogChoice | null> =>
  getPlatform().nativeDialog?.ask(request) ?? Promise.resolve(null);
