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

import { isCollapsedContainer } from "mdo-n2";
import type { N2Element } from "mdo-n2";

/** Element types that hold children and get a boundary + name tab. */
export const CONTAINER_TYPES = new Set(["group", "partition"]);

/**
 * Drivers and solvers don't map an output to an input — they drive (or receive
 * feedback of) a variable that lives on another element, so their connections
 * carry a single variable name on both sides (outputName === inputName).
 */
export function isDriverLike(el: N2Element | null): boolean {
  return el?.type === "driver" || el?.type === "solver";
}

/**
 * The containers enclosing an element, nearest first. Empty for a top-level
 * element and for an id the tree doesn't hold.
 */
export function ancestorIds(roots: N2Element[], id: string): string[] {
  const parentOf = new Map(walkElements(roots).map(({ el, parentId }) => [el.id, parentId]));
  const out: string[] = [];
  let p = parentOf.get(id) ?? null;
  while (p) {
    out.push(p);
    p = parentOf.get(p) ?? null;
  }
  return out;
}

/** Depth-first walk of the full element tree, carrying each node's parent id. */
export function walkElements(
  elems: N2Element[],
  parentId: string | null = null,
): { el: N2Element; parentId: string | null }[] {
  const out: { el: N2Element; parentId: string | null }[] = [];
  for (const el of elems) {
    out.push({ el, parentId });
    out.push(...walkElements(el.children, el.id));
  }
  return out;
}

/** Like walkElements, but a collapsed container's children are hidden. */
export function walkVisibleElements(
  elems: N2Element[],
  parentId: string | null = null,
): { el: N2Element; parentId: string | null }[] {
  const out: { el: N2Element; parentId: string | null }[] = [];
  for (const el of elems) {
    out.push({ el, parentId });
    if (!isCollapsedContainer(el)) out.push(...walkVisibleElements(el.children, el.id));
  }
  return out;
}
