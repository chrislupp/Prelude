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

import { DEFAULT_UPDATE_SETTINGS } from "./updateTypes";
import type { UpdateSettings } from "./updateTypes";

/**
 * Framework-free decision logic for the updater. Kept free of Electron and
 * electron-updater imports so it can be unit tested in a plain Node process.
 */

const MAX_RELEASE_NOTES_LENGTH = 4000;

/** Updater/network conditions that mean "no feed right now", not "something broke". */
const UNAVAILABLE_CODES = new Set([
  // The repo is private (or has no releases yet) — /releases/latest 404s.
  "ERR_UPDATER_LATEST_VERSION_NOT_FOUND",
  "ERR_UPDATER_NO_PUBLISHED_VERSIONS",
  "ERR_UPDATER_CHANNEL_FILE_NOT_FOUND",
  "ERR_UPDATER_ZIP_FILE_NOT_FOUND",
  "HTTP_ERROR_403",
  "HTTP_ERROR_404",
  // Offline / DNS / transient network.
  "ENOTFOUND",
  "ECONNREFUSED",
  "ECONNRESET",
  "ETIMEDOUT",
  "EAI_AGAIN",
  "ERR_INTERNET_DISCONNECTED",
  "ERR_NAME_NOT_RESOLVED",
]);

const UNAVAILABLE_MESSAGE = "No updates are available right now. Check your connection, or try again later.";
const ERROR_MESSAGE = "Prelude couldn't check for updates. Please try again later.";

export interface UpdateErrorClassification {
  status: "unavailable" | "error";
  message: string;
}

/**
 * Maps an updater failure onto a user-facing outcome.
 *
 * `unavailable` is the quiet class: automatic checks never surface it, and a
 * manual check shows calm copy rather than an error. Notably this covers the
 * 404 the app gets while the repository is still private.
 */
export function classifyUpdateError(error: unknown): UpdateErrorClassification {
  const candidate = error as { code?: unknown; statusCode?: unknown; message?: unknown; stack?: unknown } | null;

  const code = typeof candidate?.code === "string" ? candidate.code : null;
  if (code && UNAVAILABLE_CODES.has(code)) return { status: "unavailable", message: UNAVAILABLE_MESSAGE };

  const statusCode = typeof candidate?.statusCode === "number" ? candidate.statusCode : null;
  if (statusCode === 403 || statusCode === 404) return { status: "unavailable", message: UNAVAILABLE_MESSAGE };

  // builder-util-runtime's newError() wraps the original and drops `statusCode`,
  // so the private-repo 404 only survives inside the embedded stack text.
  const text = `${typeof candidate?.message === "string" ? candidate.message : ""}\n${
    typeof candidate?.stack === "string" ? candidate.stack : ""
  }`;
  if (/HttpError: 40[34]\b|statusCode: 40[34]\b|"status"\s*:\s*40[34]\b/.test(text)) {
    return { status: "unavailable", message: UNAVAILABLE_MESSAGE };
  }

  return { status: "error", message: ERROR_MESSAGE };
}

const HTML_ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&apos;": "'",
  "&nbsp;": " ",
};

function stripHtml(value: string): string {
  return value
    .replace(/<\s*(script|style)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, "")
    .replace(/<\s*br\s*\/?\s*>/gi, "\n")
    .replace(/<\s*\/\s*(p|div|li|h[1-6])\s*>/gi, "\n")
    .replace(/<\s*li\b[^>]*>/gi, "- ")
    .replace(/<[^>]*>/g, "")
    .replace(/&#(\d+);/g, (_match, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&[a-z]+;|&#39;/gi, (entity) => HTML_ENTITIES[entity.toLowerCase()] ?? entity)
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * GitHub release bodies arrive as HTML. Reducing them to plain text here means
 * the renderer never has a reason to reach for dangerouslySetInnerHTML.
 */
export function normalizeReleaseNotes(notes: unknown): string | null {
  let raw: string;
  if (typeof notes === "string") {
    raw = notes;
  } else if (Array.isArray(notes)) {
    raw = notes
      .map((entry) => {
        const note = entry as { version?: unknown; note?: unknown } | null;
        const body = typeof note?.note === "string" ? note.note : "";
        const version = typeof note?.version === "string" ? note.version : null;
        return version ? `## ${version}\n${body}` : body;
      })
      .filter((entry) => entry.trim().length > 0)
      .join("\n\n");
  } else {
    return null;
  }

  const text = stripHtml(raw);
  if (text.length === 0) return null;
  return text.length > MAX_RELEASE_NOTES_LENGTH ? `${text.slice(0, MAX_RELEASE_NOTES_LENGTH).trimEnd()}…` : text;
}

/**
 * Auto-update only works from a packaged build, and on Linux only from an
 * AppImage — a .deb install is managed by apt and must never be handed an
 * AppImage to install over itself.
 */
export function isUpdateSupported(platform: NodeJS.Platform, isPackaged: boolean, env: NodeJS.ProcessEnv): boolean {
  if (!isPackaged) return false;
  if (platform === "darwin" || platform === "win32") return true;
  if (platform === "linux") return !!env["APPIMAGE"];
  return false;
}

export function parseUpdateSettings(raw: unknown): UpdateSettings {
  const updates = (raw as { updates?: unknown } | null)?.updates as Record<string, unknown> | undefined;
  if (!updates || typeof updates !== "object") return { ...DEFAULT_UPDATE_SETTINGS };
  return {
    autoCheck: typeof updates["autoCheck"] === "boolean" ? updates["autoCheck"] : DEFAULT_UPDATE_SETTINGS.autoCheck,
    allowPrerelease:
      typeof updates["allowPrerelease"] === "boolean"
        ? updates["allowPrerelease"]
        : DEFAULT_UPDATE_SETTINGS.allowPrerelease,
  };
}

/** Accepts only the two known boolean keys; everything else is dropped. */
export function sanitizeUpdateSettingsPatch(patch: unknown): Partial<UpdateSettings> {
  const source = patch as Record<string, unknown> | null;
  if (!source || typeof source !== "object") return {};
  const result: Partial<UpdateSettings> = {};
  if (typeof source["autoCheck"] === "boolean") result.autoCheck = source["autoCheck"];
  if (typeof source["allowPrerelease"] === "boolean") result.allowPrerelease = source["allowPrerelease"];
  return result;
}
