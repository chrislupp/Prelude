// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { join } from "node:path";
import { promises as fs } from "node:fs";
import { appDataDirectory, assertConfigPath } from "./appData";
import { parseUpdateSettings, sanitizeUpdateSettingsPatch } from "./updateLogic";
import { DEFAULT_UPDATE_SETTINGS } from "./updateTypes";
import type { UpdateSettings } from "./updateTypes";

/**
 * Main-process settings file.
 *
 * These live here rather than in renderer localStorage because the main process
 * needs them at app.whenReady() — before any renderer exists — to decide whether
 * to schedule the startup check and which release channel to ask for.
 */
const settingsPath = join(appDataDirectory, "settings.json");

async function readSettingsFile(): Promise<unknown> {
  try {
    const contents = await fs.readFile(await assertConfigPath(settingsPath), "utf-8");
    return JSON.parse(contents) as unknown;
  } catch {
    // Missing, unreadable, or corrupt — callers fall back to defaults.
    return null;
  }
}

export async function readUpdateSettings(): Promise<UpdateSettings> {
  return parseUpdateSettings(await readSettingsFile());
}

export async function writeUpdateSettings(patch: Partial<UpdateSettings>): Promise<UpdateSettings> {
  const existing = (await readSettingsFile()) as Record<string, unknown> | null;
  const current = parseUpdateSettings(existing);
  const next: UpdateSettings = { ...current, ...sanitizeUpdateSettingsPatch(patch) };
  const document = { ...(existing ?? {}), updates: next };

  const resolvedPath = await assertConfigPath(settingsPath);
  const tempPath = `${resolvedPath}.tmp`;
  try {
    await fs.mkdir(appDataDirectory, { recursive: true });
    await fs.writeFile(await assertConfigPath(tempPath), `${JSON.stringify(document, null, 2)}\n`, "utf-8");
    await fs.rename(tempPath, resolvedPath);
  } catch {
    // Settings are best-effort: a read-only home directory must not break the
    // updater, it just means the choice does not survive a restart.
    return next;
  }
  return next;
}

export { DEFAULT_UPDATE_SETTINGS };
