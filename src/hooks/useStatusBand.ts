// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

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
