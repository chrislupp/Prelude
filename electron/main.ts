import { app, BrowserWindow, dialog, ipcMain } from "electron";
import type { IpcMainInvokeEvent, OpenDialogOptions, SaveDialogOptions } from "electron";
import { fileURLToPath } from "node:url";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { homedir } from "node:os";
import { promises as fs } from "node:fs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rendererDirectory = join(__dirname, "../renderer");
const appDataDirectory = resolve(homedir(), ".prelude");
const grantedFilePaths = new Set<string>();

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

function assertConfigPath(path: unknown): string {
  const normalized = normalizePath(path);
  if (!isPathInside(normalized, appDataDirectory)) throw new Error("Path is outside the app data directory");
  return normalized;
}

function assertReadableOrWritablePath(path: unknown): string {
  const normalized = normalizePath(path);
  if (isPathInside(normalized, appDataDirectory) || grantedFilePaths.has(normalized)) return normalized;
  throw new Error("File access requires a user-selected path");
}

function grantFilePath(path: string): string {
  const normalized = normalizePath(path);
  grantedFilePaths.add(normalized);
  return normalized;
}

function grantSaveFilePath(path: string, filters: { name: string; extensions: string[] }[] | undefined): string {
  const normalized = grantFilePath(path);
  for (const extension of filters?.flatMap((filter) => filter.extensions) ?? []) {
    if (!normalized.toLowerCase().endsWith(`.${extension.toLowerCase()}`)) {
      grantedFilePaths.add(`${normalized}.${extension}`);
    }
  }
  return normalized;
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
    return isPathInside(resolve(fileURLToPath(url)), rendererDirectory);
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
    win.loadFile(join(__dirname, "../renderer/index.html"));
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
    return result.canceled || !result.filePath ? null : grantSaveFilePath(result.filePath, filters);
  });

  ipcMain.handle("dialog:open", async (event, options: OpenDialogOptions) => {
    assertTrustedSender(event);
    const result = await dialog.showOpenDialog({
      title: typeof options?.title === "string" ? options.title : undefined,
      filters: sanitizeFilters(options?.filters),
      properties: ["openFile"],
    });
    return result.canceled || result.filePaths.length === 0 ? null : grantFilePath(result.filePaths[0]);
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
    const grantedPath = grantFilePath(candidate);
    return { path: grantedPath, content: await fs.readFile(grantedPath, "utf-8") };
  });

  ipcMain.handle("fs:readTextFile", (event, path: string) => {
    assertTrustedSender(event);
    return fs.readFile(assertReadableOrWritablePath(path), "utf-8");
  });

  ipcMain.handle("fs:writeTextFile", (event, path: string, contents: string) => {
    assertTrustedSender(event);
    if (typeof contents !== "string") throw new Error("Invalid file contents");
    return fs.writeFile(assertReadableOrWritablePath(path), contents, "utf-8");
  });

  ipcMain.handle("fs:writeBinaryFile", (event, path: string, data: Uint8Array) => {
    assertTrustedSender(event);
    if (!(data instanceof Uint8Array)) throw new Error("Invalid binary data");
    return fs.writeFile(assertReadableOrWritablePath(path), Buffer.from(data));
  });

  ipcMain.handle("fs:exists", async (event, path: string) => {
    assertTrustedSender(event);
    try {
      await fs.access(assertReadableOrWritablePath(path));
      return true;
    } catch {
      return false;
    }
  });

  ipcMain.handle("fs:mkdir", (event, path: string, recursive: boolean) => {
    assertTrustedSender(event);
    return fs.mkdir(assertConfigPath(path), { recursive: recursive === true }).then(() => undefined);
  });

  ipcMain.handle("fs:readDir", (event, path: string) => {
    assertTrustedSender(event);
    return fs.readdir(assertConfigPath(path), { withFileTypes: true }).then((entries) =>
      entries.map((e) => ({ name: e.name, isDirectory: e.isDirectory() })),
    );
  });

  ipcMain.handle("fs:remove", (event, path: string) => {
    assertTrustedSender(event);
    return fs.rm(assertConfigPath(path), { recursive: true, force: true });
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

  registerIpc();
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
