// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { registerPlugin } from "@capacitor/core";

/**
 * The native document picker, for reaching files outside the app's container.
 *
 * A URL the picker returns is security-scoped: the path alone is worthless on
 * the next launch. Every call therefore also yields a bookmark, and the renderer
 * carries that around — in the recent-files list, and as the identity of the
 * open document — instead of a path.
 */
export interface PreludeFilesPlugin {
  openDocument(): Promise<{ cancelled: boolean; name?: string; contents?: string; bookmark?: string }>;
  /** `encoding: "base64"` carries bytes, such as a PDF, rather than text. */
  saveDocument(options: { name: string; contents: string; encoding?: "base64" }): Promise<{
    cancelled: boolean;
    name?: string;
    bookmark?: string;
  }>;
  readBookmark(options: { bookmark: string }): Promise<{
    found: boolean;
    name?: string;
    contents?: string;
    bookmark?: string;
  }>;
  writeBookmark(options: { bookmark: string; contents: string }): Promise<{ written: boolean; bookmark?: string }>;
}

export const PreludeFiles = registerPlugin<PreludeFilesPlugin>("PreludeFiles");

/** Marks a path as a bookmark rather than a location inside the container. */
export const BOOKMARK_PREFIX = "bookmark:";

export function isBookmark(path: string): boolean {
  return path.startsWith(BOOKMARK_PREFIX);
}

/**
 * A bookmark carries its display name alongside the token, because the token is
 * opaque base64 and the recent-files list has to show something readable.
 */
export function encodeBookmark(bookmark: string, name: string): string {
  return `${BOOKMARK_PREFIX}${encodeURIComponent(name)}:${bookmark}`;
}

export function decodeBookmark(path: string): { bookmark: string; name: string } {
  const rest = path.slice(BOOKMARK_PREFIX.length);
  const split = rest.indexOf(":");
  if (split === -1) return { bookmark: rest, name: rest };
  return { name: decodeURIComponent(rest.slice(0, split)), bookmark: rest.slice(split + 1) };
}
