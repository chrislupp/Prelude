// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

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
});
