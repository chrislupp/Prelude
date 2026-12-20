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
 * The scale one zooming wheel event applies. Chromium reports a touchpad
 * pinch as a Ctrl-modified wheel with deltaY = -100·ln(scale), so inverting
 * that exactly keeps the diagram under the fingers. Wheels, and Cmd+wheel,
 * keep a gentler rate of their own.
 */
export function wheelZoomFactor(
  sample: Pick<WheelSample, "ctrlKey" | "metaKey" | "deltaMode" | "deltaY">,
): number {
  // A pinch carries wheelDeltaY = 120 like a wheel detent, so only the size of
  // the step tells a Ctrl+wheel notch on Windows apart from it.
  const pinch =
    sample.ctrlKey &&
    !sample.metaKey &&
    sample.deltaMode === WheelEvent.DOM_DELTA_PIXEL &&
    Math.abs(sample.deltaY) < MOUSE_PIXEL_DELTA_MIN;
  if (pinch) return Math.exp(-sample.deltaY / 100);

  const rate = sample.deltaMode === WheelEvent.DOM_DELTA_LINE ? 0.05 : sample.deltaMode ? 1 : 0.004;
  return Math.pow(2, -sample.deltaY * rate);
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
