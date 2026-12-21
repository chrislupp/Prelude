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

import { app } from "electron";
import { join } from "node:path";
import { promises as fs } from "node:fs";
import { appDataDirectory, assertConfigPath } from "./appData";
import { parseAppIcon } from "./appIcon";
import type { AppIcon } from "./appIcon";
import { parseUpdateSettings, sanitizeUpdateSettingsPatch } from "./updateLogic";
import { DEFAULT_UPDATE_SETTINGS } from "./updateTypes";
import type { UpdateSettings } from "./updateTypes";

/**
 * Main-process settings file.
 *
 * These live here rather than in renderer localStorage because the main process
 * needs them at app.whenReady() — before any renderer exists — to decide whether
 * to schedule the startup check, which release channel to ask for, and which
 * icon the first window and the Dock should show.
 */
const settingsPath = join(appDataDirectory, "settings.json");

async function readSettingsFile(): Promise<Record<string, unknown> | null> {
  try {
    const contents = await fs.readFile(await assertConfigPath(settingsPath), "utf-8");
    const parsed = JSON.parse(contents) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  } catch {
    // Missing, unreadable, or corrupt — callers fall back to defaults.
    return null;
  }
}

/** Replaces one top-level entry, keeping every other one as it was on disk. */
async function writeSettingsEntry(key: string, value: unknown): Promise<void> {
  const document = { ...((await readSettingsFile()) ?? {}), [key]: value };
  const resolvedPath = await assertConfigPath(settingsPath);
  const tempPath = `${resolvedPath}.tmp`;
  try {
    await fs.mkdir(appDataDirectory, { recursive: true });
    await fs.writeFile(await assertConfigPath(tempPath), `${JSON.stringify(document, null, 2)}\n`, "utf-8");
    await fs.rename(tempPath, resolvedPath);
  } catch {
    // Settings are best-effort: a read-only home directory must not break the
    // updater, it just means the choice does not survive a restart.
  }
}

export async function readUpdateSettings(): Promise<UpdateSettings> {
  return parseUpdateSettings(await readSettingsFile(), app.getVersion());
}

export async function writeUpdateSettings(patch: Partial<UpdateSettings>): Promise<UpdateSettings> {
  // Changing automatic checks must not turn the version-dependent default
  // into a permanent opt-in when a beta tester returns to a stable build.
  const stored = sanitizeUpdateSettingsPatch((await readSettingsFile())?.updates);
  const updates = { ...stored, ...sanitizeUpdateSettingsPatch(patch) };
  await writeSettingsEntry("updates", updates);
  return parseUpdateSettings({ updates }, app.getVersion());
}

export async function readAppIcon(): Promise<AppIcon> {
  return parseAppIcon((await readSettingsFile())?.["appIcon"]);
}

export async function writeAppIcon(icon: AppIcon): Promise<AppIcon> {
  await writeSettingsEntry("appIcon", icon);
  return icon;
}

export { DEFAULT_UPDATE_SETTINGS };
