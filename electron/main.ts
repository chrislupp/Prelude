import { app, BrowserWindow, dialog, ipcMain, net, protocol, session } from "electron";
import type { IpcMainInvokeEvent, OpenDialogOptions, SaveDialogOptions } from "electron";
import { fileURLToPath, pathToFileURL } from "node:url";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { homedir } from "node:os";
import { promises as fs } from "node:fs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rendererDirectory = join(__dirname, "../renderer");
const appDataDirectory = resolve(homedir(), ".prelude");
const appScheme = "prelude";
const appHost = "renderer";
const maxTextFileBytes = 10 * 1024 * 1024;
const maxWriteBytes = 50 * 1024 * 1024;
const grantedFilePaths = new Map<number, Set<string>>();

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

// Runtime app icon. In dev it lives in the repo's build/ dir; when packaged
// it's copied into the app's resources (see electron-builder extraResources).
const iconPath = app.isPackaged
  ? join(process.resourcesPath, "icon.png")
  : join(__dirname, "../../build/icon.png");

function isPathInside(path: string, directory: string): boolean {
  const relativePath = relative(directory, path);
  return relativePath === "" || (!relativePath.startsWith(`..${sep}`) && relativePath !== ".." && !isAbsolute(relativePath));
}

function normalizePath(path: unknown): string {
  if (typeof path !== "string" || path.length === 0) throw new Error("Invalid file path");
  return resolve(path);
}

async function assertConfigPath(path: unknown): Promise<string> {
  const normalized = normalizePath(path);
  if (!isPathInside(normalized, appDataDirectory)) throw new Error("Path is outside the app data directory");
  const pathParts = relative(appDataDirectory, normalized).split(sep).filter(Boolean);
  let currentPath = appDataDirectory;
  for (const part of pathParts) {
    try {
      const stat = await fs.lstat(currentPath);
      if (stat.isSymbolicLink()) throw new Error("Symlinks are not permitted in the app data directory");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    currentPath = join(currentPath, part);
  }
  try {
    const stat = await fs.lstat(currentPath);
    if (stat.isSymbolicLink()) throw new Error("Symlinks are not permitted in the app data directory");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  return normalized;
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

function isTrustedRendererUrl(url: string): boolean {
  const devUrl = process.env["ELECTRON_RENDERER_URL"];
  if (devUrl) {
    try {
      return new URL(url).origin === new URL(devUrl).origin;
    } catch {
      return false;
    }
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === `${appScheme}:` && parsed.host === appHost;
  } catch {
    return false;
  }
}

function assertTrustedSender(event: IpcMainInvokeEvent): void {
  const senderUrl = event.senderFrame?.url;
  if (!senderUrl || !isTrustedRendererUrl(senderUrl)) throw new Error("Untrusted IPC sender");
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

function createWindow(): void {
  const win = new BrowserWindow({
    title: "Prelude",
    width: 1280,
    height: 860,
    show: false,
    icon: iconPath,
    webPreferences: {
      preload: join(__dirname, "../preload/preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: false,
    },
  });

  win.on("ready-to-show", () => win.show());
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
    const confirmation = await dialog.showMessageBox({
      type: "question",
      buttons: ["Cancel", "Open"],
      defaultId: 0,
      cancelId: 0,
      message: "Open recent diagram?",
      detail: candidate,
    });
    if (confirmation.response !== 1) return null;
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
}

app.whenReady().then(() => {
  // macOS ignores the BrowserWindow icon and uses the dock icon instead.
  // The packaged .app already carries icon.icns, so this only matters in dev.
  if (process.platform === "darwin" && !app.isPackaged) {
    app.dock?.setIcon(iconPath);
  }

  registerAppProtocol();
  configureSessionSecurity();
  registerIpc();
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
