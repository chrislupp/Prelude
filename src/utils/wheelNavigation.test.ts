// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, expect, it } from "vitest";
import { createWheelNavigationClassifier } from "./wheelNavigation";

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
