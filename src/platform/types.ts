// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import type { MountNativeLibrary } from "./preludeLibraryContract";

import type { MountNativeSettings } from "./preludeSettingsContract";
import type { AppIcon } from "../../electron/appIcon";
import type { UpdateSettings, UpdateState } from "../../electron/updateTypes";

export type { AppIcon } from "../../electron/appIcon";
export type { UpdateSettings, UpdateState, UpdateStatus, UpdateTrigger } from "../../electron/updateTypes";

export interface FileFilter {
  name: string;
  extensions: string[];
}

export interface DirEntry {
  name: string;
  isDirectory: boolean;
}

export interface SaveDialogOptions {
  title?: string;
  defaultPath?: string;
  filters?: FileFilter[];
}

export interface OpenDialogOptions {
  title?: string;
  filters?: FileFilter[];
}

/**
 * What the host can actually do. Callers branch on these rather than on which
 * host they happen to be running in, so adding a host does not mean revisiting
 * every branch — only teaching the new bridge which capabilities it has.
 */
export interface PlatformCapabilities {
  /** A writable store that survives restarts. */
  fileStorage: boolean;
  /**
   * The host puts up its own file open/save dialogs. False where storage exists
   * but the app must choose the location itself — an iOS sandbox, for instance,
   * where `openDialog` rejects and the UI offers recents and Files instead.
   */
  nativeFileDialogs: boolean;
  /** In-app update checking, download, and install. */
  autoUpdate: boolean;
  /**
   * How far switching between the light and dark app icon reaches.
   *
   * - `"installed"` — the icon the system shows everywhere, kept after the app
   *   quits: an alternate icon on iPadOS, and on macOS a custom icon on the
   *   installed bundle, set beside its signed contents the way Finder's Get
   *   Info sets one.
   * - `"running"` — only the Dock or taskbar icon while the app is open:
   *   Windows, Linux, dev, and a macOS bundle this user can't write to.
   * - `"none"` — there is no choice to offer.
   */
  appIcon: "none" | "running" | "installed";
}

/** Where in a native menu bar a group of commands goes. */
export type MenuPlacement = "app" | "file" | "view" | "help" | "mode" | "arrange";

/** One entry of a native menu, as the renderer describes it; see `src/utils/appMenu.ts`. */
export interface NativeMenuEntry {
  id: string;
  title: string;
  /** The key equivalent, if any. */
  input?: string;
  modifiers?: ("command" | "shift" | "alternate")[];
  /** Opened by the host itself rather than sent back as a command. */
  url?: string;
}

export interface NativeMenuGroup {
  placement: MenuPlacement;
  /** The title of a menu this adds to the bar; ignored for the system's own menus. */
  title?: string;
  /** Each section is drawn between separators. */
  sections: NativeMenuEntry[][];
}

/**
 * Where the system keeps its vertical bar: the strip along one edge that
 * iPhone Duo moves toolbars into, beside its own status items. `top` is how far
 * down from the top the system's own items reach in that strip, and `bottom`
 * how far up from the foot, in CSS pixels: the folded Duo in landscape keeps
 * them at the foot.
 */
export interface VerticalBar {
  side: "left" | "right" | "none";
  top: number;
  bottom: number;
  /**
   * The system's items in the band across the top of the screen, wherever
   * they stand in it — the status bar's, on a display without a side strip —
   * for a page that sits in that band beside them.
   */
  statusItems: ScreenRect[];
}

export interface ScreenRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type HomeControlCommand = "new" | "open" | "library" | "settings";

export interface NativeHomeControlsState {
  enabled: HomeControlCommand[];
  appearance: "light" | "dark" | "system";
}

/** Total excluded edges of the full web view in CSS pixels, not additive padding. */
export interface NativeContentInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface NativeHomePresentation {
  active: boolean;
  /** Every value must be finite and nonnegative, even when inactive. */
  insets: NativeContentInsets;
}

export interface NativeHomeControlsSession {
  /** Initial acknowledged snapshot; later snapshots arrive through update/events. */
  presentation: NativeHomePresentation;
  update(state: NativeHomeControlsState): Promise<NativeHomePresentation>;
  /** Immediately stops callbacks; resolves once native ownership and listeners are removed. */
  dispose(): Promise<void>;
}

export interface NativeHomeControlsCallbacks {
  onCommand(command: HomeControlCommand): void;
  onPresentation(presentation: NativeHomePresentation): void;
}

export interface MenuState {
  enabled: string[];
  checked: string[];
  /**
   * A text field has focus. Single-key commands stand aside then, so the key
   * types into the field rather than running a command.
   */
  editingText: boolean;
}

/**
 * Thrown by file operations on a host without `fileStorage`. Reaching one is a
 * bug in the caller: guard with `hasFileStorage()` first.
 */
export class PlatformUnsupportedError extends Error {
  constructor(operation: string) {
    super(`${operation} is unavailable on this platform`);
    this.name = "PlatformUnsupportedError";
  }
}

export interface PlatformBridge {
  mountSettings?: MountNativeSettings;
  readonly name: string;
  readonly capabilities: PlatformCapabilities;

  getAppVersion(): Promise<string>;

  // File storage — only callable when capabilities.fileStorage is true.
  saveDialog(options: SaveDialogOptions): Promise<string | null>;
  /**
   * Choose a location and write in one step, for hosts that export rather than
   * save in place — an export picker needs the file to exist before it can be
   * placed, so it cannot be split into a dialog then a write. Absent where
   * `saveDialog` followed by `writeTextFile` is the right shape. Bytes are
   * written as they are; a string is written as UTF-8 text.
   */
  exportDocument?(name: string, contents: string | Uint8Array): Promise<string | null>;
  openDialog(options: OpenDialogOptions): Promise<string | null>;
  openRecent(path: string): Promise<{ path: string; content: string } | null>;
  readTextFile(path: string): Promise<string>;
  writeTextFile(path: string, contents: string): Promise<void>;
  writeBinaryFile(path: string, data: Uint8Array): Promise<void>;
  exists(path: string): Promise<boolean>;
  mkdir(path: string, recursive?: boolean): Promise<void>;
  readDir(path: string): Promise<DirEntry[]>;
  remove(path: string): Promise<void>;
  homeDir(): Promise<string>;
  join(...parts: string[]): Promise<string>;
  /**
   * Where this host keeps app data — saved element types, diagram styles, and
   * the recent-files list. Absolute on the desktop; relative to the app's own
   * document store on a sandboxed host.
   *
   * A host decides its own convention rather than every caller assembling one,
   * because what reads as natural differs by platform: a leading dot marks a
   * config directory on a desktop, but on iPadOS it only makes the directory
   * invisible in Files, which is the sole way in.
   */
  appDataDir(): Promise<string>;

  // App icon — rejects where capabilities.appIcon is "none". The host keeps
  // the choice, since it may need it before any renderer exists.
  getAppIcon(): Promise<AppIcon>;
  setAppIcon(icon: AppIcon): Promise<AppIcon>;

  // Updates — inert rather than throwing when capabilities.autoUpdate is false,
  // so the UI can render a real state without special-casing the call.
  getUpdateState(): Promise<UpdateState>;
  checkForUpdates(): Promise<void>;
  downloadUpdate(): Promise<void>;
  installUpdate(): Promise<void>;
  getUpdateSettings(): Promise<UpdateSettings>;
  setUpdateSettings(patch: Partial<UpdateSettings>): Promise<UpdateSettings>;
  openReleasePage(): Promise<void>;
  onUpdateState(listener: (state: UpdateState) => void): () => void;

  // Unsaved changes. Where the host can close the app — a window's close
  // button, quitting, a browser tab — it holds the close while `edited` is
  // true; a host that is only ever suspended ignores both.
  setDocumentState(edited: boolean, name: string): void;
  /**
   * The user chose Save or Don't Save at the host's own prompt. The handler
   * resolves true once the window may close: saved, or discarded. False keeps
   * it open — a save that was cancelled or failed. Returns an unsubscribe.
   */
  onCloseRequested(handler: (choice: "save" | "discard") => Promise<boolean>): () => void;

  // Native menu bar, on a host that draws one from the renderer's description.
  // Elsewhere these do nothing: Electron's menu is built in the main process.
  setAppMenu(menu: NativeMenuGroup[]): void;
  setAppMenuState(state: MenuState): void;
  /** A command chosen from the menu or by its key equivalent. Returns an unsubscribe. */
  onAppMenuCommand(listener: (id: string) => void): () => void;

  /**
   * The system's vertical bar, now and whenever it moves. Called at once with
   * the current one where the host knows it; never called where there is none.
   * Returns an unsubscribe.
   */
  onVerticalBar(listener: (bar: VerticalBar) => void): () => void;

  /** Library root overlay capability; active acknowledgement alone replaces its DOM. */
  mountLibrary?: MountNativeLibrary;
  mountHomeShelf?: import("./preludeHomeShelfContract").MountNativeHomeShelf;
  /** Hands the app theme's colors to a native shell whose controls draw their own. */
  applyTheme?: (theme: import("./preludeTheme").NativeTheme) => Promise<void>;
  mountTypes?: import("./preludeTypesContract").MountNativeTypes;
  mountEditor?: import("./preludeEditorContract").MountNativeEditor;
  mountEditorForms?: import("./preludeEditorFormsContract").MountNativeEditorForms;

  /** An attempt is supported; only an acknowledged active snapshot replaces web controls. */
  mountHomeControls?(
    state: NativeHomeControlsState,
    callbacks: NativeHomeControlsCallbacks,
  ): Promise<NativeHomeControlsSession | null>;
}
