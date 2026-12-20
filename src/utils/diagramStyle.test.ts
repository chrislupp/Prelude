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

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as d3 from "d3";
import { convert } from "mdo-n2";
import type { N2Input } from "mdo-n2";
import { DEFAULT_DIAGRAM_STYLE, legibleGroupLabel, recolorForDarkCanvas, setDarkCanvasChrome } from "./diagramStyle";
import { contrastRatio, parseColor } from "../theme/oklch";

const ratio = (a: string, b: string) => contrastRatio(parseColor(a), parseColor(b));

describe("legibleGroupLabel", () => {
  // The stock boundary is a pale hairline: 1.75:1 on the sheet, which is fine
  // for a dashed line and not for the 12px label printed beside it.
  it("deepens a pale boundary color until the label reads on the sheet", () => {
    const label = legibleGroupLabel("#a9c7e8", false);
    expect(ratio(label, "#ffffff")).toBeGreaterThanOrEqual(4.5);
    // Same hue family — still recognizably the boundary's blue.
    const hue = (c: string) => d3.hcl(c).h;
    expect(Math.abs(hue(label) - hue("#a9c7e8"))).toBeLessThan(12);
  });

  it("leaves a color that already reads alone", () => {
    expect(legibleGroupLabel("#a9c7e8", true)).toBe("#a9c7e8");
    expect(legibleGroupLabel("#1f2933", false)).toBe("#1f2933");
  });

  it("lifts a dark boundary color on the dark canvas", () => {
    const label = legibleGroupLabel("#1f2933", true);
    expect(ratio(label, "#2a2e36")).toBeGreaterThanOrEqual(4.5);
  });

  it("passes through a value it cannot parse", () => {
    expect(legibleGroupLabel("currentColor", false)).toBe("currentColor");
  });
});

describe("recolorForDarkCanvas", () => {
  const input: N2Input = {
    disciplines: [
      { id: "geom", name: "Geometry", type: "explicit", outputs: ["mesh"] },
      { id: "aero", name: "Aerodynamics", type: "implicit", inputs: ["mesh"], outputs: ["CL"] },
      { id: "perf", name: "Performance", type: "explicit", inputs: ["CL"] },
    ],
    connections: [
      { source: "geom.mesh", sink: "aero.mesh" },
      { source: "aero.CL", sink: "perf.CL" },
    ],
  };

  let n2: d3.Selection<SVGGElement, unknown, null, undefined>;
  beforeEach(() => {
    document.body.innerHTML = "";
    const { data } = convert(input);
    data.isDarkMode = true;
    n2 = d3.select(document.body).append("svg").append("g") as unknown as typeof n2;
    data.createDiagram(0, 0, n2);
    recolorForDarkCanvas(n2, data);
  });

  // On the sheet a coupling point is a paper-white hole ringed in ink; in the
  // dark it is a canvas-colored hole ringed in light ink, not a white disc
  // outshining everything around it.
  it("draws coupling points as rings rather than white discs", () => {
    const circles = n2.select("#coupling").selectAll<SVGCircleElement, unknown>("circle").nodes();
    expect(circles.length).toBeGreaterThan(0);
    for (const circle of circles) {
      expect(circle.getAttribute("fill")).toBe(DEFAULT_DIAGRAM_STYLE.dark.coupling.fill);
      expect(circle.getAttribute("stroke")).toBe(DEFAULT_DIAGRAM_STYLE.dark.coupling.stroke);
    }
  });

  it("sinks the data bands just off the canvas", () => {
    const strokes = n2
      .select("#connections")
      .selectAll<SVGElement, unknown>("polyline, path, line")
      .nodes()
      .map((el) => el.getAttribute("stroke"));
    expect(strokes).toContain(DEFAULT_DIAGRAM_STYLE.dark.connection);
    expect(strokes).not.toContain("#d1d3d4");
  });

  // On the sheet each label wears its type's color; flattening them all to one
  // white left type to a 2px border.
  it("colors each label with its type's tint", () => {
    const fill = (name: string) =>
      n2
        .selectAll<SVGTextElement, unknown>("text")
        .nodes()
        .find((t) => t.textContent === name)?.style.fill;
    const { typeTints } = DEFAULT_DIAGRAM_STYLE.dark;
    expect(d3.color(fill("Geometry") ?? "")?.formatHex()).toBe(typeTints["#00274c"]);
    expect(d3.color(fill("Aerodynamics") ?? "")?.formatHex()).toBe(typeTints["#2f65a7"]);
  });
});

// Under a green or rust theme the dark canvas's neutral marks used to stay
// Prelude's blue-gray; they follow the theme's own ramp now.
describe("setDarkCanvasChrome", () => {
  const chrome = { plate: "#203028", band: "#2c3d33", couplingFill: "#101812", couplingStroke: "#b9cfc0", process: "#e6efe9" };
  afterEach(() => setDarkCanvasChrome(null));

  it("draws plates, bands, coupling points, and process lines from the theme", () => {
    document.body.innerHTML = "";
    setDarkCanvasChrome(chrome);
    const { data } = convert({
      disciplines: [
        { id: "a", name: "A", type: "explicit", outputs: ["x"] },
        { id: "b", name: "B", type: "explicit", inputs: ["x"] },
      ],
      connections: [{ source: "a.x", sink: "b.x" }],
    });
    data.isDarkMode = true;
    const n2 = d3.select(document.body).append("svg").append("g") as unknown as d3.Selection<SVGGElement, unknown, null, undefined>;
    data.createDiagram(0, 0, n2);
    recolorForDarkCanvas(n2, data);

    const plate = n2.select<SVGRectElement>("rect#a").node()!;
    expect(d3.color(plate.style.fill)?.formatHex()).toBe(chrome.plate);
    const strokes = n2.select("#connections").selectAll<SVGElement, unknown>("polyline, path, line").nodes().map((el) => el.getAttribute("stroke"));
    expect(strokes).toContain(chrome.band);
    const circle = n2.select("#coupling").select<SVGCircleElement>("circle").node()!;
    expect(circle.getAttribute("fill")).toBe(chrome.couplingFill);
    expect(circle.getAttribute("stroke")).toBe(chrome.couplingStroke);
  });
});
