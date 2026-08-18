// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

/**
 * Naming helpers shared by the element-type and diagram-style libraries: display
 * names get a " (n)" suffix, ids get slugged to a filename-safe form.
 */

/** Returns `name`, or `name (2)`, `name (3)`, … until it no longer collides. */
export function uniqueTemplateName(name: string, taken: readonly string[]): string {
  if (!taken.includes(name)) return name;
  let n = 2;
  while (taken.includes(`${name} (${n})`)) n++;
  return `${name} (${n})`;
}

/** Slugs a name into a filename-safe id, suffixed with `_2`, `_3`, … when taken. */
export function slugTemplateId(name: string, existingIds: Iterable<string>): string {
  const base =
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_|_$/g, "") || "template";
  const ids = new Set(existingIds);
  if (!ids.has(base)) return base;
  let n = 2;
  while (ids.has(`${base}_${n}`)) n++;
  return `${base}_${n}`;
}
