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

import { describe, it, expect, beforeEach } from "vitest";
import { resolveStyle } from "mdo-n2";
import {
  BUILTIN_STYLE_TEMPLATES,
  DEFAULT_BOUNDARY,
  generateStyleTemplateId,
  loadActiveDiagramStyle,
  loadUserStyleTemplates,
  mergeStyleInput,
  persistActiveDiagramStyle,
} from "./styleTemplates";
import type { DiagramStyleTemplate } from "./styleTemplates";

describe("styleTemplates", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("built-in templates resolve onto mdo-n2 defaults without errors", () => {
    for (const template of BUILTIN_STYLE_TEMPLATES) {
      const resolved = resolveStyle(template.style);
      expect(resolved.elements.explicit.strokeColor).toBeTruthy();
      expect(resolved.connection.lineWidth).toBeGreaterThan(0);
      expect(template.boundary.groupStroke).toMatch(/^#/);
    }
  });

  it("mergeStyleInput deep-merges without clobbering sibling keys", () => {
    const base = { elements: { driver: { strokeColor: "#111111" } }, connection: { lineWidth: 12 } };
    const merged = mergeStyleInput(base, { elements: { solver: { strokeColor: "#222222" } } });
    expect(merged.elements?.driver?.strokeColor).toBe("#111111");
    expect(merged.elements?.solver?.strokeColor).toBe("#222222");
    expect(merged.connection?.lineWidth).toBe(12);
    // The base object is untouched
    expect(base.elements).not.toHaveProperty("solver");
  });

  it("active style round-trips through localStorage", () => {
    persistActiveDiagramStyle({
      baseId: "ink",
      custom: true,
      style: { process: { arrowScale: 0.8 } },
      boundary: { groupStroke: "#ff00ff", groupDash: "4 4" },
    });
    const loaded = loadActiveDiagramStyle();
    expect(loaded.baseId).toBe("ink");
    expect(loaded.custom).toBe(true);
    expect(loaded.style.process?.arrowScale).toBe(0.8);
    expect(loaded.boundary.groupStroke).toBe("#ff00ff");
  });

  it("falls back to the classic template on missing or corrupt storage", () => {
    expect(loadActiveDiagramStyle().baseId).toBe("classic");
    localStorage.setItem("prelude-diagram-style", "not json");
    expect(loadActiveDiagramStyle().baseId).toBe("classic");
    localStorage.setItem("prelude-diagram-style", JSON.stringify({ nope: true }));
    const loaded = loadActiveDiagramStyle();
    expect(loaded.baseId).toBe("classic");
    expect(loaded.boundary).toEqual(DEFAULT_BOUNDARY);
  });

  it("generates unique slug ids from template names", () => {
    const existing: DiagramStyleTemplate[] = [
      { id: "night_mode", name: "Night Mode", style: {}, boundary: { ...DEFAULT_BOUNDARY } },
    ];
    expect(generateStyleTemplateId("Night Mode!", existing)).toBe("night_mode_2");
    expect(generateStyleTemplateId("Fresh Look", existing)).toBe("fresh_look");
    expect(generateStyleTemplateId("???", existing)).toBe("template");
  });

  it("returns no user templates outside Electron", async () => {
    await expect(loadUserStyleTemplates()).resolves.toEqual([]);
  });
})

describe("built-in geometry", () => {
  beforeEach(() => localStorage.clear());

  it("states box sizing on every built-in rather than inheriting the layout's", () => {
    for (const template of BUILTIN_STYLE_TEMPLATES) {
      const d = template.style.dimensions;
      expect(d, template.id).toBeDefined();
      // Roomier than mdo-n2's 8px, which is what reads as crowded.
      expect(d!.paddingHorizontal!, template.id).toBeGreaterThan(8);
      expect(d!.minWidth!, template.id).toBeGreaterThanOrEqual(96);
      expect(d!.maxWidth!, template.id).toBeGreaterThan(d!.minWidth!);
    }
  });

  it("gives each built-in its own shape, not only its own colors", () => {
    const radii = BUILTIN_STYLE_TEMPLATES.map((t) => t.style.dimensions!.cornerRadius);
    expect(new Set(radii).size).toBe(BUILTIN_STYLE_TEMPLATES.length);
  });
});

describe("loadActiveDiagramStyle and built-in definitions", () => {
  beforeEach(() => localStorage.clear());

  it("re-reads an unedited built-in from the template, not from the stored snapshot", () => {
    // What a release that predates the geometry left behind.
    localStorage.setItem(
      "prelude-diagram-style",
      JSON.stringify({ baseId: "ink", custom: false, style: {}, boundary: { groupStroke: "#9aa5b1", groupDash: "10 10" } }),
    );
    const active = loadActiveDiagramStyle();
    const ink = BUILTIN_STYLE_TEMPLATES.find((t) => t.id === "ink")!;
    expect(active.style).toEqual(ink.style);
    expect(active.custom).toBe(false);
  });

  it("leaves an edited style exactly as stored", () => {
    const style = { elements: { driver: { strokeColor: "#ff0000" } } };
    localStorage.setItem(
      "prelude-diagram-style",
      JSON.stringify({ baseId: "ink", custom: true, style, boundary: { groupStroke: "#9aa5b1", groupDash: "10 10" } }),
    );
    const active = loadActiveDiagramStyle();
    expect(active.style).toEqual(style);
    expect(active.custom).toBe(true);
  });

  it("leaves a user template alone, whose definition is not loaded yet", () => {
    const style = { elements: { driver: { strokeColor: "#00ff00" } } };
    localStorage.setItem(
      "prelude-diagram-style",
      JSON.stringify({ baseId: "mine", custom: false, style, boundary: { groupStroke: "#a9c7e8", groupDash: "10 10" } }),
    );
    expect(loadActiveDiagramStyle().style).toEqual(style);
  });
});
