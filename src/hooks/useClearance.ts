// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useEffect, useLayoutEffect, useState, type CSSProperties, type RefObject } from "react";

/** The space kept between two pieces of chrome that would otherwise touch. */
export const CHROME_GAP = 8;

/** Changes on every window resize, so a measurement taken once is taken again. */
export function useResizeTick(): number {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const onResize = () => setTick((t) => t + 1);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return tick;
}

/** The element's box, or null where there is none or nothing is laid out (jsdom). */
function laidOut(ref: RefObject<HTMLElement | null> | undefined): DOMRect | null {
  const rect = ref?.current?.getBoundingClientRect();
  return rect && rect.width > 0 && rect.height > 0 ? rect : null;
}

/**
 * True while a vertical column, laid out in one column, would run down into
 * `below`. A short screen (the iPhone Duo's inner display in landscape is
 * 669 pt) has no room for the whole touch-sized toolbar above the zoom bar.
 *
 * Measured only in one column: a resize drops back to it and measures again,
 * before paint, so a screen that grew gets the single column back.
 */
export function useWrapsAbove(column: RefObject<HTMLElement | null>, below: RefObject<HTMLElement | null>): boolean {
  const [wrapped, setWrapped] = useState(false);
  const tick = useResizeTick();
  useLayoutEffect(() => setWrapped(false), [tick]);
  useLayoutEffect(() => {
    if (wrapped) return;
    const a = laidOut(column);
    const b = laidOut(below);
    // Nothing to collide with (export hides the zoom bar): keep what was decided
    if (!a || !b) return;
    if (a.bottom + CHROME_GAP > b.top) setWrapped(true);
  });
  return wrapped;
}

/**
 * True while a bar centered on the bottom edge would overlap `corner`, the
 * zoom bar in the bottom-left corner. The bar then belongs on the top edge;
 * that move keeps its horizontal extent, so the answer cannot flip back and
 * forth. Measured on every render, because the bar widens as it fills.
 */
export function useCollidesLeft(bar: RefObject<HTMLElement | null>, corner: RefObject<HTMLElement | null> | undefined): boolean {
  const [collides, setCollides] = useState(false);
  useResizeTick();
  useLayoutEffect(() => {
    const a = laidOut(bar);
    const b = laidOut(corner);
    if (!a || !b) return;
    setCollides(a.left < b.right + CHROME_GAP);
  });
  return collides;
}

/** The free span of one screen edge, as distances in from the left and right. */
export interface Lane {
  left: number;
  right: number;
}

/**
 * Where a centered bar may go when the toolbar stands in a strip on one side:
 * along the bottom between the zoom bar and the strip, or failing that along
 * the top, clear of the strip alone.
 */
export interface BarLanes {
  top: Lane;
  bottom: Lane;
}

/**
 * Where a centered bar sits. Without lanes, at the bottom unless it would
 * overlap the zoom bar (`corner`). With them, centered in the bottom lane if
 * it fits there and in the top one otherwise — decided by width alone, which
 * the move does not change, so the answer cannot flip back and forth.
 */
export function useBarPlacement(
  bar: RefObject<HTMLElement | null>,
  corner: RefObject<HTMLElement | null> | undefined,
  lanes?: BarLanes,
): { atTop: boolean; style?: CSSProperties } {
  const collides = useCollidesLeft(bar, lanes ? undefined : corner);
  const [fits, setFits] = useState(true);
  useResizeTick();
  useLayoutEffect(() => {
    if (!lanes) return;
    const a = laidOut(bar);
    if (!a) return;
    setFits(a.width + 2 * CHROME_GAP <= window.innerWidth - lanes.bottom.left - lanes.bottom.right);
  });
  if (!lanes) return { atTop: collides };
  const lane = fits ? lanes.bottom : lanes.top;
  return { atTop: !fits, style: { left: lane.left + (window.innerWidth - lane.left - lane.right) / 2 } };
}
