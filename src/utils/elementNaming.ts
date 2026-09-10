// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

/** Slugs a display name into the filename-safe shape element ids take. */
export function slugify(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
}

/**
 * A numbered id for `name`: `doe_1`, `doe_2`, … Used where an element is placed
 * without a form ever opening to have the id reviewed — from a type, or as part
 * of a group arriving from the library. Every element of a type shares that
 * type's name, so the id is what tells them apart, and a bare `doe` sitting
 * next to `doe_2` would read as if the first were special. The base falls back,
 * because a skipped form cannot report an empty id.
 */
export function numberedElementId(name: string, existing: string[]): string {
  const base = slugify(name) || "element";
  let n = 1;
  while (existing.includes(`${base}_${n}`)) n++;
  return `${base}_${n}`;
}
