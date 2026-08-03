// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

const SAFE_FILE_ID = /^[a-z0-9_-]+$/i;

/** True when an id is usable as an app-managed filename. */
export function isSafeFileId(id: string): boolean {
  return SAFE_FILE_ID.test(id);
}

/** Ensures an app-managed filename cannot escape its intended directory. */
export function assertSafeFileId(id: string): string {
  if (!isSafeFileId(id)) {
    throw new Error("Template IDs may contain only letters, numbers, underscores, and hyphens");
  }
  return id;
}
