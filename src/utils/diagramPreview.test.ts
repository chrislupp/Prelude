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

import { describe, it, expect } from "vitest";
import { renderDiagramPreview, previewDataUrl, MAX_PREVIEW_BYTES } from "./diagramPreview";

const OPTIONS = { background: "#101014", dark: true };

const DIAGRAM = JSON.stringify({
  disciplines: [
    { id: "aero", name: "Aerodynamics", type: "explicit", inputs: ["u"], outputs: ["L"] },
    { id: "struct", name: "Structures", type: "explicit", inputs: ["L"], outputs: ["u"] },
  ],
  connections: [
    { source: "aero.L", sink: "struct.L" },
    { source: "struct.u", sink: "aero.u" },
  ],
});

describe("renderDiagramPreview", () => {
  it("draws a diagram as a self-contained, sized SVG document", () => {
    const svg = renderDiagramPreview(DIAGRAM, OPTIONS);
    expect(svg).not.toBeNull();
    expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(svg).toMatch(/viewBox="-?[\d.]+ -?[\d.]+ [\d.]+ [\d.]+"/);
    expect(svg).toContain('id="n2"');
    // Both element labels made it in, so this is the diagram and not a stub.
    expect(svg).toContain("Aerodynamics");
    expect(svg).toContain("Structures");
  });

  it("paints the canvas colour behind the diagram", () => {
    const svg = renderDiagramPreview(DIAGRAM, { ...OPTIONS, background: "#123456" });
    expect(svg).toContain("#123456");
  });

  it("leaves the diagram unannotated: nothing in a thumbnail is hit-tested", () => {
    expect(renderDiagramPreview(DIAGRAM, OPTIONS)).not.toContain("data-element-id");
  });

  it("frames a small diagram against the same canvas a larger one gets", () => {
    const solo = JSON.stringify({ disciplines: [{ id: "a", name: "A", type: "explicit" }] });
    const box = (svg: string | null) => svg?.match(/viewBox="([^"]+)"/)?.[1].split(" ").map(Number);

    const [, , smallW, smallH] = box(renderDiagramPreview(solo, OPTIONS)) ?? [];
    const [, , bigW, bigH] = box(renderDiagramPreview(DIAGRAM, OPTIONS)) ?? [];

    // Both are under the floor, so both are drawn at one shared scale rather
    // than each being blown up to fill its own tile.
    expect([smallW, smallH]).toEqual([bigW, bigH]);
  });

  it("centres a diagram in a frame grown around it", () => {
    const solo = JSON.stringify({ disciplines: [{ id: "a", name: "A", type: "explicit" }] });
    const [x, y] = renderDiagramPreview(solo, OPTIONS)?.match(/viewBox="([^"]+)"/)?.[1].split(" ").map(Number) ?? [];
    expect(x).toBeLessThan(0);
    expect(y).toBeLessThan(0);
  });

  it("returns null for content that is not JSON", () => {
    expect(renderDiagramPreview("{ not json", OPTIONS)).toBeNull();
  });

  it("returns null for JSON that is not a diagram", () => {
    expect(renderDiagramPreview(JSON.stringify({ hello: "world" }), OPTIONS)).toBeNull();
  });

  it("returns null for a diagram with nothing in it", () => {
    expect(renderDiagramPreview(JSON.stringify({ disciplines: [] }), OPTIONS)).toBeNull();
  });

  it("refuses to lay out a file too large to be worth a thumbnail", () => {
    const padded = `${" ".repeat(MAX_PREVIEW_BYTES)}${DIAGRAM}`;
    expect(renderDiagramPreview(padded, OPTIONS)).toBeNull();
  });
});

describe("previewDataUrl", () => {
  it("encodes markup as an SVG data URL", () => {
    expect(previewDataUrl("<svg><text>a b</text></svg>")).toBe(
      "data:image/svg+xml;charset=utf-8,%3Csvg%3E%3Ctext%3Ea%20b%3C%2Ftext%3E%3C%2Fsvg%3E",
    );
  });
});
