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

import { useEffect, useState } from "react";
import { onVerticalBar, type ScreenRect } from "../utils/desktop";

/**
 * The band across the top of the screen that the system's status items stand
 * in, and how far they reach into it from each side. A page can put a row of
 * its own in the rest of the band instead of starting beneath it, as the
 * iPhone Duo's unfolded display leaves most of an 82-point band empty but for
 * the clock in one corner.
 */
export interface StatusBand {
  height: number;
  left: number;
  right: number;
}

/**
 * Null where there is nothing to sit beside, or where an item stands across
 * the middle — a Dynamic Island — leaving no side wide enough to be worth it.
 */
export function statusBand(items: ScreenRect[], width: number): StatusBand | null {
  if (items.length === 0) return null;
  const middle = width / 2;
  let height = 0;
  let left = 0;
  let right = 0;
  for (const item of items) {
    if (item.x < middle && item.x + item.width > middle) return null;
    height = Math.max(height, item.y + item.height);
    if (item.x + item.width <= middle) left = Math.max(left, item.x + item.width);
    else right = Math.max(right, width - item.x);
  }
  return { height, left, right };
}

export function useStatusBand(): StatusBand | null {
  const [items, setItems] = useState<ScreenRect[]>([]);
  const [width, setWidth] = useState(() => window.innerWidth);
  useEffect(() => onVerticalBar((bar) => setItems(bar.statusItems)), []);
  useEffect(() => {
    const onResize = () => setWidth(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return statusBand(items, width);
}
