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

import { appDataDir, exists, homeDir, join, mkdir, readDir, readTextFile, remove, writeTextFile } from "./desktop";

/**
 * One door to the app-data store: saved element types, diagram styles, and the
 * recent-files list.
 *
 * The location is the host's to choose (see `PlatformBridge.appDataDir`), so
 * nothing here assembles a path out of `homeDir()` and a hardcoded directory
 * name. Callers ask for what they want — `appDataPath("templates")` — and get
 * the right place on whichever host they are running.
 */

/**
 * Where the store used to live on every host: a dotted directory under the home
 * directory. Still the answer on the desktop, which is why the migration below
 * compares paths rather than assuming a move is needed.
 */
const LEGACY_DIR = ".prelude";

/** Migration runs at most once per session, and before any read of the store. */
let migration: Promise<void> | null = null;

/**
 * Copies a tree, leaving anything already at the destination alone.
 *
 * Every file in the store is small JSON, so a text copy is sufficient and keeps
 * this to the file operations every host already implements — no new native
 * surface for a move that happens once.
 */
async function copyInto(from: string, to: string): Promise<void> {
  await mkdir(to);
  for (const entry of await readDir(from)) {
    const source = await join(from, entry.name);
    const destination = await join(to, entry.name);
    if (entry.isDirectory) {
      await copyInto(source, destination);
    } else if (!(await exists(destination))) {
      await writeTextFile(destination, await readTextFile(source));
    }
  }
}

/**
 * Moves a store left behind at the old dotted location into the current one.
 *
 * Skipped on any host where the two resolve to the same directory, which is
 * every desktop install — there the dotted name is still correct. It only does
 * real work on iPadOS, where the store moved out of hiding.
 *
 * Copy-then-delete rather than a rename, and it merges instead of replacing, so
 * an interrupted run simply resumes: files already carried over are skipped and
 * the legacy directory is removed only once its contents are safely across.
 */
async function migrateLegacyStore(current: string): Promise<void> {
  const legacy = await join(await homeDir(), LEGACY_DIR);
  if (legacy === current) return;
  if (!(await exists(legacy))) return;

  await copyInto(legacy, current);
  await remove(legacy);
}

/**
 * A path inside the app-data store, creating nothing. Call with no arguments
 * for the store's own directory.
 *
 * Only valid where `hasFileStorage()` is true; elsewhere the underlying bridge
 * rejects, matching every other file operation.
 */
export async function appDataPath(...parts: string[]): Promise<string> {
  const base = await appDataDir();
  if (!migration) {
    migration = migrateLegacyStore(base).catch((e) => {
      // A failed migration must not take the app's storage down with it: the
      // new location still works, and the legacy directory is left untouched
      // for the next launch to retry.
      console.warn("Failed to migrate the previous app-data directory:", e);
    });
  }
  await migration;
  return parts.length ? join(base, ...parts) : base;
}

/** Test seam: forces the next appDataPath() to re-run the migration check. */
export function resetAppDataMigration(): void {
  migration = null;
}
