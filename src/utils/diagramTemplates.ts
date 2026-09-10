// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { N2Template } from "mdo-n2";
import type { N2Data } from "mdo-n2";

/**
 * Element types as a diagram holds them, rather than as the library stores
 * them. Shared by the diagram context and the group library, which both bring
 * outside types into a diagram and must agree on what that means.
 */

/** A filename-safe id for a new diagram type, suffixed until it is free. */
export function generateTemplateId(name: string, existing: readonly N2Template[]): string {
  const base = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
  const ids = new Set(existing.map((t) => t.id));
  if (!ids.has(base)) return base;
  let n = 2;
  while (ids.has(`${base}_${n}`)) n++;
  return `${base}_${n}`;
}

/**
 * Returns the id of the diagram's own copy of `template`, adding one if it has
 * none. Types arriving from outside carry no link into a diagram, so the name
 * is their identity here: placing SNOPT a second time reuses the one entry
 * rather than piling up `snopt_2`, `snopt_3`. The caller commits.
 */
export function linkTemplate(data: N2Data, template: N2Template): string {
  const existing = data.templates.find((t) => t.name === template.name);
  if (existing) return existing.id;
  const copy = new N2Template(generateTemplateId(template.name, data.templates), template.name, template.type);
  // Copies, because a built-in's arrays are frozen and a diagram type is editable.
  copy.inputs = [...template.inputs];
  copy.outputs = [...template.outputs];
  data.templates.push(copy);
  return copy.id;
}
