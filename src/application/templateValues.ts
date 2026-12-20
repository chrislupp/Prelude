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

import { configurationError } from "../utils/configuration";
import type { N2Template } from "mdo-n2";
import { EMPTY_TEMPLATE_METADATA, templateMetadata, versionDefinitionsError } from "../utils/templateMetadata";
import type { TemplateMetadata } from "../utils/templateMetadata";

export const TEMPLATE_TYPES = [
  { value: "explicit", label: "Explicit Discipline" },
  { value: "implicit", label: "Implicit Discipline" },
  { value: "solver", label: "Solver" },
  { value: "driver", label: "Driver" },
  { value: "datablock", label: "Datablock" },
];

/**
 * The four fields every surface knows about an element type, and all that the
 * native ones do: this is the shape `preludeTypesContract` and
 * `preludeLibraryContract` put on the wire. The Library's form edits
 * `TemplateFormValues`, which adds where the type comes from.
 */
export interface TemplateValues {
  name: string;
  type: string;
  inputs: string[];
  outputs: string[];
}

/** The form's values: the type itself, its versions, and where it comes from — all of the latter optional. */
export interface TemplateFormValues extends TemplateValues, TemplateMetadata {}

export const EMPTY_TEMPLATE_VALUES: TemplateFormValues = {
  name: "",
  type: "explicit",
  inputs: [],
  outputs: [],
  ...EMPTY_TEMPLATE_METADATA,
};

/** The form's values for an existing type. */
export function templateValues(t: N2Template): TemplateFormValues {
  return {
    name: t.name,
    type: t.type,
    inputs: [...t.inputs],
    outputs: [...t.outputs],
    ...templateMetadata(t),
  };
}

/** The values as they are saved: text fields trimmed. Lists are trimmed as each entry is added. */
export function trimTemplateValues(v: TemplateFormValues): TemplateFormValues {
  return { ...v, name: v.name.trim(), origin: v.origin.trim(), license: v.license.trim() };
}

/** The part of the values that says where the type comes from. */
export function templateValuesMetadata(v: TemplateFormValues): TemplateMetadata {
  return {
    ...(v.versionDefinitions && { versionDefinitions: v.versionDefinitions }),
    ...(v.configuration && { configuration: v.configuration }),
    origin: v.origin,
    authors: [...v.authors],
    license: v.license,
    versions: [...v.versions],
    defaultVersion: v.defaultVersion,
  };
}

const sameList = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((v, i) => v === b[i]);

/** True when two sets of form values say the same thing, which is what "unsaved" is measured against. */
export function sameTemplateValues(a: TemplateFormValues, b: TemplateFormValues): boolean {
  return (
    JSON.stringify(a.versionDefinitions) === JSON.stringify(b.versionDefinitions) &&
    JSON.stringify(a.configuration) === JSON.stringify(b.configuration) &&
    a.name === b.name &&
    a.type === b.type &&
    a.origin.trim() === b.origin.trim() &&
    a.license.trim() === b.license.trim() &&
    sameList(a.authors, b.authors) &&
    sameList(a.versions, b.versions) &&
    a.defaultVersion === b.defaultVersion &&
    sameList(a.inputs, b.inputs) &&
    sameList(a.outputs, b.outputs)
  );
}

/**
 * An edit as a caller sends it: the four wire fields, and whichever of the
 * rest it knows. The native screens know none of them.
 */
export type TemplateEditValues = TemplateValues & Partial<TemplateMetadata>;

/**
 * An edit laid over the form it edits. A field the edit does not carry keeps
 * its value, so a surface that was never shown an origin or a version cannot
 * drop one; a field it does carry replaces what was there, blank included.
 */
export function mergeTemplateValues(current: TemplateFormValues, edit: TemplateEditValues): TemplateFormValues {
  const merged = { ...current, ...edit };
  return {
    ...(merged.versionDefinitions && { versionDefinitions: merged.versionDefinitions }),
    ...(merged.configuration && { configuration: merged.configuration }),
    name: merged.name,
    type: merged.type,
    inputs: [...merged.inputs],
    outputs: [...merged.outputs],
    origin: merged.origin,
    authors: [...merged.authors],
    license: merged.license,
    versions: [...merged.versions],
    defaultVersion: merged.defaultVersion,
  };
}

/** The four wire fields of a form's values. */
export function wireTemplateValues(v: TemplateValues): TemplateValues {
  return { name: v.name, type: v.type, inputs: [...v.inputs], outputs: [...v.outputs] };
}

/** The long form of a kind, as the select names it; the raw kind if it is not one of ours. */
export function templateTypeLabel(type: string): string {
  return TEMPLATE_TYPES.find((t) => t.value === type)?.label ?? type;
}

/** True when `name` collides with something in `taken`, ignoring `self`. */
export function isDuplicateTemplateName(
  name: string,
  taken: readonly string[],
  self?: string,
): boolean {
  const trimmed = name.trim().toLowerCase();
  if (trimmed === "") return false;
  return taken.some(
    (existing) => existing.toLowerCase() === trimmed && existing.toLowerCase() !== self?.toLowerCase(),
  );
}

/** Shared validation; list-entry behavior in TemplateFields remains unchanged. */
export function validateTemplateValues(values: TemplateValues, taken: readonly string[]): string[] {
  const errors: string[] = [];
  if (typeof values.name !== "string" || !values.name.trim()) errors.push("Name is required");
  else if (isDuplicateTemplateName(values.name, taken.map((name) => name.trim()))) errors.push("A type with that name already exists");
  if (!TEMPLATE_TYPES.some((type) => type.value === values.type)) errors.push("Unknown element type");
  for (const ports of [values.inputs, values.outputs]) {
    if (!Array.isArray(ports) || ports.some((port) => typeof port !== "string" || !port.trim()) || new Set(ports).size !== ports.length) {
      errors.push("Ports must be nonempty unique strings");
    }
  }
  const error = versionDefinitionsError(values) ?? configurationError(values);
  if (error) errors.push(error);
  return errors;
}
