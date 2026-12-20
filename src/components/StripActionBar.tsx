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

import { useRef } from "react";
import type { ReactNode } from "react";
import { useBarPlacement, type BarLanes } from "../hooks/useClearance";

interface StripActionBarProps {
  children: ReactNode;
  testId: string;
  /** The free span of the bottom and top edges beside the strip. */
  lanes: BarLanes;
}

/**
 * The action bar's plate where the toolbar stands in a strip along one edge
 * (iPhone Duo): the fallback for a phone whose native bars did not mount.
 *
 * `ActionBar` centers on the window and steps round the view pill. Beside a
 * strip the middle of the window is not the middle of what is left of it, so
 * this one centers in a lane instead: along the bottom between the pill and
 * the strip where it fits, and otherwise along the top, clear of the strip
 * alone. It is held to the lane's width and scrolls inside it rather than
 * wrap onto a second line or run under the strip.
 *
 * Never mounted where there is no strip: a bar is handed lanes only by a page
 * that has one, so the desktop and the iPad keep `ActionBar`.
 */
export default function StripActionBar({ children, testId, lanes }: StripActionBarProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const { atTop, style } = useBarPlacement(ref, undefined, lanes);
  return (
    <div
      ref={ref}
      style={{ width: "max-content", ...style }}
      className={`touch-roomy fixed z-40 flex -translate-x-1/2 items-center gap-2.5 overflow-x-auto rounded-xl bg-chrome-900 px-2.5 py-2 shadow-float ${
        atTop ? "safe-t top-4" : "safe-b bottom-6"
      }`}
      data-placement={atTop ? "top" : "bottom"}
      data-testid={testId}
    >
      {children}
    </div>
  );
}
