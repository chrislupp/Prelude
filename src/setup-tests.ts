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

import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach } from "vitest";
import { resetInputKind } from "./utils/inputKind";
import { endTour, markFirstRunTutorialSeen } from "./utils/tour";

// jsdom doesn't implement SVGGraphicsElement.transform, which d3-interpolate's
// parseSvg reads (`node.transform.baseVal.consolidate()`) when transitioning a
// `transform` attribute. Returning a null consolidation makes d3 fall back to
// the identity transform instead of throwing unhandled errors mid-transition.
if (!("transform" in SVGElement.prototype)) {
  Object.defineProperty(SVGElement.prototype, "transform", {
    configurable: true,
    get() {
      return { baseVal: { consolidate: () => null } };
    },
  });
}

// d3-zoom's defaultExtent reads svg.width.baseVal.value / svg.height.baseVal.value
// when a zoom transition starts — also missing from jsdom.
for (const [prop, value] of [
  ["width", 800],
  ["height", 600],
] as const) {
  if (!(prop in SVGSVGElement.prototype)) {
    Object.defineProperty(SVGSVGElement.prototype, prop, {
      configurable: true,
      get() {
        return { baseVal: { value } };
      },
    });
  }
}

// jsdom implements no layout, and therefore no scrollIntoView. Components that
// reveal a row or menu item call it unconditionally; stub it so they can.
if (!("scrollIntoView" in Element.prototype)) {
  Object.defineProperty(Element.prototype, "scrollIntoView", {
    configurable: true,
    writable: true,
    value: () => {},
  });
}

// Also no layout means no elementFromPoint. Code that hit-tests a coordinate
// calls it unconditionally; stub it returning null — the honest answer when
// nothing has been laid out — so those paths run and tests can spy on it.
if (!("elementFromPoint" in Document.prototype)) {
  Object.defineProperty(Document.prototype, "elementFromPoint", {
    configurable: true,
    writable: true,
    value: () => null,
  });
}

// Every test starts as an app that has been opened before: otherwise each one
// that draws Home would be carried off into the first-run tutorial. A test of
// first launch clears this (localStorage.clear() does) after it runs.
beforeEach(() => {
  markFirstRunTutorialSeen();
});

afterEach(() => {
  cleanup();
  endTour();
  // A test that taps with a finger must not leave the next one on a touch host.
  resetInputKind();
});
