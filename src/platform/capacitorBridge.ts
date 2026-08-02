// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { Directory, Encoding, Filesystem } from "@capacitor/filesystem";
import { DEFAULT_UPDATE_SETTINGS, createInitialUpdateState } from "../../electron/updateTypes";
import { PreludeFiles, decodeBookmark, encodeBookmark, isBookmark } from "./preludeFiles";
import { PlatformUnsupportedError } from "./types";
import type { PlatformBridge } from "./types";

/**
 * iOS/iPadOS bridge over the Capacitor Filesystem plugin.
 *
 * Everything lives under one root — the app's Documents directory, which
 * Info.plist exposes to Files — so a stored path stays valid across launches
 * and recents need no security-scoped bookmarks. App data sits in a dotted
 * subdirectory that Files hides; user diagrams sit at the root, where they are
 * meant to be found.
 *
 * Files outside that store are reachable too, through the system document
 * picker. Those are identified by a security-scoped bookmark rather than a
 * path, since a path to them is meaningless on the next launch; `isBookmark`
 * decides which of the two a given identifier is.
 */

const ROOT = Directory.Documents;

/** Collapses "", ".", and duplicate separators so paths compare equal. */
export function normalizePath(...parts: string[]): string {
  const segments: string[] = [];
  for (const part of parts.join("/").split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") segments.pop();
    else segments.push(part);
  }
  return segments.join("/");
}

function toBase64(data: Uint8Array): string {
  let binary = "";
  // Chunked: spreading a large array into String.fromCharCode blows the stack.
  for (let i = 0; i < data.length; i += 0x8000) {
    binary += String.fromCharCode(...data.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

export function createCapacitorBridge(): PlatformBridge {
  const exists = async (path: string): Promise<boolean> => {
    try {
      await Filesystem.stat({ path: normalizePath(path), directory: ROOT });
      return true;
    } catch {
      return false;
    }
  };

  return {
    name: "capacitor",
    capabilities: { fileStorage: true, nativeFileDialogs: true, autoUpdate: false },

    // Capacitor reports the native build's version through its own config; the
    // launch screen falls back to omitting it rather than showing something wrong.
    getAppVersion: () => Promise.resolve(""),

    // The export picker needs the file to exist before it can be placed, so
    // saveDialog cannot ask for a location up front the way a desktop dialog
    // does. exportDocument does both at once instead.
    saveDialog: () => Promise.reject(new PlatformUnsupportedError("saveDialog")),

    openDialog: async () => {
      const result = await PreludeFiles.openDocument();
      if (result.cancelled || !result.bookmark) return null;
      return encodeBookmark(result.bookmark, result.name ?? "diagram.json");
    },

    exportDocument: async (name, contents) => {
      const result = await PreludeFiles.saveDocument({ name, contents });
      if (result.cancelled || !result.bookmark) return null;
      return encodeBookmark(result.bookmark, result.name ?? name);
    },

    openRecent: async (path) => {
      if (isBookmark(path)) {
        const { bookmark, name } = decodeBookmark(path);
        const result = await PreludeFiles.readBookmark({ bookmark });
        if (!result.found || result.contents === undefined) return null;
        // Re-encode: a stale bookmark still resolves but comes back refreshed,
        // and the caller stores what it is given.
        return { path: encodeBookmark(result.bookmark ?? bookmark, result.name ?? name), content: result.contents };
      }
      const normalized = normalizePath(path);
      if (!(await exists(normalized))) return null;
      const result = await Filesystem.readFile({
        path: normalized,
        directory: ROOT,
        encoding: Encoding.UTF8,
      });
      return { path: normalized, content: result.data as string };
    },

    readTextFile: async (path) => {
      if (isBookmark(path)) {
        const { bookmark, name } = decodeBookmark(path);
        const result = await PreludeFiles.readBookmark({ bookmark });
        if (!result.found || result.contents === undefined) {
          throw new Error(`${name} is no longer available`);
        }
        return result.contents;
      }
      const result = await Filesystem.readFile({
        path: normalizePath(path),
        directory: ROOT,
        encoding: Encoding.UTF8,
      });
      return result.data as string;
    },

    writeTextFile: async (path, contents) => {
      if (isBookmark(path)) {
        const { bookmark, name } = decodeBookmark(path);
        const result = await PreludeFiles.writeBookmark({ bookmark, contents });
        if (!result.written) throw new Error(`${name} is no longer available`);
        return;
      }
      await Filesystem.writeFile({
        path: normalizePath(path),
        directory: ROOT,
        data: contents,
        encoding: Encoding.UTF8,
        recursive: true,
      });
    },

    // No encoding means the plugin treats the payload as base64 and writes bytes.
    writeBinaryFile: async (path, data) => {
      await Filesystem.writeFile({
        path: normalizePath(path),
        directory: ROOT,
        data: toBase64(data),
        recursive: true,
      });
    },

    exists,

    mkdir: async (path, recursive = true) => {
      try {
        await Filesystem.mkdir({ path: normalizePath(path), directory: ROOT, recursive });
      } catch (error) {
        // Creating a directory that already exists is not a failure here; the
        // callers use mkdir to ensure a directory, not to claim one.
        if (!(await exists(path))) throw error;
      }
    },

    readDir: async (path) => {
      const result = await Filesystem.readdir({ path: normalizePath(path), directory: ROOT });
      return result.files.map((file) => ({
        name: file.name,
        isDirectory: file.type === "directory",
      }));
    },

    remove: async (path) => {
      const normalized = normalizePath(path);
      try {
        await Filesystem.deleteFile({ path: normalized, directory: ROOT });
      } catch {
        await Filesystem.rmdir({ path: normalized, directory: ROOT, recursive: true });
      }
    },

    // The sandbox root is the only home there is, and it is the empty prefix
    // every other path here is relative to.
    homeDir: () => Promise.resolve(""),
    join: (...parts) => Promise.resolve(normalizePath(...parts)),

    getUpdateState: () => Promise.resolve(createInitialUpdateState("", "unsupported")),
    checkForUpdates: () => Promise.resolve(),
    downloadUpdate: () => Promise.resolve(),
    installUpdate: () => Promise.resolve(),
    getUpdateSettings: () => Promise.resolve({ ...DEFAULT_UPDATE_SETTINGS }),
    setUpdateSettings: () => Promise.resolve({ ...DEFAULT_UPDATE_SETTINGS }),
    openReleasePage: () => Promise.resolve(),
    onUpdateState: () => () => {},
  };
}
