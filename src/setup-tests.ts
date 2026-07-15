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

afterEach(() => {
  cleanup();
});
