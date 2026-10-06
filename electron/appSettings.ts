// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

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
  return parseUpdateSettings(await readSettingsFile());
}

export async function writeUpdateSettings(patch: Partial<UpdateSettings>): Promise<UpdateSettings> {
  const current = parseUpdateSettings(await readSettingsFile());
  const next: UpdateSettings = { ...current, ...sanitizeUpdateSettingsPatch(patch) };
  await writeSettingsEntry("updates", next);
  return next;
}

export async function readAppIcon(): Promise<AppIcon> {
  return parseAppIcon((await readSettingsFile())?.["appIcon"]);
}

export async function writeAppIcon(icon: AppIcon): Promise<AppIcon> {
  await writeSettingsEntry("appIcon", icon);
  return icon;
}

export { DEFAULT_UPDATE_SETTINGS };
