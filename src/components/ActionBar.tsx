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

import { useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

interface ActionBarProps {
  children: ReactNode;
  testId: string;
}

/** Breathing room kept between the bar and the view pill beside or under it. */
const PILL_GAP = 12;
/** The window margin the bar keeps on its far side. */
const EDGE = 16;

type Placement =
  | { kind: "centered" }
  /** Centered would run under the view pill, so it starts just past it. */
  | { kind: "beside"; left: number }
  /** No room beside the pill at all: one row up, over it. */
  | { kind: "above"; lift: number };

/**
 * The plate an action bar sits on: centered at the bottom of the canvas, and
 * out of the view pill's way.
 *
 * The pill owns the bottom-left corner. In a wide window a centered bar never
 * reaches it; in a narrow one — an iPad held upright — the two would land on
 * top of each other, with the bar hiding 1:1, Fit, and Views. So the bar is
 * measured against the pill and moves: beside it while there is room, and
 * otherwise a row above. It is never wrapped onto two lines.
 */
export default function ActionBar({ children, testId }: ActionBarProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [placement, setPlacement] = useState<Placement>({ kind: "centered" });

  useLayoutEffect(() => {
    const bar = ref.current;
    if (!bar) return;
    const place = () => {
      const pill = document.querySelector<HTMLElement>("[data-view-pill]")?.getBoundingClientRect();
      const width = bar.offsetWidth;
      // jsdom lays nothing out, and export mode has no pill: stay centered.
      if (!pill || pill.width === 0 || width === 0) {
        setPlacement((p) => (p.kind === "centered" ? p : { kind: "centered" }));
        return;
      }
      const start = pill.right + PILL_GAP;
      const centeredLeft = (window.innerWidth - width) / 2;
      let next: Placement;
      if (centeredLeft >= start) next = { kind: "centered" };
      else if (start + width <= window.innerWidth - EDGE) next = { kind: "beside", left: Math.round(start) };
      else next = { kind: "above", lift: Math.round(pill.height + 8) };
      setPlacement((p) => (JSON.stringify(p) === JSON.stringify(next) ? p : next));
    };
    place();
    window.addEventListener("resize", place);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
    observer?.observe(bar);
    return () => {
      window.removeEventListener("resize", place);
      observer?.disconnect();
    };
  }, []);

  // The width is the content's own, whatever the placement. Left to size
  // itself, a plate hung from `left: 50%` is offered only the half of the
  // window to its right, and squeezes its chips to fit it.
  const size = { width: "max-content", maxWidth: "calc(100vw - 2rem)" };
  const style =
    placement.kind === "beside"
      ? { ...size, left: placement.left }
      : {
          ...size,
          left: "50%",
          transform: "translateX(-50%)",
          ...(placement.kind === "above" ? { bottom: `calc(1.5rem + ${placement.lift}px)` } : {}),
        };

  return (
    <div
      ref={ref}
      className="touch-roomy safe-b fixed bottom-6 z-40 flex items-center gap-2.5 rounded-xl bg-chrome-900 px-2.5 py-2 shadow-float"
      style={style}
      data-placement={placement.kind}
      data-testid={testId}
    >
      {children}
    </div>
  );
}
