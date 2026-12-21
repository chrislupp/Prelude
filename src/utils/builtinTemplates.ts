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

import { N2Template } from "mdo-n2";
import { isSafeFileId } from "./safeFileId";
import { isWellFormedMetadata, pickMetadata, setTemplateMetadata } from "./templateMetadata";

/**
 * Element types that ship inside the app, one JSON file per type under
 * `src/data/templates/`. Vite inlines every file below into the renderer bundle
 * at build time, which electron-builder packs into the installed app — so these
 * need no filesystem access and are available in the browser too.
 *
 * Ordinary variable rules live in configuration. A Philote setup key also
 * selects local logic for shapes and names derived from structured options.
 *
 * File contract:
 * - The filename (minus `.json`) becomes the id, prefixed with `builtin_`, so it
 *   must contain only letters, numbers, underscores, and hyphens. The filesystem
 *   is therefore the uniqueness authority and the files carry no `id` field.
 * - `name` is a non-empty string; `type` is one of `BUILTIN_ELEMENT_TYPES`;
 *   `inputs` and `outputs` are optional arrays of non-empty strings. `origin`,
 *   `license`, and `defaultVersion` are optional strings and `authors` and
 *   `versions` optional arrays of strings (see `templateMetadata.ts`).
 * - A versionDefinitions map supplies a full inputs/outputs pair and optional
 *   configuration for each version. The default also supplies the table row.
 *   In shipped files only, identical releases can name another version with
 *   a complete definition. Each gets its own copy on load.
 * - Unknown keys are ignored, so extra fields can be added later without
 *   breaking older builds.
 * - Saved templates always contain the expanded definitions.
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

// Metadata is already detached by setTemplateMetadata. Protect the nested
// option arrays and rules as well as the top-level lists.
function freezeBuiltin(value: object) {
  Object.freeze(value);
  for (const field of Object.values(value)) {
    if (field && typeof field === "object" && !Object.isFrozen(field)) freezeBuiltin(field);
  }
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
  template.inputs = inputs;
  template.outputs = outputs;
  if (!isWellFormedMetadata(entry)) return null;
  try {
    const metadata = pickMetadata(entry);
    const definitions = metadata.versionDefinitions;
    if (definitions && typeof definitions === "object" && !Array.isArray(definitions)) {
      const interfaces = new Map(Object.entries(definitions));
      metadata.versionDefinitions = Object.fromEntries(
        [...interfaces].map(([tag, value]) => [tag, typeof value === "string" ? interfaces.get(value) : value]),
      );
    }
    setTemplateMetadata(template, metadata);
  } catch {
    return null;
  }
  freezeBuiltin(template);
  return template;
}

/** Read-only element types that ship with Prelude, sorted by name. */
export const BUILTIN_ELEMENT_TEMPLATES: readonly N2Template[] = Object.entries(files)
  .map(([path, raw]) => parseBuiltinTemplateFile(path, raw))
  .filter((tmpl): tmpl is N2Template => tmpl !== null)
  .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
