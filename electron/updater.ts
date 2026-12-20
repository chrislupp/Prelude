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

import { app, BrowserWindow, ipcMain, shell } from "electron";
import { autoUpdater } from "electron-updater";
import { readUpdateSettings, writeUpdateSettings } from "./appSettings";
import { assertTrustedSender } from "./ipcSecurity";
import { classifyUpdateError, isUpdateSupported, normalizeReleaseNotes, sanitizeUpdateSettingsPatch } from "./updateLogic";
import { createInitialUpdateState } from "./updateTypes";
import type { UpdateSettings, UpdateState, UpdateTrigger } from "./updateTypes";
import { setCheckForUpdatesEnabled } from "./menu";

/** The renderer never supplies a URL; it can only ask to open this one. */
const releasesBaseUrl = "https://github.com/chrislupp/Prelude/releases";

const startupCheckDelayMs = 5000;

let state: UpdateState = createInitialUpdateState("0.0.0");
let supported = false;
let inFlight: Promise<void> | null = null;
let startupTimer: NodeJS.Timeout | null = null;
let startupCheckScheduled = false;
let latestTag: string | null = null;

function broadcast(): void {
  // createWindow() keeps its BrowserWindow local and macOS "activate" can build a
  // new one, so a cached reference goes stale. Broadcasting sidesteps that; the
  // renderer closes the "changed before a window existed" gap by calling
  // updates:getState on mount.
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.webContents.send("updates:state", state);
  }
}

function setState(patch: Partial<UpdateState>): void {
  state = { ...state, ...patch };
  setCheckForUpdatesEnabled(supported && state.status !== "checking" && state.status !== "downloading");
  broadcast();
}

export function getUpdateState(): UpdateState {
  return state;
}

export function getReleasesUrl(): string {
  return latestTag ? `${releasesBaseUrl}/tag/${encodeURIComponent(latestTag)}` : releasesBaseUrl;
}

export async function openReleasesPage(): Promise<void> {
  const url = new URL(getReleasesUrl());
  if (url.protocol !== "https:" || url.host !== "github.com" || !url.pathname.startsWith("/chrislupp/Prelude/releases")) {
    return;
  }
  await shell.openExternal(url.toString());
}

function applyError(error: unknown): void {
  const { status, message } = classifyUpdateError(error);
  setState({ status, message, percent: 0, bytesPerSecond: 0 });
}

export function initUpdater(): void {
  state = createInitialUpdateState(app.getVersion());

  // Strictly gated on !isPackaged: letting an env var redirect a shipped build's
  // update feed would be a remote code execution path.
  const devUpdaterEnabled = !app.isPackaged && process.env["PRELUDE_UPDATER_DEV"] === "1";
  supported = devUpdaterEnabled || isUpdateSupported(process.platform, app.isPackaged, process.env);

  if (!supported) {
    setState({
      status: "unsupported",
      message:
        process.platform === "linux" && app.isPackaged
          ? "Automatic updates are only available in the AppImage build. Update through your package manager instead."
          : "Automatic updates only run in a packaged build.",
    });
    return;
  }

  if (devUpdaterEnabled) autoUpdater.forceDevUpdateConfig = true;

  autoUpdater.autoDownload = false; // consent gate: nothing downloads unencouraged
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowDowngrade = false;
  // Never assign autoUpdater.channel — doing so silently enables allowDowngrade.
  autoUpdater.logger = null;

  autoUpdater.on("checking-for-update", () => setState({ status: "checking", message: null }));

  autoUpdater.on("update-available", (info) => {
    // Release tags in this repo are bare semver, so the tag is the version.
    latestTag = info.version ?? latestTag;
    setState({
      status: "available",
      availableVersion: info.version ?? null,
      releaseName: typeof info.releaseName === "string" ? info.releaseName : null,
      releaseNotes: normalizeReleaseNotes(info.releaseNotes),
      releaseDate: typeof info.releaseDate === "string" ? info.releaseDate : null,
      message: null,
      checkedAt: Date.now(),
    });
  });

  autoUpdater.on("update-not-available", () => {
    setState({
      status: "up-to-date",
      availableVersion: null,
      message: "Prelude is up to date.",
      checkedAt: Date.now(),
    });
  });

  autoUpdater.on("download-progress", (progress) => {
    setState({
      status: "downloading",
      percent: Math.max(0, Math.min(100, Math.round(progress.percent ?? 0))),
      transferred: progress.transferred ?? 0,
      total: progress.total ?? 0,
      bytesPerSecond: progress.bytesPerSecond ?? 0,
    });
  });

  autoUpdater.on("update-downloaded", (info) => {
    setState({
      status: "downloaded",
      availableVersion: info.version ?? state.availableVersion,
      percent: 100,
      message: null,
    });
  });

  autoUpdater.on("error", (error) => applyError(error));
}

export function checkForUpdates(trigger: UpdateTrigger): Promise<void> {
  if (!supported) return Promise.resolve();
  // The menu item and the startup timer can both fire; only one check runs.
  if (inFlight) return inFlight;

  setState({ trigger, message: null });

  inFlight = (async () => {
    try {
      const settings = await readUpdateSettings();
      // Reassigned before every check: the v6 constructor otherwise derives this
      // from the running version, and the toggle must apply without a restart.
      autoUpdater.allowPrerelease = settings.allowPrerelease;
      await autoUpdater.checkForUpdates();
    } catch (error) {
      applyError(error);
    } finally {
      inFlight = null;
    }
  })();

  return inFlight;
}

export async function downloadUpdate(): Promise<void> {
  // Consent gate enforced in main, not only in the UI.
  if (state.status !== "available") throw new Error("No update is ready to download");
  setState({ status: "downloading", percent: 0, transferred: 0, total: 0, bytesPerSecond: 0 });
  try {
    await autoUpdater.downloadUpdate();
  } catch (error) {
    applyError(error);
  }
}

export function installUpdate(): void {
  if (state.status !== "downloaded") throw new Error("No update has been downloaded");
  autoUpdater.quitAndInstall();
}

export async function scheduleStartupCheck(): Promise<void> {
  // ready-to-show fires again whenever macOS recreates the window; the startup
  // check belongs to the launch, not to each window.
  if (!supported || startupCheckScheduled) return;
  startupCheckScheduled = true;
  const settings = await readUpdateSettings();
  if (!settings.autoCheck) return;
  startupTimer = setTimeout(() => {
    startupTimer = null;
    void checkForUpdates("auto");
  }, startupCheckDelayMs);
  startupTimer.unref?.();
}

function cancelStartupCheck(): void {
  if (!startupTimer) return;
  clearTimeout(startupTimer);
  startupTimer = null;
}

/**
 * `beforeInstall` runs just before the app quits to install. The renderer has
 * already asked about unsaved changes by then, and quitAndInstall closes the
 * windows itself, so their unsaved-changes guard must stand aside.
 */
export function registerUpdateIpc(beforeInstall: () => void = () => {}): void {
  ipcMain.handle("app:getVersion", (event) => {
    assertTrustedSender(event);
    return app.getVersion();
  });

  ipcMain.handle("updates:getState", (event) => {
    assertTrustedSender(event);
    return state;
  });

  ipcMain.handle("updates:check", async (event) => {
    assertTrustedSender(event);
    await checkForUpdates("manual");
  });

  ipcMain.handle("updates:download", async (event) => {
    assertTrustedSender(event);
    await downloadUpdate();
  });

  ipcMain.handle("updates:install", (event) => {
    assertTrustedSender(event);
    beforeInstall();
    installUpdate();
  });

  ipcMain.handle("updates:getSettings", async (event) => {
    assertTrustedSender(event);
    return readUpdateSettings();
  });

  ipcMain.handle("updates:setSettings", async (event, patch: unknown): Promise<UpdateSettings> => {
    assertTrustedSender(event);
    const next = await writeUpdateSettings(sanitizeUpdateSettingsPatch(patch));
    if (!next.autoCheck) cancelStartupCheck();
    return next;
  });

  ipcMain.handle("updates:openReleasePage", async (event) => {
    assertTrustedSender(event);
    await openReleasesPage();
  });
}
