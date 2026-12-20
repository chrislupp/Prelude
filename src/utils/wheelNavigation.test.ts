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

import { describe, expect, it } from "vitest";
import { createWheelNavigationClassifier, wheelZoomFactor } from "./wheelNavigation";

type WheelSample = Parameters<ReturnType<typeof createWheelNavigationClassifier>>[0];

function sample(overrides: Partial<WheelSample> = {}): WheelSample {
  return {
    ctrlKey: false,
    metaKey: false,
    deltaMode: WheelEvent.DOM_DELTA_PIXEL,
    deltaX: 0,
    deltaY: 0,
    timeStamp: 0,
    ...overrides,
  };
}

describe("wheel navigation classification", () => {
  it("zooms for discrete mouse-wheel deltas", () => {
    const classify = createWheelNavigationClassifier();

    expect(classify(sample({ deltaMode: WheelEvent.DOM_DELTA_LINE, deltaY: -3 }))).toBe("zoom");
    expect(classify(sample({ deltaY: -100, timeStamp: 200 }))).toBe("zoom");
    expect(classify(sample({ deltaY: -4, wheelDeltaY: 120, timeStamp: 400 }))).toBe("zoom");
  });

  it("pans for small vertical and two-axis touchpad deltas", () => {
    const classify = createWheelNavigationClassifier();

    expect(classify(sample({ deltaY: 6 }))).toBe("pan");
    expect(classify(sample({ deltaX: 8, deltaY: 4, timeStamp: 200 }))).toBe("pan");
  });

  it("keeps touchpad panning stable as a swipe accelerates", () => {
    const classify = createWheelNavigationClassifier();

    expect(classify(sample({ deltaY: 4, timeStamp: 100 }))).toBe("pan");
    expect(classify(sample({ deltaY: 80, timeStamp: 120 }))).toBe("pan");
  });

  it("reclassifies the input after the previous gesture becomes idle", () => {
    const classify = createWheelNavigationClassifier();

    expect(classify(sample({ deltaY: 4, timeStamp: 100 }))).toBe("pan");
    expect(classify(sample({ deltaY: -100, timeStamp: 300 }))).toBe("zoom");
  });

  it.each(["ctrlKey", "metaKey"] as const)(
    "always zooms for %s-modified input",
    (modifier) => {
      const classify = createWheelNavigationClassifier();

      expect(classify(sample({ deltaY: 4, [modifier]: true }))).toBe("zoom");
    },
  );
});

describe("wheel zoom factor", () => {
  it("applies exactly the scale a touchpad pinch reports", () => {
    // Chromium sends a pinch to 1.25x as deltaY = -100·ln(1.25).
    // It also reports wheelDeltaY = 120, as a wheel detent would.
    const deltaY = -100 * Math.log(1.25);

    expect(wheelZoomFactor(sample({ ctrlKey: true, deltaY, wheelDeltaY: 120 }))).toBeCloseTo(1.25, 10);
    expect(wheelZoomFactor(sample({ ctrlKey: true, deltaY: -deltaY, wheelDeltaY: -120 }))).toBeCloseTo(0.8, 10);
  });

  it("keeps a pinch that grows and shrinks back where it started", () => {
    const deltas = [-3.2, -5.1, -0.7, 2.4, 4.9, 1.7];
    const scale = deltas.reduce((k, deltaY) => k * wheelZoomFactor(sample({ ctrlKey: true, deltaY })), 1);

    expect(scale).toBeCloseTo(1, 10);
  });

  it.each([
    { input: "a line-mode wheel", init: { deltaMode: WheelEvent.DOM_DELTA_LINE, deltaY: -3 }, factor: 2 ** 0.15 },
    { input: "a pixel-mode wheel", init: { deltaY: -100 }, factor: 2 ** 0.4 },
    { input: "a Ctrl+wheel notch", init: { ctrlKey: true, deltaY: -100, wheelDeltaY: 120 }, factor: 2 ** 0.4 },
    { input: "Cmd+wheel", init: { metaKey: true, deltaY: -4 }, factor: 2 ** 0.016 },
  ])("keeps the wheel rate for $input", ({ init, factor }) => {
    expect(wheelZoomFactor(sample(init))).toBeCloseTo(factor, 10);
  });
});
