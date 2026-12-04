// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { N2Template } from "mdo-n2";
import { isSafeFileId } from "./safeFileId";
import { isWellFormedMetadata, pickMetadata, setTemplateMetadata } from "./templateMetadata";

/**
 * Element types that ship inside the app, one JSON file per type under
 * `src/data/templates/`. Vite inlines every file below into the renderer bundle
 * at build time, which electron-builder packs into the installed app — so these
 * need no filesystem access and are available in the browser too.
 *
 * To add a type, drop another file in that directory. No code change needed.
 *
 * File contract:
 * - The filename (minus `.json`) becomes the id, prefixed with `builtin_`, so it
 *   must contain only letters, numbers, underscores, and hyphens. The filesystem
 *   is therefore the uniqueness authority and the files carry no `id` field.
 * - `name` is a non-empty string; `type` is one of `BUILTIN_ELEMENT_TYPES`;
 *   `inputs` and `outputs` are optional arrays of non-empty strings. `origin`,
 *   `license`, and `defaultVersion` are optional strings and `authors` and
 *   `versions` optional arrays of strings (see `templateMetadata.ts`).
 * - Unknown keys are ignored, so extra fields can be added later without
 *   breaking older builds.
 * - The payload shape matches what `saveTemplate` writes, so files move between
 *   here and the app-data store's `templates` directory unchanged.
 *
 * A malformed file is skipped rather than thrown so a bad edit cannot white-screen
 * the app; `builtinTemplates.test.ts` fails if any file is dropped.
 */
const files = import.meta.glob<unknown>("../data/templates/*.json", {
  eager: true,
  import: "default",
});

export const BUILTIN_TEMPLATE_ID_PREFIX = "builtin_";

export const BUILTIN_ELEMENT_TYPES = ["explicit", "implicit", "solver", "driver", "datablock"] as const;

/** True for ids belonging to a shipped built-in, never to a user library entry. */
export function isBuiltinTemplateId(id: string): boolean {
  return id.startsWith(BUILTIN_TEMPLATE_ID_PREFIX);
}

function variableNames(value: unknown): string[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value)) return null;
  if (!value.every((v) => typeof v === "string" && v.trim().length > 0)) return null;
  return [...value];
}

/**
 * Validates one template file's contents into a frozen `N2Template`, deriving the
 * id from its path. Returns null when the path or contents break the contract.
 */
export function parseBuiltinTemplateFile(path: string, raw: unknown): N2Template | null {
  const basename = path.split("/").pop()?.replace(/\.json$/, "") ?? "";
  if (!isSafeFileId(basename)) return null;

  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const entry = raw as Record<string, unknown>;

  const name = typeof entry["name"] === "string" ? entry["name"].trim() : "";
  if (!name) return null;

  const type = entry["type"];
  if (typeof type !== "string" || !(BUILTIN_ELEMENT_TYPES as readonly string[]).includes(type)) {
    return null;
  }

  const inputs = variableNames(entry["inputs"]);
  const outputs = variableNames(entry["outputs"]);
  if (!inputs || !outputs) return null;

  const template = new N2Template(`${BUILTIN_TEMPLATE_ID_PREFIX}${basename}`, name, type);
  template.inputs = Object.freeze(inputs) as string[];
  template.outputs = Object.freeze(outputs) as string[];
  if (!isWellFormedMetadata(entry)) return null;
  setTemplateMetadata(template, pickMetadata(entry));
  return Object.freeze(template);
}

/** Read-only element types that ship with Prelude, sorted by name. */
export const BUILTIN_ELEMENT_TEMPLATES: readonly N2Template[] = Object.entries(files)
  .map(([path, raw]) => parseBuiltinTemplateFile(path, raw))
  .filter((tmpl): tmpl is N2Template => tmpl !== null)
  .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
