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

/**
 * Where a menu that opens at a point goes so that all of it is on screen.
 *
 * A menu opens down and to the right of where it was asked for. Near the right
 * or bottom edge that puts most of it past the window — and the last slot on a
 * diagram's diagonal, where the next element is usually added, is in exactly
 * that corner. So it flips to the other side of the point when it would not
 * fit, and is held inside the margin whichever way it went.
 *
 * The area it has to fit in is the visual viewport: what is left of the window
 * once an on-screen keyboard has come up over it.
 */

export interface Size {
  width: number;
  height: number;
}

export interface ViewportArea {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** The part of the window that is actually showing. */
export function visibleArea(): ViewportArea {
  const viewport = typeof window !== "undefined" ? window.visualViewport : null;
  if (viewport) return { left: viewport.offsetLeft, top: viewport.offsetTop, width: viewport.width, height: viewport.height };
  return { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
}

export function placeAtPoint(
  anchor: { x: number; y: number },
  size: Size,
  area: ViewportArea = visibleArea(),
  margin = 16,
): { left: number; top: number } {
  const minLeft = area.left + margin;
  const maxLeft = area.left + area.width - margin - size.width;
  const minTop = area.top + margin;
  const maxTop = area.top + area.height - margin - size.height;
  // Flip to the other side of the point rather than slide along the edge:
  // slid, the menu would cover the very spot that was pointed at.
  const left = anchor.x > maxLeft ? anchor.x - size.width : anchor.x;
  const top = anchor.y > maxTop ? anchor.y - size.height : anchor.y;
  return {
    left: Math.round(Math.max(minLeft, Math.min(left, Math.max(minLeft, maxLeft)))),
    top: Math.round(Math.max(minTop, Math.min(top, Math.max(minTop, maxTop)))),
  };
}
