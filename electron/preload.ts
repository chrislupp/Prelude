import { contextBridge, ipcRenderer } from "electron";

export interface SaveDialogOptions {
  title?: string;
  defaultPath?: string;
  filters?: { name: string; extensions: string[] }[];
}

export interface OpenDialogOptions {
  title?: string;
  filters?: { name: string; extensions: string[] }[];
}

export interface DirEntry {
  name: string;
  isDirectory: boolean;
}

const electronAPI = {
  saveDialog: (options: SaveDialogOptions): Promise<string | null> =>
    ipcRenderer.invoke("dialog:save", options),
  openDialog: (options: OpenDialogOptions): Promise<string | null> =>
    ipcRenderer.invoke("dialog:open", options),
  openRecent: (path: string): Promise<{ path: string; content: string } | null> =>
    ipcRenderer.invoke("dialog:openRecent", path),
  readTextFile: (path: string): Promise<string> => ipcRenderer.invoke("fs:readTextFile", path),
  writeTextFile: (path: string, contents: string): Promise<void> =>
    ipcRenderer.invoke("fs:writeTextFile", path, contents),
  writeBinaryFile: (path: string, data: Uint8Array): Promise<void> =>
    ipcRenderer.invoke("fs:writeBinaryFile", path, data),
  exists: (path: string): Promise<boolean> => ipcRenderer.invoke("fs:exists", path),
  mkdir: (path: string, recursive: boolean): Promise<void> =>
    ipcRenderer.invoke("fs:mkdir", path, recursive),
  readDir: (path: string): Promise<DirEntry[]> => ipcRenderer.invoke("fs:readDir", path),
  remove: (path: string): Promise<void> => ipcRenderer.invoke("fs:remove", path),
  homeDir: (): Promise<string> => ipcRenderer.invoke("path:homeDir"),
  join: (...parts: string[]): Promise<string> => ipcRenderer.invoke("path:join", ...parts),
};

export type ElectronAPI = typeof electronAPI;

contextBridge.exposeInMainWorld("electronAPI", electronAPI);
