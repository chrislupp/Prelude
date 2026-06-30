import { app, BrowserWindow, dialog, ipcMain } from "electron";
import type { OpenDialogOptions, SaveDialogOptions } from "electron";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { homedir } from "node:os";
import { promises as fs } from "node:fs";

const __dirname = dirname(fileURLToPath(import.meta.url));

// Runtime app icon. In dev it lives in the repo's build/ dir; when packaged
// it's copied into the app's resources (see electron-builder extraResources).
const iconPath = app.isPackaged
  ? join(process.resourcesPath, "icon.png")
  : join(__dirname, "../../build/icon.png");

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
      sandbox: false,
    },
  });

  win.on("ready-to-show", () => win.show());

  const devUrl = process.env["ELECTRON_RENDERER_URL"];
  if (devUrl) {
    win.loadURL(devUrl);
  } else {
    win.loadFile(join(__dirname, "../renderer/index.html"));
  }
}

function registerIpc(): void {
  ipcMain.handle("dialog:save", (_e, options: SaveDialogOptions) =>
    dialog.showSaveDialog(options).then((r) => (r.canceled ? null : (r.filePath ?? null))),
  );

  ipcMain.handle("dialog:open", (_e, options: OpenDialogOptions) =>
    dialog
      .showOpenDialog({ ...options, properties: ["openFile"] })
      .then((r) => (r.canceled || r.filePaths.length === 0 ? null : r.filePaths[0])),
  );

  ipcMain.handle("fs:readTextFile", (_e, path: string) => fs.readFile(path, "utf-8"));

  ipcMain.handle("fs:writeTextFile", (_e, path: string, contents: string) =>
    fs.writeFile(path, contents, "utf-8"),
  );

  ipcMain.handle("fs:writeBinaryFile", (_e, path: string, data: Uint8Array) =>
    fs.writeFile(path, Buffer.from(data)),
  );

  ipcMain.handle("fs:exists", async (_e, path: string) => {
    try {
      await fs.access(path);
      return true;
    } catch {
      return false;
    }
  });

  ipcMain.handle("fs:mkdir", (_e, path: string, recursive: boolean) =>
    fs.mkdir(path, { recursive }).then(() => undefined),
  );

  ipcMain.handle("fs:readDir", (_e, path: string) =>
    fs.readdir(path, { withFileTypes: true }).then((entries) =>
      entries.map((e) => ({ name: e.name, isDirectory: e.isDirectory() })),
    ),
  );

  ipcMain.handle("fs:remove", (_e, path: string) => fs.rm(path, { recursive: true, force: true }));

  ipcMain.handle("path:homeDir", () => homedir());

  ipcMain.handle("path:join", (_e, ...parts: string[]) => join(...parts));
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
