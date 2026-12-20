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

import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useBarPlacement, useCollidesLeft, useRunsInto } from "./useClearance";

/** An element whose box is whatever `box` currently says. */
function boxed(box: { left: number; top: number; width: number; height: number }) {
  const el = document.createElement("div");
  el.getBoundingClientRect = () => {
    const { left, top, width, height } = box;
    return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) };
  };
  return { current: el };
}

describe("useRunsInto", () => {
  it("is false while the column clears what is below it", () => {
    const column = boxed({ left: 16, top: 100, width: 58, height: 400 });
    const below = boxed({ left: 16, top: 560, width: 330, height: 50 });
    const { result } = renderHook(() => useRunsInto(column, below));
    expect(result.current).toBe(false);
  });

  it("is true once the column runs into what is below it", () => {
    // The iPhone Duo's inner screen in landscape: 669 pt tall
    const column = boxed({ left: 16, top: 7, width: 58, height: 656 });
    const below = boxed({ left: 16, top: 559, width: 330, height: 53 });
    const { result } = renderHook(() => useRunsInto(column, below));
    expect(result.current).toBe(true);
  });

  it("goes back to false when a resize makes room", () => {
    const columnBox = { left: 16, top: 7, width: 58, height: 656 };
    const belowBox = { left: 16, top: 559, width: 330, height: 53 };
    const { result } = renderHook(() => useRunsInto(boxed(columnBox), boxed(belowBox)));
    expect(result.current).toBe(true);
    Object.assign(columnBox, { top: 100 });
    Object.assign(belowBox, { top: 900 });
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(result.current).toBe(false);
  });

  it("decides nothing where nothing is laid out", () => {
    const empty = boxed({ left: 0, top: 0, width: 0, height: 0 });
    const { result } = renderHook(() => useRunsInto(empty, empty));
    expect(result.current).toBe(false);
  });
});

describe("useCollidesLeft", () => {
  const zoomBar = { left: 16, top: 559, width: 330, height: 53 };

  it("is false while a centered bar clears the zoom bar", () => {
    const { result } = renderHook(() => useCollidesLeft(boxed({ left: 500, top: 600, width: 300, height: 44 }), boxed(zoomBar)));
    expect(result.current).toBe(false);
  });

  it("is true once the bar reaches over the zoom bar", () => {
    const { result } = renderHook(() => useCollidesLeft(boxed({ left: 245, top: 600, width: 460, height: 44 }), boxed(zoomBar)));
    expect(result.current).toBe(true);
  });

  it("is false with no zoom bar to avoid", () => {
    const { result } = renderHook(() => useCollidesLeft(boxed({ left: 245, top: 600, width: 460, height: 44 }), undefined));
    expect(result.current).toBe(false);
  });
});

describe("useBarPlacement", () => {
  // 951 pt wide; zoom bar up to 346, strip from 867
  const lanes = { bottom: { left: 354, right: 92 }, top: { left: 0, right: 92 } };

  it("without lanes, goes to the top only when it would overlap the zoom bar", () => {
    const { result } = renderHook(() => useBarPlacement(boxed({ left: 245, top: 600, width: 460, height: 44 }), boxed({ left: 16, top: 559, width: 330, height: 53 })));
    expect(result.current).toEqual({ atTop: true });
  });

  it("centers in the bottom lane when it fits there", () => {
    window.innerWidth = 951;
    const { result } = renderHook(() => useBarPlacement(boxed({ left: 0, top: 600, width: 300, height: 44 }), undefined, lanes));
    expect(result.current.atTop).toBe(false);
    expect(result.current.style).toEqual({ left: 354 + (951 - 354 - 92) / 2, maxWidth: 951 - 92 - 16 });
  });

  it("centers in the top lane when the bottom one is too narrow", () => {
    window.innerWidth = 951;
    const { result } = renderHook(() => useBarPlacement(boxed({ left: 0, top: 600, width: 600, height: 44 }), undefined, lanes));
    expect(result.current.atTop).toBe(true);
    expect(result.current.style).toEqual({ left: (951 - 92) / 2, maxWidth: 951 - 92 - 16 });
  });
});
