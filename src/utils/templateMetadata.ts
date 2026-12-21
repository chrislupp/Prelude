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

import { configurationError, hasRules } from "./configuration";
import type { Configuration, Definition } from "./configuration";
import { N2Template } from "mdo-n2";
import type { N2TemplateInput } from "mdo-n2";

/**
 * What is known about where an element type comes from: the repository its
 * code lives in (`origin`), who wrote it (`authors`), the terms it is under
 * (`license`), and the versions of it there are (`versions`, oldest first, so
 * the last is the latest), one of which may be the version its elements use
 * unless they choose another (`defaultVersion`). Every field is optional.
 *
 * These are facts about the type, so every element linked to it shares them
 * and none can override them; the element inspector only shows them. They are
 * never drawn.
 *
 * mdo-n2's `N2Template` has no fields for them, and `convert` ignores keys it
 * does not know, so they ride along as extra properties the same way the group
 * tab anchor does on elements. Every place that copies a type goes through
 * `copyTemplate` so none of them is dropped on the way, and every place that
 * writes one goes through `metadataFields`, so a diagram file, a group file,
 * and a library entry all spell them the same way.
 */
export interface TemplateMetadata {
  configuration?: Configuration;
  versionDefinitions?: Record<string, Definition>;
  origin: string;
  authors: string[];
  license: string;
  versions: string[];
  /** One of `versions`, or "" to use the latest. */
  defaultVersion: string;
}

export const EMPTY_TEMPLATE_METADATA: TemplateMetadata = { origin: "", authors: [], license: "", versions: [], defaultVersion: "" };

/** The fields as a file stores them: only the ones that say something. */
export interface TemplateMetadataFields {
  configuration?: Configuration;
  versionDefinitions?: Record<string, Definition>;
  origin?: string;
  authors?: string[];
  license?: string;
  versions?: string[];
  defaultVersion?: string;
}

type MetadataPatch = { [K in keyof TemplateMetadata]?: unknown };

/** A template as written to a diagram file, its metadata included. */
export type TemplateInputWithMetadata = N2TemplateInput & TemplateMetadataFields;

type N2TemplateWithMetadata = N2Template & TemplateMetadataFields;

export type VersionedDefinition = Definition & Pick<TemplateMetadataFields, "versions" | "versionDefinitions" | "defaultVersion">;

/** Reading the list for a menu or a saved element need not clone every interface. */
export function templateVersions(t: VersionedDefinition): readonly string[] {
  return t.versions ?? [];
}

export function versionOf(t: VersionedDefinition, choice = "") {
  const versions = templateVersions(t);
  return versions.includes(choice) ? choice : t.defaultVersion || versions[versions.length - 1] || "";
}

/** A version owns the entire interface, including empty lists and absent rules. */
export function definitionFor(t: VersionedDefinition, choice = ""): Definition {
  const key = versionOf(t, choice);
  return t.versionDefinitions && Object.prototype.hasOwnProperty.call(t.versionDefinitions, key)
    ? t.versionDefinitions[key] : t;
}

export function copyDefinition({ inputs, outputs, configuration }: Definition): Definition {
  return {
    inputs: [...inputs],
    outputs: [...outputs],
    ...(configuration && hasRules(configuration) && { configuration: structuredClone(configuration) }),
  };
}

export function versionDefinitionsError(t: VersionedDefinition): string | undefined {
  const map = t.versionDefinitions;
  if (map === undefined) return;
  const versions = t.versions ?? [];
  if (!map || typeof map !== "object" || Array.isArray(map) || Object.keys(map).length !== versions.length)
    return "Provide one interface for each version.";
  for (const v of versions) {
    const d = Object.prototype.hasOwnProperty.call(map, v) && map[v];
    if (!d || ![d.inputs, d.outputs].every(names => Array.isArray(names) &&
      names.every(n => typeof n === "string" && n.trim()) && new Set(names).size === names.length))
      return v + " — Provide valid input and output lists.";
    const error = configurationError(d);
    if (error) return v + " — " + error;
  }
}

function cleanText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/** Trimmed, non-empty, each entry once, in the order given; non-strings are dropped. */
function cleanList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const names = value.map(cleanText).filter((name) => name !== "");
  return [...new Set(names)];
}

/** The type's metadata, with "" and [] for what it does not record. */
export function templateMetadata(template: N2Template): TemplateMetadata {
  const t = template as N2TemplateWithMetadata;
  return {
    ...(t.versionDefinitions && { versionDefinitions: structuredClone(t.versionDefinitions) }),
    ...(t.configuration && { configuration: structuredClone(t.configuration) }),
    origin: t.origin ?? "",
    authors: t.authors ? [...t.authors] : [],
    license: t.license ?? "",
    versions: t.versions ? [...t.versions] : [],
    defaultVersion: t.defaultVersion ?? "",
  };
}

/**
 * Records the fields `patch` names on the type, cleaned up; a field left out
 * of `patch` is kept. A blank field is removed rather than stored, so it stays
 * out of saved files. A default version that is not one of the type's versions
 * — named alone, or left behind when its version is removed — is dropped too.
 */
export function setTemplateMetadata(template: N2Template, patch: MetadataPatch): void {
  const t = template as N2TemplateWithMetadata;
  if ("configuration" in patch) {
    const configuration = patch.configuration as Configuration | undefined;
    const error = configurationError({ ...template, configuration });
    if (error) throw new Error(error);
    if (hasRules(configuration)) t.configuration = structuredClone(configuration!);
    else delete t.configuration;
  }
  if ("origin" in patch) {
    const origin = cleanText(patch.origin);
    if (origin) t.origin = origin;
    else delete t.origin;
  }
  if ("authors" in patch) {
    const authors = cleanList(patch.authors);
    if (authors.length > 0) t.authors = authors;
    else delete t.authors;
  }
  if ("license" in patch) {
    const license = cleanText(patch.license);
    if (license) t.license = license;
    else delete t.license;
  }
  if ("versions" in patch) {
    const versions = cleanList(patch.versions);
    if (versions.length > 0) t.versions = versions;
    else delete t.versions;
  }
  if ("defaultVersion" in patch) {
    const version = cleanText(patch.defaultVersion);
    if (version) t.defaultVersion = version;
    else delete t.defaultVersion;
  }
  if (t.defaultVersion !== undefined && !t.versions?.includes(t.defaultVersion)) delete t.defaultVersion;
  const definitions = "versionDefinitions" in patch
    ? patch.versionDefinitions as Record<string, Definition> | undefined
    : t.versionDefinitions && Object.fromEntries(templateVersions(t).map(v => [v, definitionFor(t, v)]));
  const error = versionDefinitionsError({ ...t, versionDefinitions: definitions });
  if (error) throw new Error(error);
  if (definitions && t.versions?.length) {
    t.versionDefinitions = Object.fromEntries(t.versions.map(v => [v, copyDefinition(definitions[v])]));
    // Keep mdo-n2's single template interface in sync with the default.
    const current = copyDefinition(definitionFor(t));
    t.inputs = current.inputs;
    t.outputs = current.outputs;
    if (current.configuration) t.configuration = current.configuration;
    else delete t.configuration;
  } else delete t.versionDefinitions;
}

/** The version a type's elements use unless they choose one: its default, else its latest, else none (""). */
export function defaultVersionOf(template: N2Template): string {
  return versionOf(template);
}

/** The metadata fields of a file entry, for `setTemplateMetadata`; other keys are left behind. */
export function pickMetadata(entry: Record<string, unknown> | MetadataPatch): MetadataPatch {
  const e = entry as MetadataPatch;
  return { versionDefinitions: e.versionDefinitions, configuration: e.configuration, origin: e.origin, authors: e.authors, license: e.license, versions: e.versions, defaultVersion: e.defaultVersion };
}

/** The type's metadata as a file stores it, leaving out what it does not record. */
export function metadataFields(template: N2Template): TemplateMetadataFields {
  const { configuration, versionDefinitions, origin, authors, license, versions, defaultVersion } = templateMetadata(template);
  return {
    ...(configuration && { configuration }),
    ...(versionDefinitions && { versionDefinitions }),
    ...(origin ? { origin } : {}),
    ...(authors.length > 0 ? { authors } : {}),
    ...(license ? { license } : {}),
    ...(versions.length > 0 ? { versions } : {}),
    ...(defaultVersion ? { defaultVersion } : {}),
  };
}

/**
 * True when a file entry's metadata is well-formed: each field absent or of
 * the right type. For shipped files, which are rejected rather than repaired.
 */
export function isWellFormedMetadata(entry: Record<string, unknown>): boolean {
  const optionalString = (v: unknown) => v === undefined || typeof v === "string";
  const optionalStrings = (v: unknown) => v === undefined || (Array.isArray(v) && v.every((a) => typeof a === "string"));
  return (
    optionalString(entry["origin"]) &&
    optionalString(entry["license"]) &&
    optionalString(entry["defaultVersion"]) &&
    optionalStrings(entry["authors"]) &&
    optionalStrings(entry["versions"])
  );
}

/** A mutable copy of `source` under a new id and, optionally, a new name. */
export function copyTemplate(source: N2Template, id: string, name: string = source.name): N2Template {
  const copy = new N2Template(id, name, source.type);
  // Copies, because a built-in's arrays are frozen and a copy is editable.
  copy.inputs = [...source.inputs];
  copy.outputs = [...source.outputs];
  setTemplateMetadata(copy, templateMetadata(source));
  return copy;
}

/** The type as a diagram or group file stores it. */
export function serializeTemplate(template: N2Template): TemplateInputWithMetadata {
  return {
    id: template.id,
    name: template.name,
    type: template.type,
    ...(template.inputs.length > 0 ? { inputs: [...template.inputs] } : {}),
    ...(template.outputs.length > 0 ? { outputs: [...template.outputs] } : {}),
    ...metadataFields(template),
  };
}

/** Copies the metadata in a file's `templates` onto the types `convert` built from it. */
export function applyTemplateMetadata(templates: readonly N2Template[], json: unknown): void {
  if (!Array.isArray(json)) return;
  const byId = new Map(templates.map((t) => [t.id, t]));
  for (const entry of json) {
    const t = entry as ({ id?: unknown } & MetadataPatch) | null;
    if (typeof t?.id !== "string") continue;
    const template = byId.get(t.id);
    if (template) setTemplateMetadata(template, pickMetadata(t));
  }
}
