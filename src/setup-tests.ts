// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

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

afterEach(() => {
  cleanup();
});
