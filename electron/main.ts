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

import { app, BrowserWindow, dialog, ipcMain, net, protocol, session } from "electron";
import type { IpcMainInvokeEvent, OpenDialogOptions, SaveDialogOptions } from "electron";
import { fileURLToPath, pathToFileURL } from "node:url";
import { basename, dirname, join, resolve } from "node:path";
import { homedir } from "node:os";
import { promises as fs } from "node:fs";
import { appDataDirectory, assertConfigPath, isPathInside, normalizePath } from "./appData";
import { CloseGuard } from "./closeGuard";
import type { CloseChoice } from "./closeGuard";
import {
  APP_ICON_REACH_ARG,
  DEFAULT_APP_ICON,
  appIconFile,
  installedIconFile,
  isAppIcon,
  restoreInstalledIconAtLaunch,
} from "./appIcon";
import type { AppIcon } from "./appIcon";
import { readAppIcon, writeAppIcon } from "./appSettings";
import { hasCustomIcon, setBundleIcon, writableAppBundle } from "./installedIcon";
import { appHost, appScheme, assertTrustedSender, isTrustedRendererUrl } from "./ipcSecurity";
import { buildAppMenu, setFileMenuState } from "./menu";
import { availableCloudProviders, registerCloudIpc, unconfiguredCloudProviders } from "./cloud";
import { CLOUD_PROVIDERS_ARG, CLOUD_UNCONFIGURED_ARG } from "./cloudTypes";
import { checkForUpdates, initUpdater, registerUpdateIpc, scheduleStartupCheck } from "./updater";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rendererDirectory = join(__dirname, "../renderer");
const maxTextFileBytes = 10 * 1024 * 1024;
const maxWriteBytes = 50 * 1024 * 1024;
const grantedFilePaths = new Map<number, Set<string>>();
/** One per window, keyed by its webContents id; see CloseGuard. */
const closeGuards = new Map<number, CloseGuard>();
const closeChoices: CloseChoice[] = ["save", "discard", "cancel"];
const maxDocumentNameLength = 256;

protocol.registerSchemesAsPrivileged([
  {
    scheme: appScheme,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
    },
  },
]);

// Runtime app icons. In dev they live in the repo's build/app-icons; when
// packaged they're copied into the app's resources (see electron-builder
// extraResources).
const appIconDirectory = app.isPackaged
  ? join(process.resourcesPath, "app-icons")
  : join(__dirname, "../../build/app-icons");
const appIconPath = (icon: AppIcon): string => join(appIconDirectory, appIconFile(icon, process.platform));

/** The icon chosen in Settings. */
let appIcon: AppIcon = DEFAULT_APP_ICON;

/**
 * The installed .app whose custom icon follows the choice, so Finder and the
 * Dock keep showing it after Prelude quits. Null where the choice reaches only
 * the running app: Windows, Linux, dev, and a bundle this user can't write.
 */
let installedBundle: string | null = null;

function showAppIcon(icon: AppIcon): void {
  appIcon = icon;
  // macOS ignores the window icon and draws the Dock's instead.
  if (process.platform === "darwin") app.dock?.setIcon(appIconPath(icon));
  else for (const win of BrowserWindow.getAllWindows()) win.setIcon(appIconPath(icon));
}

// A failure leaves the bundle as it was, and the running icon has changed
// regardless. A dark choice that didn't stick is tried again at next launch.
async function applyInstalledIcon(icon: AppIcon): Promise<void> {
  if (!installedBundle) return;
  const file = installedIconFile(icon);
  await setBundleIcon(installedBundle, file && join(appIconDirectory, file));
}

async function assertReadableOrWritablePath(event: IpcMainInvokeEvent, path: unknown): Promise<string> {
  const normalized = normalizePath(path);
  if (isPathInside(normalized, appDataDirectory)) return assertConfigPath(normalized);
  if (grantedFilePaths.get(event.sender.id)?.has(normalized)) return normalized;
  throw new Error("File access requires a user-selected path");
}

function fileGrantsFor(event: IpcMainInvokeEvent): Set<string> {
  const webContentsId = event.sender.id;
  let grants = grantedFilePaths.get(webContentsId);
  if (!grants) {
    grants = new Set<string>();
    grantedFilePaths.set(webContentsId, grants);
    event.sender.once("destroyed", () => grantedFilePaths.delete(webContentsId));
  }
  return grants;
}

function grantFilePath(event: IpcMainInvokeEvent, path: string): string {
  const normalized = normalizePath(path);
  fileGrantsFor(event).add(normalized);
  return normalized;
}

function grantSaveFilePath(
  event: IpcMainInvokeEvent,
  path: string,
  filters: { name: string; extensions: string[] }[] | undefined,
): string {
  const normalized = grantFilePath(event, path);
  const grants = fileGrantsFor(event);
  for (const extension of filters?.flatMap((filter) => filter.extensions) ?? []) {
    if (!normalized.toLowerCase().endsWith(`.${extension.toLowerCase()}`)) {
      grants.add(`${normalized}.${extension}`);
    }
  }
  return normalized;
}

async function readTextFile(path: string): Promise<string> {
  const stat = await fs.stat(path);
  if (!stat.isFile()) throw new Error("Path is not a regular file");
  if (stat.size > maxTextFileBytes) throw new Error("File exceeds the 10 MB import limit");
  return fs.readFile(path, "utf-8");
}

function assertWriteSize(size: number): void {
  if (size > maxWriteBytes) throw new Error("File exceeds the 50 MB write limit");
}

function sanitizeFilters(filters: unknown): { name: string; extensions: string[] }[] | undefined {
  if (!Array.isArray(filters)) return undefined;
  return filters
    .filter(
      (filter): filter is { name: string; extensions: string[] } =>
        typeof filter?.name === "string" &&
        Array.isArray(filter.extensions) &&
        filter.extensions.every((extension: unknown) => typeof extension === "string" && /^[a-z0-9]+$/i.test(extension)),
    )
    .map((filter) => ({ name: filter.name, extensions: filter.extensions }));
}

function registerAppProtocol(): void {
  protocol.handle(appScheme, (request) => {
    try {
      const url = new URL(request.url);
      if (url.host !== appHost) return new Response("Not found", { status: 404 });
      const assetPath = resolve(rendererDirectory, `.${decodeURIComponent(url.pathname)}`);
      if (!isPathInside(assetPath, rendererDirectory)) return new Response("Not found", { status: 404 });
      return net.fetch(pathToFileURL(assetPath).toString());
    } catch {
      return new Response("Not found", { status: 404 });
    }
  });
}

function configureSessionSecurity(): void {
  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
}

/**
 * Asks what to do with unsaved changes, as a sheet on the window. Save and
 * Don't Save go to the renderer, which owns the diagram and its recovery
 * snapshot, and which answers through `document:resolveClose`.
 */
async function askUnsavedChanges(win: BrowserWindow, name: string): Promise<CloseChoice> {
  const { response } = await dialog.showMessageBox(win, {
    type: "warning",
    message: `Do you want to save the changes you made to “${name}”?`,
    detail: "Your changes will be lost if you don’t save them.",
    buttons: ["Save", "Don’t Save", "Cancel"],
    defaultId: 0,
    cancelId: 2,
    noLink: true,
  });
  return closeChoices[response] ?? "cancel";
}

async function promptUnsavedChanges(win: BrowserWindow, guard: CloseGuard): Promise<void> {
  const choice = await askUnsavedChanges(win, guard.documentName);
  if (win.isDestroyed() || guard.answer(choice)) return;
  win.webContents.send("document:closeRequested", choice);
}

/**
 * A crashed renderer takes its unsaved changes with it, apart from the
 * recovery snapshot it last wrote, which the next renderer offers back.
 */
async function reportRendererGone(win: BrowserWindow): Promise<void> {
  if (win.isDestroyed()) return;
  const { response } = await dialog.showMessageBox(win, {
    type: "error",
    message: "Prelude’s window stopped unexpectedly.",
    detail: "Unsaved changes from up to a few seconds before are kept, and offered when the window reopens.",
    buttons: ["Reopen", "Close Window"],
    defaultId: 0,
    cancelId: 1,
    noLink: true,
  });
  if (win.isDestroyed()) return;
  if (response === 0) win.webContents.reload();
  else win.close();
}

function createWindow(): void {
  const win = new BrowserWindow({
    title: "Prelude",
    width: 1280,
    height: 860,
    show: false,
    icon: appIconPath(appIcon),
    webPreferences: {
      preload: join(__dirname, "../preload/preload.js"),
      additionalArguments: [
        `${APP_ICON_REACH_ARG}${installedBundle ? "installed" : "running"}`,
        `${CLOUD_PROVIDERS_ARG}${availableCloudProviders().join(",")}`,
        `${CLOUD_UNCONFIGURED_ARG}${unconfiguredCloudProviders().join(",")}`,
      ],
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: false,
    },
  });

  const webContentsId = win.webContents.id;
  const guard = new CloseGuard();
  closeGuards.set(webContentsId, guard);
  win.on("closed", () => closeGuards.delete(webContentsId));
  win.on("close", (event) => {
    const decision = guard.close();
    if (decision === "allow") return;
    event.preventDefault();
    if (decision === "prompt") void promptUnsavedChanges(win, guard);
  });
  // A reload replaces the renderer, and with it whatever it reported. Not
  // did-start-loading: that also fires for the renderer's own in-page route
  // changes, and would forget the report the moment the editor opened.
  win.webContents.on("did-navigate", () => {
    guard.reset();
    if (process.platform === "darwin") win.setDocumentEdited(false);
  });
  win.webContents.on("render-process-gone", (_event, details) => {
    if (details.reason === "clean-exit") return;
    guard.reset();
    void reportRendererGone(win);
  });

  win.on("ready-to-show", () => {
    win.show();
    void scheduleStartupCheck();
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (event, url) => {
    if (!isTrustedRendererUrl(url)) event.preventDefault();
  });

  const devUrl = process.env["ELECTRON_RENDERER_URL"];
  if (devUrl) {
    win.loadURL(devUrl);
  } else {
    win.loadURL(`${appScheme}://${appHost}/index.html`);
  }
}

function registerIpc(): void {
  ipcMain.handle("dialog:save", async (event, options: SaveDialogOptions) => {
    assertTrustedSender(event);
    const filters = sanitizeFilters(options?.filters);
    const result = await dialog.showSaveDialog({
      title: typeof options?.title === "string" ? options.title : undefined,
      defaultPath: typeof options?.defaultPath === "string" ? basename(options.defaultPath) : undefined,
      filters,
    });
    return result.canceled || !result.filePath ? null : grantSaveFilePath(event, result.filePath, filters);
  });

  ipcMain.handle("dialog:open", async (event, options: OpenDialogOptions) => {
    assertTrustedSender(event);
    const result = await dialog.showOpenDialog({
      title: typeof options?.title === "string" ? options.title : undefined,
      filters: sanitizeFilters(options?.filters),
      properties: ["openFile"],
    });
    return result.canceled || result.filePaths.length === 0 ? null : grantFilePath(event, result.filePaths[0]);
  });

  ipcMain.handle("dialog:openRecent", async (event, path: string) => {
    assertTrustedSender(event);
    const candidate = normalizePath(path);
    // A vanished entry answers null rather than throwing: the renderer drops it
    // from the recent list, which is the only useful outcome. An error here
    // would be reported as a failure the user cannot act on.
    try {
      if (!(await fs.stat(candidate)).isFile()) return null;
    } catch {
      return null;
    }
    const grantedPath = grantFilePath(event, candidate);
    return { path: grantedPath, content: await readTextFile(grantedPath) };
  });

  ipcMain.handle("fs:readTextFile", async (event, path: string) => {
    assertTrustedSender(event);
    return readTextFile(await assertReadableOrWritablePath(event, path));
  });

  ipcMain.handle("fs:writeTextFile", async (event, path: string, contents: string) => {
    assertTrustedSender(event);
    if (typeof contents !== "string") throw new Error("Invalid file contents");
    assertWriteSize(Buffer.byteLength(contents, "utf-8"));
    return fs.writeFile(await assertReadableOrWritablePath(event, path), contents, "utf-8");
  });

  ipcMain.handle("fs:writeBinaryFile", async (event, path: string, data: Uint8Array) => {
    assertTrustedSender(event);
    if (!(data instanceof Uint8Array)) throw new Error("Invalid binary data");
    assertWriteSize(data.byteLength);
    return fs.writeFile(await assertReadableOrWritablePath(event, path), Buffer.from(data));
  });

  ipcMain.handle("fs:exists", async (event, path: string) => {
    assertTrustedSender(event);
    try {
      await fs.access(await assertReadableOrWritablePath(event, path));
      return true;
    } catch {
      return false;
    }
  });

  ipcMain.handle("fs:mkdir", async (event, path: string, recursive: boolean) => {
    assertTrustedSender(event);
    await fs.mkdir(await assertConfigPath(path), { recursive: recursive === true });
  });

  ipcMain.handle("fs:readDir", async (event, path: string) => {
    assertTrustedSender(event);
    const entries = await fs.readdir(await assertConfigPath(path), { withFileTypes: true });
    return entries.map((e) => ({ name: e.name, isDirectory: e.isDirectory() }));
  });

  ipcMain.handle("fs:remove", async (event, path: string) => {
    assertTrustedSender(event);
    return fs.rm(await assertConfigPath(path), { recursive: true, force: true });
  });

  ipcMain.handle("path:homeDir", (event) => {
    assertTrustedSender(event);
    return homedir();
  });

  ipcMain.handle("path:join", (event, ...parts: string[]) => {
    assertTrustedSender(event);
    if (!parts.every((part) => typeof part === "string")) throw new Error("Invalid path parts");
    return join(...parts);
  });

  ipcMain.handle("menu:fileState", (event, home: unknown, diagram: unknown, canSave: unknown) => {
    assertTrustedSender(event);
    if (typeof home !== "boolean" || typeof diagram !== "boolean" || typeof canSave !== "boolean" ||
        (home && diagram) || (canSave && !diagram)) throw new Error("Invalid menu state");
    setFileMenuState(home, diagram, canSave);
  });

  ipcMain.handle("document:ask", async (event, kind: unknown, name: unknown) => {
    assertTrustedSender(event);
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win || typeof name !== "string") return "cancel";
    const label = name.slice(0, maxDocumentNameLength);
    if (kind === "unsavedChanges") return askUnsavedChanges(win, label);
    if (kind !== "discardRecovery") return "cancel";
    const { response } = await dialog.showMessageBox(win, {
      type: "warning", message: `Discard the recovered changes to “${label}”?`,
      buttons: ["Cancel", "Discard"], defaultId: 0, cancelId: 0, noLink: true,
    });
    return response === 1 ? "discard" : "cancel";
  });

  ipcMain.handle("document:setState", (event, edited: unknown, name: unknown) => {
    assertTrustedSender(event);
    if (typeof edited !== "boolean" || typeof name !== "string") throw new Error("Invalid document state");
    closeGuards.get(event.sender.id)?.setDocument(edited, name.slice(0, maxDocumentNameLength));
    // The dot in the close button that marks unsaved changes on macOS.
    if (process.platform === "darwin") BrowserWindow.fromWebContents(event.sender)?.setDocumentEdited(edited);
  });

  ipcMain.handle("document:resolveClose", (event, proceed: unknown) => {
    assertTrustedSender(event);
    const guard = closeGuards.get(event.sender.id);
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!guard || !win) return;
    const outcome = guard.resolve(proceed === true);
    if (outcome === "quit") app.quit();
    else if (outcome === "close") win.close();
  });

  ipcMain.handle("appIcon:get", (event) => {
    assertTrustedSender(event);
    return appIcon;
  });

  // The value names a file under the app's own resources, so anything but one
  // of the two icons is refused rather than joined into a path.
  ipcMain.handle("appIcon:set", async (event, icon: unknown) => {
    assertTrustedSender(event);
    if (!isAppIcon(icon)) throw new Error("Invalid app icon");
    showAppIcon(icon);
    await applyInstalledIcon(icon);
    return writeAppIcon(icon);
  });
}

// A second instance would fight the first over an in-place update install.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    const [existing] = BrowserWindow.getAllWindows();
    if (!existing) return;
    if (existing.isMinimized()) existing.restore();
    existing.focus();
  });

  app.whenReady().then(async () => {
    // Read before the first window, which takes its icon from this. The
    // packaged .app already carries the light icon in icon.icns, and setting
    // the Dock icon anyway would replace the one macOS draws from it — so on
    // macOS this only runs in dev or for the dark icon.
    appIcon = await readAppIcon();
    if (process.platform === "darwin" && (!app.isPackaged || appIcon !== DEFAULT_APP_ICON)) {
      showAppIcon(appIcon);
    }
    installedBundle = await writableAppBundle();
    if (installedBundle && restoreInstalledIconAtLaunch(appIcon, await hasCustomIcon(installedBundle))) {
      void applyInstalledIcon(appIcon);
    }
    // Gives the NSIS updater a stable relaunch identity on Windows.
    if (process.platform === "win32") app.setAppUserModelId("com.clupp.prelude");

    registerAppProtocol();
    configureSessionSecurity();
    registerIpc();
    registerCloudIpc();
    buildAppMenu({
      onCheckForUpdates: () => void checkForUpdates("manual"),
      onCommand: (id) => {
        const window = BrowserWindow.getFocusedWindow();
        if (window && closeGuards.has(window.webContents.id)) window.webContents.send("menu:command", id);
      },
    });
    initUpdater();
    registerUpdateIpc(() => {
      for (const guard of closeGuards.values()) guard.approve();
    });
    createWindow();

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on("before-quit", () => {
    for (const guard of closeGuards.values()) guard.beginQuit();
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
}
