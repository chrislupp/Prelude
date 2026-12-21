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
