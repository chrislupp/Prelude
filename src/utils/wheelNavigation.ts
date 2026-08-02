// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

export type WheelNavigation = "pan" | "zoom";

type WheelSample = Pick<
  WheelEvent,
  "ctrlKey" | "metaKey" | "deltaMode" | "deltaX" | "deltaY" | "timeStamp"
> & {
  /** Chromium's legacy detent value, when available. */
  wheelDeltaY?: number;
};

const GESTURE_IDLE_MS = 160;
const MOUSE_PIXEL_DELTA_MIN = 50;
const LEGACY_WHEEL_DETENT = 120;

function initialNavigation(sample: WheelSample): WheelNavigation {
  // Non-pixel deltas come from a discrete wheel. A two-axis delta is the
  // strongest signal available for touchpad scrolling.
  if (sample.deltaMode !== WheelEvent.DOM_DELTA_PIXEL) return "zoom";
  if (sample.deltaX !== 0) return "pan";

  // Some Chromium platforms retain the traditional ±120 wheel-detent value
  // even when deltaY has already been converted to a small pixel distance.
  const wheelDeltaY = Math.abs(sample.wheelDeltaY ?? 0);
  if (wheelDeltaY >= LEGACY_WHEEL_DETENT && wheelDeltaY % LEGACY_WHEEL_DETENT === 0) {
    return "zoom";
  }

  return Math.abs(sample.deltaY) >= MOUSE_PIXEL_DELTA_MIN ? "zoom" : "pan";
}

/**
 * WheelEvent has no device-type field, so infer the source from its deltas and
 * keep that decision stable for the duration of one gesture. This prevents an
 * accelerating touchpad swipe from changing from pan to zoom halfway through.
 */
export function createWheelNavigationClassifier() {
  let activeNavigation: WheelNavigation | null = null;
  let lastEventTime = Number.NEGATIVE_INFINITY;

  return (sample: WheelSample): WheelNavigation => {
    // Chromium represents touchpad pinch as a Ctrl-modified wheel stream.
    // Explicit Cmd/Ctrl+wheel remains zoom as well.
    if (sample.ctrlKey || sample.metaKey) {
      activeNavigation = null;
      lastEventTime = Number.NEGATIVE_INFINITY;
      return "zoom";
    }

    const gestureExpired =
      sample.timeStamp < lastEventTime ||
      sample.timeStamp - lastEventTime > GESTURE_IDLE_MS;
    if (activeNavigation === null || gestureExpired) {
      activeNavigation = initialNavigation(sample);
    }
    lastEventTime = sample.timeStamp;

    return activeNavigation;
  };
}
