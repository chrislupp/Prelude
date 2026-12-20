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

import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { homedir } from "node:os";
import { promises as fs } from "node:fs";

/** Every file the app writes on the user's behalf lives under this directory. */
export const appDataDirectory = resolve(homedir(), ".prelude");

export function isPathInside(path: string, directory: string): boolean {
  const relativePath = relative(directory, path);
  return relativePath === "" || (!relativePath.startsWith(`..${sep}`) && relativePath !== ".." && !isAbsolute(relativePath));
}

export function normalizePath(path: unknown): string {
  if (typeof path !== "string" || path.length === 0) throw new Error("Invalid file path");
  return resolve(path);
}

/**
 * Resolves a path that must live inside the app data directory, rejecting any
 * symlink along the way so a planted link cannot redirect a write outside it.
 */
export async function assertConfigPath(path: unknown): Promise<string> {
  const normalized = normalizePath(path);
  if (!isPathInside(normalized, appDataDirectory)) throw new Error("Path is outside the app data directory");
  const pathParts = relative(appDataDirectory, normalized).split(sep).filter(Boolean);
  let currentPath = appDataDirectory;
  for (const part of pathParts) {
    try {
      const stat = await fs.lstat(currentPath);
      if (stat.isSymbolicLink()) throw new Error("Symlinks are not permitted in the app data directory");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    currentPath = join(currentPath, part);
  }
  try {
    const stat = await fs.lstat(currentPath);
    if (stat.isSymbolicLink()) throw new Error("Symlinks are not permitted in the app data directory");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  return normalized;
}
