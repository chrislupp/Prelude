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

import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { UpdateSettings } from "./updateTypes";

const mocks = vi.hoisted(() => {
  // A minimal emitter, written out because vi.hoisted() runs before imports.
  const listeners = new Map<string, ((...args: unknown[]) => void)[]>();

  const autoUpdater = {
    autoDownload: true,
    autoInstallOnAppQuit: false,
    allowDowngrade: true,
    allowPrerelease: false,
    forceDevUpdateConfig: false,
    logger: {} as unknown,
    checkForUpdates: vi.fn(async () => null),
    downloadUpdate: vi.fn(async () => []),
    quitAndInstall: vi.fn(),
    on(event: string, listener: (...args: unknown[]) => void) {
      listeners.set(event, [...(listeners.get(event) ?? []), listener]);
      return autoUpdater;
    },
    emit(event: string, ...args: unknown[]) {
      for (const listener of listeners.get(event) ?? []) listener(...args);
    },
    removeAllListeners() {
      listeners.clear();
    },
  };

  return {
    app: { isPackaged: true, getVersion: vi.fn(() => "0.2.0") },
    autoUpdater,
    ipcMain: { handle: vi.fn() },
    shell: { openExternal: vi.fn(async () => undefined) },
    settings: { autoCheck: true, allowPrerelease: false } as UpdateSettings,
    setCheckForUpdatesEnabled: vi.fn(),
  };
});

vi.mock("electron", () => ({
  app: mocks.app,
  BrowserWindow: { getAllWindows: () => [] },
  ipcMain: mocks.ipcMain,
  shell: mocks.shell,
}));

vi.mock("electron-updater", () => ({ autoUpdater: mocks.autoUpdater }));

vi.mock("./menu", () => ({ setCheckForUpdatesEnabled: mocks.setCheckForUpdatesEnabled }));

vi.mock("./appSettings", () => ({
  readUpdateSettings: vi.fn(async () => ({ ...mocks.settings })),
  writeUpdateSettings: vi.fn(async (patch: Partial<UpdateSettings>) => {
    Object.assign(mocks.settings, patch);
    return { ...mocks.settings };
  }),
}));

const originalPlatform = process.platform;

function setPlatform(platform: NodeJS.Platform): void {
  Object.defineProperty(process, "platform", { value: platform, configurable: true });
}

async function loadUpdater() {
  vi.resetModules();
  return import("./updater");
}

beforeEach(() => {
  // CI runs these on Linux; pin the platform so support does not depend on host.
  setPlatform("darwin");
  mocks.app.isPackaged = true;
  mocks.settings.autoCheck = true;
  mocks.settings.allowPrerelease = false;
  mocks.autoUpdater.removeAllListeners();
  mocks.autoUpdater.autoDownload = true;
  mocks.autoUpdater.allowPrerelease = false;
  mocks.autoUpdater.forceDevUpdateConfig = false;
  delete process.env["PRELUDE_UPDATER_DEV"];
  vi.clearAllMocks();
  vi.useRealTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

afterAll(() => {
  Object.defineProperty(process, "platform", { value: originalPlatform, configurable: true });
});

describe("initUpdater", () => {
  it("disables automatic downloading so nothing transfers without consent", async () => {
    const updater = await loadUpdater();
    updater.initUpdater();
    expect(mocks.autoUpdater.autoDownload).toBe(false);
    expect(mocks.autoUpdater.autoInstallOnAppQuit).toBe(true);
    expect(mocks.autoUpdater.allowDowngrade).toBe(false);
  });

  it("reports the running version", async () => {
    const updater = await loadUpdater();
    updater.initUpdater();
    expect(updater.getUpdateState().currentVersion).toBe("0.2.0");
  });

  it("marks an unpackaged build unsupported and never checks", async () => {
    mocks.app.isPackaged = false;
    const updater = await loadUpdater();
    updater.initUpdater();
    expect(updater.getUpdateState().status).toBe("unsupported");
    await updater.checkForUpdates("manual");
    expect(mocks.autoUpdater.checkForUpdates).not.toHaveBeenCalled();
  });

  it("marks an apt-managed Linux install unsupported", async () => {
    setPlatform("linux");
    delete process.env["APPIMAGE"];
    const updater = await loadUpdater();
    updater.initUpdater();
    expect(updater.getUpdateState().status).toBe("unsupported");
  });

  it("does not honour the dev feed override in a packaged build", async () => {
    process.env["PRELUDE_UPDATER_DEV"] = "1";
    mocks.app.isPackaged = true;
    const updater = await loadUpdater();
    updater.initUpdater();
    expect(mocks.autoUpdater.forceDevUpdateConfig).toBe(false);
  });
});

describe("checkForUpdates", () => {
  it("re-reads allowPrerelease before every check", async () => {
    const updater = await loadUpdater();
    updater.initUpdater();

    await updater.checkForUpdates("manual");
    expect(mocks.autoUpdater.allowPrerelease).toBe(false);

    // Toggling the setting must take effect without an app restart.
    mocks.settings.allowPrerelease = true;
    await updater.checkForUpdates("manual");
    expect(mocks.autoUpdater.allowPrerelease).toBe(true);
  });

  it("collapses concurrent checks into one", async () => {
    const updater = await loadUpdater();
    updater.initUpdater();
    await Promise.all([updater.checkForUpdates("auto"), updater.checkForUpdates("manual")]);
    expect(mocks.autoUpdater.checkForUpdates).toHaveBeenCalledTimes(1);
  });

  it("classifies a 404 during an automatic check as unavailable, not an error", async () => {
    const updater = await loadUpdater();
    updater.initUpdater();
    mocks.autoUpdater.checkForUpdates.mockRejectedValueOnce(
      Object.assign(new Error("Cannot find latest release"), { code: "ERR_UPDATER_LATEST_VERSION_NOT_FOUND" }),
    );
    await updater.checkForUpdates("auto");
    const state = updater.getUpdateState();
    expect(state.status).toBe("unavailable");
    expect(state.trigger).toBe("auto");
  });

  it("surfaces an unrecognised failure as an error", async () => {
    const updater = await loadUpdater();
    updater.initUpdater();
    mocks.autoUpdater.checkForUpdates.mockRejectedValueOnce(new Error("boom"));
    await updater.checkForUpdates("manual");
    expect(updater.getUpdateState().status).toBe("error");
  });
});

describe("update events", () => {
  it("records an available update with plain-text release notes", async () => {
    const updater = await loadUpdater();
    updater.initUpdater();
    mocks.autoUpdater.emit("update-available", {
      version: "0.3.0",
      releaseName: "Prelude 0.3.0",
      releaseNotes: "<p>Adds <b>things</b></p><script>alert(1)</script>",
      releaseDate: "2026-07-30T00:00:00Z",
    });

    const state = updater.getUpdateState();
    expect(state.status).toBe("available");
    expect(state.availableVersion).toBe("0.3.0");
    expect(state.releaseNotes).toBe("Adds things");
  });

  it("clamps download progress into 0..100", async () => {
    const updater = await loadUpdater();
    updater.initUpdater();
    mocks.autoUpdater.emit("download-progress", { percent: 142.7, transferred: 5, total: 10, bytesPerSecond: 3 });
    expect(updater.getUpdateState().percent).toBe(100);
  });
});

describe("consent gates", () => {
  it("refuses to download when no update is available", async () => {
    const updater = await loadUpdater();
    updater.initUpdater();
    await expect(updater.downloadUpdate()).rejects.toThrow(/No update is ready/);
    expect(mocks.autoUpdater.downloadUpdate).not.toHaveBeenCalled();
  });

  it("downloads once an update is available", async () => {
    const updater = await loadUpdater();
    updater.initUpdater();
    mocks.autoUpdater.emit("update-available", { version: "0.3.0" });
    await updater.downloadUpdate();
    expect(mocks.autoUpdater.downloadUpdate).toHaveBeenCalledTimes(1);
  });

  it("refuses to install before a download completes", async () => {
    const updater = await loadUpdater();
    updater.initUpdater();
    mocks.autoUpdater.emit("update-available", { version: "0.3.0" });
    expect(() => updater.installUpdate()).toThrow(/No update has been downloaded/);
    expect(mocks.autoUpdater.quitAndInstall).not.toHaveBeenCalled();
  });

  it("installs once the download has completed", async () => {
    const updater = await loadUpdater();
    updater.initUpdater();
    mocks.autoUpdater.emit("update-downloaded", { version: "0.3.0" });
    updater.installUpdate();
    expect(mocks.autoUpdater.quitAndInstall).toHaveBeenCalledTimes(1);
  });
});

describe("scheduleStartupCheck", () => {
  it("checks shortly after launch when auto-check is on", async () => {
    vi.useFakeTimers();
    const updater = await loadUpdater();
    updater.initUpdater();
    await updater.scheduleStartupCheck();
    expect(mocks.autoUpdater.checkForUpdates).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(5000);
    expect(mocks.autoUpdater.checkForUpdates).toHaveBeenCalledTimes(1);
  });

  it("checks once per launch even if a window is recreated", async () => {
    vi.useFakeTimers();
    const updater = await loadUpdater();
    updater.initUpdater();
    // macOS re-fires ready-to-show when the dock icon reopens the window.
    await updater.scheduleStartupCheck();
    await vi.advanceTimersByTimeAsync(5000);
    await updater.scheduleStartupCheck();
    await vi.advanceTimersByTimeAsync(5000);
    expect(mocks.autoUpdater.checkForUpdates).toHaveBeenCalledTimes(1);
  });

  it("schedules nothing when auto-check is off, but manual checks still work", async () => {
    vi.useFakeTimers();
    mocks.settings.autoCheck = false;
    const updater = await loadUpdater();
    updater.initUpdater();
    await updater.scheduleStartupCheck();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(mocks.autoUpdater.checkForUpdates).not.toHaveBeenCalled();

    vi.useRealTimers();
    await updater.checkForUpdates("manual");
    expect(mocks.autoUpdater.checkForUpdates).toHaveBeenCalledTimes(1);
  });
});

describe("openReleasesPage", () => {
  it("opens only the hard-coded releases URL", async () => {
    const updater = await loadUpdater();
    updater.initUpdater();
    await updater.openReleasesPage();
    expect(mocks.shell.openExternal).toHaveBeenCalledWith("https://github.com/chrislupp/Prelude/releases");
  });

  it("targets the tag of the update it found", async () => {
    const updater = await loadUpdater();
    updater.initUpdater();
    mocks.autoUpdater.emit("update-available", { version: "0.3.0" });
    await updater.openReleasesPage();
    expect(mocks.shell.openExternal).toHaveBeenCalledWith("https://github.com/chrislupp/Prelude/releases/tag/0.3.0");
  });
});
