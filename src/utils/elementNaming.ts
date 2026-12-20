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
