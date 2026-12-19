// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { configurationError, hasRules } from "./configuration";
import type { Configuration } from "./configuration";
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
}

/** The version a type's elements use unless they choose one: its default, else its latest, else none (""). */
export function defaultVersionOf(template: N2Template): string {
  const { versions, defaultVersion } = templateMetadata(template);
  return defaultVersion || versions[versions.length - 1] || "";
}

/** The metadata fields of a file entry, for `setTemplateMetadata`; other keys are left behind. */
export function pickMetadata(entry: Record<string, unknown> | MetadataPatch): MetadataPatch {
  const e = entry as MetadataPatch;
  return { configuration: e.configuration, origin: e.origin, authors: e.authors, license: e.license, versions: e.versions, defaultVersion: e.defaultVersion };
}

/** The type's metadata as a file stores it, leaving out what it does not record. */
export function metadataFields(template: N2Template): TemplateMetadataFields {
  const { configuration, origin, authors, license, versions, defaultVersion } = templateMetadata(template);
  return {
    ...(configuration && { configuration }),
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
