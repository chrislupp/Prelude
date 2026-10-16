// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { appDataPath } from "./appData";
import { exists, hasFileStorage, mkdir, readDir, readTextFile, remove, writeTextFile } from "./desktop";
import type { DiagramJSON } from "./diagramFile";

/**
 * Recovery snapshots: a copy of a diagram's unsaved changes, kept in the
 * app-data store while they exist, so that a crash, a force quit, or iPadOS
 * ending a suspended app costs seconds of work rather than all of it.
 *
 * Each renderer session writes one file of its own, named for the session.
 * Any other file in the directory belongs to a session that ended without
 * saving or discarding — the app runs one window at a time — and is what the
 * home screen offers back. Keeping one file per session rather than a single
 * slot means a new session's edits never overwrite changes from an earlier one
 * that nobody has looked at yet.
 */

export const RECOVERY_VERSION = 1;
const RECOVERY_DIR = "recovery";
/** Session ids are generated here; anything else in the directory is ignored. */
const RECOVERY_FILE = /^([A-Za-z0-9-]+)\.json$/;

export interface RecoverySnapshot {
  version: typeof RECOVERY_VERSION;
  /** ISO time of the last write. */
  savedAt: string;
  /** Where the diagram was last saved or opened from; null if never saved. */
  filePath: string | null;
  diagram: DiagramJSON;
}

export interface RecoveryEntry extends RecoverySnapshot {
  /** The session that wrote it. */
  id: string;
}

function newSessionId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

const sessionId = newSessionId();

const recoveryFile = (id: string) => appDataPath(RECOVERY_DIR, `${id}.json`);

/** Writes this session's snapshot, replacing the previous one. */
export async function writeRecovery(diagram: DiagramJSON, filePath: string | null): Promise<void> {
  if (!hasFileStorage()) return;
  const snapshot: RecoverySnapshot = {
    version: RECOVERY_VERSION,
    savedAt: new Date().toISOString(),
    filePath,
    diagram,
  };
  await mkdir(await appDataPath(RECOVERY_DIR));
  await writeTextFile(await recoveryFile(sessionId), JSON.stringify(snapshot));
}

/** Removes this session's snapshot: its changes were saved or discarded. */
export async function clearRecovery(): Promise<void> {
  await discardRecovery(sessionId);
}

/** Removes a snapshot. Missing is fine — the outcome is the same. */
export async function discardRecovery(id: string): Promise<void> {
  if (!hasFileStorage() || !RECOVERY_FILE.test(`${id}.json`)) return;
  try {
    await remove(await recoveryFile(id));
  } catch {
    // Already gone.
  }
}

function isSnapshot(value: unknown): value is RecoverySnapshot {
  const v = value as Partial<RecoverySnapshot> | null;
  return (
    !!v &&
    typeof v === "object" &&
    v.version === RECOVERY_VERSION &&
    typeof v.savedAt === "string" &&
    !Number.isNaN(Date.parse(v.savedAt)) &&
    (v.filePath === null || typeof v.filePath === "string") &&
    !!v.diagram &&
    typeof v.diagram === "object"
  );
}

/**
 * Snapshots left by earlier sessions, newest first. One that can't be read is
 * skipped rather than reported: it holds nothing that could be restored, and
 * an error the user can do nothing about would only stand between them and
 * the snapshots that can be.
 */
export async function listRecoveries(): Promise<RecoveryEntry[]> {
  if (!hasFileStorage()) return [];
  let names: string[];
  try {
    // Checked first: on iPadOS a missing directory is logged as an error by
    // the filesystem plugin on every launch, though nothing is wrong.
    const dir = await appDataPath(RECOVERY_DIR);
    if (!(await exists(dir))) return [];
    names = (await readDir(dir)).filter((e) => !e.isDirectory).map((e) => e.name);
  } catch {
    return [];
  }
  const entries: RecoveryEntry[] = [];
  for (const name of names) {
    const id = RECOVERY_FILE.exec(name)?.[1];
    if (!id || id === sessionId) continue;
    try {
      const parsed: unknown = JSON.parse(await readTextFile(await recoveryFile(id)));
      if (isSnapshot(parsed)) entries.push({ ...parsed, id });
    } catch {
      // Unreadable; see above.
    }
  }
  return entries.sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt));
}

/** Test seam: this session's id. */
export const recoverySessionId = (): string => sessionId;
