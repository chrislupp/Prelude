// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, it, expect } from "vitest";
import { fitTransform, unionBoxes } from "./camera";

const viewport = { width: 1000, height: 600 };

describe("fitTransform", () => {
  it("centers a box in the viewport, scaled to fit inside the padding", () => {
    const t = fitTransform({ x: 0, y: 0, width: 460, height: 260 }, viewport, { padding: 40 });
    // Height is the binding side: (600 - 80) / 260 = 2
    expect(t.k).toBe(2);
    expect(t.x).toBe((1000 - 460 * 2) / 2);
    expect(t.y).toBe(40);
  });

  it("centers in the area right of an inset", () => {
    const t = fitTransform({ x: 100, y: 100, width: 100, height: 100 }, viewport, { insetLeft: 300, padding: 50, maxScale: 1 });
    expect(t.k).toBe(1);
    // Box center lands at the middle of [300, 1000]
    expect(t.x + 150 * t.k).toBe(300 + 700 / 2);
    expect(t.y + 150 * t.k).toBe(300);
  });

  it("centers in the area left of an inset on the right", () => {
    const t = fitTransform({ x: 100, y: 100, width: 100, height: 100 }, viewport, { insetRight: 300, padding: 50, maxScale: 1 });
    expect(t.k).toBe(1);
    // Box center lands at the middle of [0, 700]
    expect(t.x + 150 * t.k).toBe(700 / 2);
  });

  it("keeps a zoom the box already fits at", () => {
    expect(fitTransform({ x: 0, y: 0, width: 50, height: 50 }, viewport, { maxScale: 1.5 }).k).toBe(1.5);
  });

  it("zooms out past maxScale when the box doesn't fit", () => {
    expect(fitTransform({ x: 0, y: 0, width: 4000, height: 100 }, viewport, { padding: 0, maxScale: 1 }).k).toBe(0.3);
    expect(fitTransform({ x: 0, y: 0, width: 2000, height: 100 }, viewport, { padding: 0, maxScale: 1 }).k).toBe(0.5);
  });

  it("clamps to the canvas's zoom range", () => {
    expect(fitTransform({ x: 0, y: 0, width: 1, height: 1 }, viewport).k).toBe(5);
    expect(fitTransform({ x: 0, y: 0, width: 1e6, height: 1e6 }, viewport).k).toBe(0.3);
  });
});

describe("unionBoxes", () => {
  it("bounds every box", () => {
    expect(
      unionBoxes([
        { x: 10, y: 20, width: 5, height: 5 },
        { x: 0, y: 30, width: 40, height: 10 },
      ]),
    ).toEqual({ x: 0, y: 20, width: 40, height: 20 });
  });

  it("is null for nothing", () => {
    expect(unionBoxes([])).toBeNull();
  });
});
