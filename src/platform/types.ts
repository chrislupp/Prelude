// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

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
  readonly name: string;
  readonly capabilities: PlatformCapabilities;

  getAppVersion(): Promise<string>;

  // File storage — only callable when capabilities.fileStorage is true.
  saveDialog(options: SaveDialogOptions): Promise<string | null>;
  /**
   * Choose a location and write in one step, for hosts that export rather than
   * save in place — an export picker needs the file to exist before it can be
   * placed, so it cannot be split into a dialog then a write. Absent where
   * `saveDialog` followed by `writeTextFile` is the right shape.
   */
  exportDocument?(name: string, contents: string): Promise<string | null>;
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
}
