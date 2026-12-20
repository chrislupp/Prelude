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

import { N2Data, N2Element, isCollapsedContainer } from "mdo-n2";
import { CONTAINER_TYPES, walkElements } from "./elementTree";

/** Index in the destination after lifting the moving subtree out of the tree. */
export interface DropSlot {
  parentId: string | null;
  index: number;
}

/** The preview and the document must agree about valid moves and ordering. */
export function relocate(roots: N2Element[], id: string, parentId: string | null, index?: number): boolean {
  const rows = walkElements(roots);
  const matches = rows.filter(row => row.el.id === id);
  if (matches.length !== 1) return false;
  const { el, parentId: oldParent } = matches[0];
  const source = oldParent === null ? roots : rows.find(row => row.el.id === oldParent)?.el.children;
  if (!source || !source.includes(el)) return false;
  let target = roots;
  if (parentId !== null) {
    const parents = rows.filter(row => row.el.id === parentId);
    if (parents.length !== 1 || !CONTAINER_TYPES.has(parents[0].el.type)) return false;
    if (id === parentId || walkElements(el.children).some(child => child.el.id === parentId)) return false;
    target = parents[0].el.children;
  }
  const from = source.indexOf(el);
  if (source === target && (index === undefined || index === from)) return false;
  const to = index ?? target.length;
  if (!Number.isInteger(to) || to < 0 || to > target.length - Number(source === target)) return false;
  source.splice(from, 1);
  target.splice(to, 0, el);
  return true;
}

/** Layout writes boxes and can populate driver ports. Keep both off the live model. */
export function previewModel(data: N2Data): N2Data {
  const copy = (el: N2Element): N2Element => Object.assign(new N2Element(el.name, el.id, el.type), el, {
    children: el.children.map(copy), inputs: [...el.inputs], outputs: [...el.outputs],
  });
  return Object.assign(new N2Data(), data, { disciplines: data.disciplines.map(copy) });
}

/**
 * Hit-test the original layout throughout the drag. Testing the reflowed
 * preview would move the target out from under a stationary pointer.
 * Inside a boundary use its children's gaps. At the boundary's diagonal
 * corners, use the gap outside, just like the insertion buttons.
 */
export function dropSlot(roots: N2Element[], moving: N2Element, x: number, y: number, zoom: number): DropSlot | null {
  const reach = 22 / zoom;
  const near = (el: N2Element) => Math.hypot(
    Math.max(el.x - x, 0, x - el.x - el.width),
    Math.max(el.y - y, 0, y - el.y - el.height),
  ) <= reach;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !roots.some(near)) return null;
  const center = (el: N2Element) => el.x + el.y + (el.width + el.height) / 2;
  const locate = (siblings: N2Element[], parentId: string | null): DropSlot | null => {
    for (const el of siblings) {
      if (!CONTAINER_TYPES.has(el.type) || isCollapsedContainer(el)) continue;
      const dx = x - el.x, dy = y - el.y;
      if (dx < 0 || dy < 0 || dx > el.width || dy > el.height) continue;
      if (el === moving) return null;
      const corner = Math.min(8 / zoom, el.height / 4);
      if (Math.hypot(dx, dy) <= corner || Math.hypot(el.width - dx, el.height - dy) <= corner) continue;
      return locate(el.children, el.id);
    }
    // Crossing a sibling's centre moves past it in the direction of travel.
    const from = siblings.indexOf(moving);
    let index = 0;
    for (const el of siblings) {
      if (el === moving) continue;
      const delta = x + y - center(el);
      // Roundoff at a zoomed centre should not change which side wins.
      const before = Math.abs(delta) <= 1 / zoom ? center(el) < center(moving) : delta < 0;
      if (before) break;
      index++;
    }
    return index === from ? null : { parentId, index };
  };
  return locate(roots, null);
}
