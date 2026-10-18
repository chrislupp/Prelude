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
 * True while a vertical column would run down into `below`. A short window
 * has no room for the whole touch-sized toolbar above the zoom bar, and the
 * toolbar is then laid out some other way.
 *
 * Measured only while false, with the column laid out: a resize goes back to
 * false and measures again, before paint, so a window that grew gets the
 * column back.
 */
export function useRunsInto(column: RefObject<HTMLElement | null>, below: RefObject<HTMLElement | null>): boolean {
  const [runs, setRuns] = useState(false);
  const tick = useResizeTick();
  useLayoutEffect(() => setRuns(false), [tick]);
  useLayoutEffect(() => {
    if (runs) return;
    const a = laidOut(column);
    const b = laidOut(below);
    // Nothing to collide with (export hides the zoom bar): keep what was decided
    if (!a || !b) return;
    if (a.bottom + CHROME_GAP > b.top) setRuns(true);
  });
  return runs;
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
 *
 * With lanes the bar is also kept no wider than the top lane, the wider of the
 * two, so on a narrow screen it shrinks beside the strip rather than running
 * under it or off the far edge. A bar held to that width is still too wide for
 * the bottom lane, so the cap cannot change the answer either.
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
  return {
    atTop: !fits,
    style: {
      left: lane.left + (window.innerWidth - lane.left - lane.right) / 2,
      maxWidth: window.innerWidth - lanes.top.left - lanes.top.right - 2 * CHROME_GAP,
    },
  };
}
