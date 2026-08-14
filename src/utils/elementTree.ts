// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { isCollapsedContainer } from "mdo-n2";
import type { N2Element } from "mdo-n2";

/** Element types that hold children and get a boundary + name tab. */
export const CONTAINER_TYPES = new Set(["group", "partition"]);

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
