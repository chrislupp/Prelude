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

import { exists, hasFileStorage, mkdir, readDir, readTextFile, writeTextFile, remove, join } from "./desktop";
import { appDataPath } from "./appData";
import { assertSafeFileId } from "./safeFileId";
import { slugTemplateId, uniqueTemplateName } from "./templateNaming";
import {
  groupFileElementCount,
  groupFileName,
  parseGroupFile,
  withGroupMeta,
} from "./groupSnapshot";
import type { GroupFileJSON } from "./groupSnapshot";

/**
 * The group library: groups a user saved out of one diagram to place in
 * another. Stored beside the element types in the host's app-data directory,
 * one file per group, in the same format `groupSnapshot` writes.
 */

const GROUPS_DIR = "groups";

/** A library entry, as the UI needs it: metadata plus the file behind it. */
export interface SavedGroup {
  /** Filename stem; unique within the library. */
  id: string;
  name: string;
  description: string;
  /** Elements inside, the group itself included. */
  elementCount: number;
  json: GroupFileJSON;
  /** The file as written, which is what a preview is rendered from. */
  content: string;
}

async function groupsPath(): Promise<string> {
  return appDataPath(GROUPS_DIR);
}

async function ensureGroupsDir(): Promise<string> {
  const dir = await groupsPath();
  if (!(await exists(dir))) {
    await mkdir(dir, true);
  }
  return dir;
}

function toEntry(id: string, json: GroupFileJSON, content: string): SavedGroup {
  return {
    id,
    name: groupFileName(json),
    description: json.prelude.description ?? "",
    elementCount: groupFileElementCount(json),
    json,
    content,
  };
}

/**
 * Every saved group, alphabetical. Empty where there is nowhere to write.
 *
 * A file that no longer parses as a group is skipped rather than thrown on.
 * The store cannot be browsed on iPadOS at all, so one bad file must not be
 * able to take the whole library out of reach.
 */
export async function loadSavedGroups(onIssue?: (message: string) => void): Promise<SavedGroup[]> {
  if (!hasFileStorage()) return [];

  const dir = await groupsPath();
  if (!(await exists(dir))) return [];

  const groups: SavedGroup[] = [];
  for (const entry of await readDir(dir)) {
    if (!entry.name?.endsWith(".json")) continue;
    try {
      const content = await readTextFile(await join(dir, entry.name));
      const json = parseGroupFile(content);
      if (!json) { onIssue?.(`Skipped invalid saved group ${entry.name}`); continue; }
      groups.push(toEntry(entry.name.replace(/\.json$/, ""), json, content));
    } catch (e) {
      onIssue?.(`Skipped unreadable saved group ${entry.name}`);
      console.warn(`Skipping unreadable saved group ${entry.name}:`, e);
    }
  }

  return groups.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

async function write(id: string, json: GroupFileJSON): Promise<SavedGroup> {
  const dir = await ensureGroupsDir();
  const content = JSON.stringify(json, null, 2);
  await writeTextFile(await join(dir, `${assertSafeFileId(id)}.json`), content);
  return toEntry(id, json, content);
}

/**
 * Writes a new library entry, slugging an id no existing entry uses. The name
 * is the caller's to choose — `uniqueGroupName` is there for prefilling a form
 * with one that is free — and only the id is forced apart, so one entry can
 * never overwrite another.
 */
export async function createSavedGroup(
  json: GroupFileJSON,
  name: string,
  description: string,
  existing: readonly SavedGroup[],
): Promise<SavedGroup> {
  const named = withGroupMeta(json, name, description);
  const id = slugTemplateId(groupFileName(named), existing.map((g) => g.id));
  return write(id, named);
}

/**
 * Renames or re-describes an entry in place.
 *
 * Unlike a new save this overwrites whatever `id` holds, because the id is
 * known to be this entry's own: renaming must move the entry rather than leave
 * the original behind beside a copy.
 */
export async function updateSavedGroupMeta(
  group: SavedGroup,
  name: string,
  description: string,
): Promise<SavedGroup> {
  return write(group.id, withGroupMeta(group.json, name, description));
}

export async function deleteSavedGroup(id: string): Promise<void> {
  const dir = await groupsPath();
  const path = await join(dir, `${assertSafeFileId(id)}.json`);
  if (await exists(path)) {
    await remove(path);
  }
}

/** `name`, or `name (2)`, `name (3)`, … until no saved group answers to it. */
export function uniqueGroupName(name: string, existing: readonly SavedGroup[]): string {
  return uniqueTemplateName(name, existing.map((g) => g.name));
}

/** True when another entry already goes by this name (case- and space-insensitive). */
export function isDuplicateGroupName(
  name: string,
  existing: readonly SavedGroup[],
  ignoreId?: string,
): boolean {
  const candidate = name.trim().toLowerCase();
  if (!candidate) return false;
  return existing.some((g) => g.id !== ignoreId && g.name.trim().toLowerCase() === candidate);
}
