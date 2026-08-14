// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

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
