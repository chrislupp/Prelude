// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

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
