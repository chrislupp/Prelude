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

import { Directory, Encoding, Filesystem } from "@capacitor/filesystem";
import { parseAppIcon } from "../../electron/appIcon";
import { DEFAULT_UPDATE_SETTINGS, createInitialUpdateState } from "../../electron/updateTypes";
import { Haptics } from "@capacitor/haptics";
import { PreludeAppIcon } from "./preludeAppIcon";
import { PreludeMenu } from "./preludeMenu";
import { createCapacitorCloudStore } from "./preludeCloud";
import { PreludeBars } from "./preludeBars";
import { PreludeTheme } from "./preludeTheme";
import { createLibraryTransport } from "./preludeLibrary";
import { createHomeControlsTransport } from "./preludeHomeControls";
import { createHomeShelfTransport } from "./preludeHomeShelf";
import { createTypesTransport } from "./preludeTypes";
import { createEditorTransport } from "./preludeEditor";
import { createEditorFormsTransport } from "./preludeEditorForms";
import { createSettingsTransport } from "./preludeSettings";
import { createDialogTransport } from "./preludeDialog";
import { PreludeFiles, decodeBookmark, encodeBookmark, isBookmark } from "./preludeFiles";
import { PlatformUnsupportedError } from "./types";
import type { PlatformBridge, ScreenRect, VerticalBar } from "./types";

/**
 * iOS/iPadOS bridge over the Capacitor Filesystem plugin.
 *
 * A path identifies one of three things, and the prefix it carries says which:
 *
 * - No prefix — a user diagram in the app's Documents directory, which
 *   Info.plist exposes to Files. That is where diagrams are meant to be found,
 *   and a stored path stays valid across launches.
 * - `appdata:` — app data (saved types, styles, recents) in the app's Library
 *   directory. File sharing exposes Documents and nothing else, so a store kept
 *   here cannot be deleted or damaged from the device, while still being
 *   included in a backup. Documents is the wrong home for it: everything there
 *   is the user's to rearrange or throw away, and losing the type library to a
 *   stray swipe is far worse than not being able to browse it.
 * - `bookmark:` — a file outside the container entirely, reached through the
 *   system document picker and identified by a security-scoped bookmark, since
 *   a path to it is meaningless on the next launch.
 *
 * `resolvePath` decides between the first two; `isBookmark` peels off the third
 * before either is consulted.
 */

const ROOT = Directory.Documents;

/**
 * Marks a path as app data rather than a user document, selecting the Library
 * root. A prefix rather than an extra argument on every file operation: the
 * other bridges have a single filesystem and no use for the distinction, and
 * paths are already routed this way for bookmarks.
 */
const APP_DATA_PREFIX = "appdata:";

/** Not dotted — nothing hides it here, and a plain name reads better in a backup. */
const APP_DATA_DIR = `${APP_DATA_PREFIX}Prelude`;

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

/**
 * Splits a path into the plugin's two arguments, sending anything marked as app
 * data to the Library root and everything else to Documents.
 */
export function resolvePath(path: string): { path: string; directory: Directory } {
  if (path.startsWith(APP_DATA_PREFIX)) {
    return { path: normalizePath(path.slice(APP_DATA_PREFIX.length)), directory: Directory.Library };
  }
  return { path: normalizePath(path), directory: ROOT };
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
      await Filesystem.stat(resolvePath(path));
      return true;
    } catch {
      return false;
    }
  };

  return {
    name: "capacitor",
    capabilities: { fileStorage: true, nativeFileDialogs: true, autoUpdate: false, appIcon: "installed", cloud: ["icloud"], cloudUnconfigured: [], rendererMenu: true, tabSkipsButtons: true },
    cloudStores: { icloud: createCapacitorCloudStore() },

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
      const result = await PreludeFiles.saveDocument(
        typeof contents === "string" ? { name, contents } : { name, contents: toBase64(contents), encoding: "base64" },
      );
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
        ...resolvePath(normalized),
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
        ...resolvePath(path),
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
        ...resolvePath(path),
        data: contents,
        encoding: Encoding.UTF8,
        recursive: true,
      });
    },

    // No encoding means the plugin treats the payload as base64 and writes bytes.
    writeBinaryFile: async (path, data) => {
      await Filesystem.writeFile({
        ...resolvePath(path),
        data: toBase64(data),
        recursive: true,
      });
    },

    exists,

    mkdir: async (path, recursive = true) => {
      try {
        await Filesystem.mkdir({ ...resolvePath(path), recursive });
      } catch (error) {
        // Creating a directory that already exists is not a failure here; the
        // callers use mkdir to ensure a directory, not to claim one.
        if (!(await exists(path))) throw error;
      }
    },

    readDir: async (path) => {
      const result = await Filesystem.readdir(resolvePath(path));
      return result.files.map((file) => ({
        name: file.name,
        isDirectory: file.type === "directory",
      }));
    },

    remove: async (path) => {
      const target = resolvePath(path);
      try {
        await Filesystem.deleteFile(target);
      } catch {
        await Filesystem.rmdir({ ...target, recursive: true });
      }
    },

    // The sandbox root is the only home there is, and it is the empty prefix
    // every other path here is relative to. App data is reached through
    // appDataDir() instead, since it hangs off a different root.
    homeDir: () => Promise.resolve(""),
    join: (...parts) => Promise.resolve(normalizePath(...parts)),
    appDataDir: () => Promise.resolve(APP_DATA_DIR),

    // An alternate icon set, applied by the system and kept across launches.
    getAppIcon: async () => parseAppIcon((await PreludeAppIcon.getAppIcon()).icon),
    setAppIcon: async (icon) => parseAppIcon((await PreludeAppIcon.setAppIcon({ icon })).icon),

    getUpdateState: () => Promise.resolve(createInitialUpdateState("", "unsupported")),
    checkForUpdates: () => Promise.resolve(),
    downloadUpdate: () => Promise.resolve(),
    installUpdate: () => Promise.resolve(),
    getUpdateSettings: () => Promise.resolve({ ...DEFAULT_UPDATE_SETTINGS }),
    setUpdateSettings: () => Promise.resolve({ ...DEFAULT_UPDATE_SETTINGS }),
    openReleasePage: () => Promise.resolve(),
    onUpdateState: () => () => {},

    // iPadOS suspends the app rather than closing it, and may end it without
    // warning; the recovery snapshot is what keeps unsaved changes there.
    setDocumentState: () => {},
    onCloseRequested: () => () => {},

    // Native presentation. Each of these is an attempt: the shell acknowledges
    // it on the phone idiom only (`PreludePresentationGate` in Swift), and a
    // refusal leaves the page with its React controls, which is what iPad shows.
    mountHomeControls: createHomeControlsTransport(),
    mountSettings: createSettingsTransport(),
    mountEditorForms: createEditorFormsTransport(),
    mountEditor: createEditorTransport(),
    mountTypes: createTypesTransport(),
    mountHomeShelf: createHomeShelfTransport(),
    applyTheme: (theme) => PreludeTheme.apply(theme),
    mountLibrary: createLibraryTransport(),
    // Save / Discard / Cancel as a native alert on the phone; iPad answers that
    // it does not present them and keeps `window.confirm`.
    nativeDialog: createDialogTransport(),

    // Drawn natively; a failure leaves the system's own menus, which is a
    // smaller menu bar rather than a broken app.
    setAppMenu: (menu) => void PreludeMenu.setMenu({ menu }).catch(() => {}),
    setAppMenuState: (state) => void PreludeMenu.setState(state).catch(() => {}),

    // Feedback only: a device with no Taptic Engine, or a bridge that is not
    // up yet, must not turn a selection into an error.
    selectionFeedback: () => {
      try {
        void Haptics.selectionChanged().catch(() => {});
      } catch {
        // nothing to feel it with
      }
    },
    onAppMenuCommand: (listener) => {
      let removed = false;
      let handle: { remove: () => Promise<void> } | null = null;
      void PreludeMenu.addListener("command", ({ id }) => {
        if (typeof id === "string") listener(id);
      }).then((h) => {
        if (removed) void h.remove();
        else handle = h;
      });
      return () => {
        removed = true;
        void handle?.remove();
      };
    },

    // Asked once, then followed. A host without the plugin (an older native
    // shell) rejects, which leaves the toolbar where it has always been.
    onVerticalBar: (listener) => {
      let removed = false;
      let handle: { remove: () => Promise<void> } | null = null;
      const reach = (value: unknown) => (typeof value === "number" ? value : 0);
      const rects = (value: unknown): ScreenRect[] =>
        Array.isArray(value)
          ? value.filter((r): r is ScreenRect => ["x", "y", "width", "height"].every((k) => typeof r?.[k] === "number"))
          : [];
      const deliver = (bar: { side?: string; top?: unknown; bottom?: unknown; statusItems?: unknown }) => {
        if (removed) return;
        const side = bar.side === "left" || bar.side === "right" ? bar.side : "none";
        listener({ side, top: reach(bar.top), bottom: reach(bar.bottom), statusItems: rects(bar.statusItems) } satisfies VerticalBar);
      };
      void PreludeBars.addListener("layout", ({ edge, top, bottom, statusItems }) => deliver({ side: edge, top, bottom, statusItems }))
        .then((h) => {
          if (removed) void h.remove();
          else handle = h;
        })
        .catch(() => {});
      void PreludeBars.getLayout()
        .then(({ edge, top, bottom, statusItems }) => deliver({ side: edge, top, bottom, statusItems }))
        .catch(() => {});
      return () => {
        removed = true;
        void handle?.remove();
      };
    },
  };
}
