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
import { anchoredTransform, fitTransform, panIntoView, panIntoViewAtZoom, unionBoxes } from "./camera";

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

  it("centers between bars across the top and the foot", () => {
    const t = fitTransform({ x: 0, y: 0, width: 100, height: 100 }, viewport, { insetTop: 100, insetBottom: 200, padding: 50, maxScale: 1 });
    // Box center lands at the middle of [100, 400]
    expect(t.y + 50 * t.k).toBe(250);
    // The height left between them is what it is scaled into: (600 - 300 - 100) / 100 = 2
    expect(fitTransform({ x: 0, y: 0, width: 100, height: 100 }, viewport, { insetTop: 100, insetBottom: 200, padding: 50 }).k).toBe(2);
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

describe("panIntoView", () => {
  const camera = { k: 2, x: 0, y: 0 };

  it("leaves the camera alone while the box is in view", () => {
    expect(panIntoView({ x: 100, y: 100, width: 50, height: 50 }, camera, viewport, { padding: 40 })).toBeNull();
  });

  it("pans just far enough to bring a box out from under a strip on the right", () => {
    // Box spans 900..1000 on screen; the strip covers the last 100
    const t = panIntoView({ x: 450, y: 100, width: 50, height: 50 }, camera, viewport, { insetRight: 100, padding: 40 })!;
    expect(t.k).toBe(2);
    expect(t.x + 500 * 2).toBe(1000 - 100 - 40);
    expect(t.y).toBe(0);
  });

  it("pans down to a box above the top", () => {
    const t = panIntoView({ x: 100, y: -100, width: 50, height: 50 }, camera, viewport, { padding: 40 })!;
    expect(t.y - 100 * 2).toBe(40);
    expect(t.x).toBe(0);
  });

  it("pans a box up out from under a panel at the foot", () => {
    // Box spans 400..500 on screen; the panel covers everything below 350
    const t = panIntoView({ x: 100, y: 200, width: 50, height: 50 }, camera, viewport, { insetBottom: 250, padding: 20 })!;
    expect(t.y + 250 * 2).toBe(600 - 250 - 20);
    expect(t.x).toBe(0);
  });

  it("fits a box too big to show whole at this zoom, without zooming in", () => {
    const t = panIntoView({ x: 0, y: 0, width: 1000, height: 100 }, camera, viewport, { padding: 0 })!;
    expect(t.k).toBe(1);
  });
});

describe("anchoredTransform", () => {
  // The Duo's outer display: 466 x 678 with the strip's 82 on the right and the home indicator's 34 at the foot
  const viewport = { width: 466, height: 678 };
  const insets = { insetRight: 82, insetBottom: 34, padding: 24 };

  it("opens a diagram that fits at 100% with its top-left corner at the free area's", () => {
    const t = anchoredTransform({ x: 10, y: 20, width: 200, height: 150 }, viewport, insets);
    expect(t).toEqual({ k: 1, x: 24 - 10, y: 24 - 20 });
  });

  it("zooms out only as far as it takes to fit", () => {
    // 336 wide free, 400 wide box: 0.84
    const t = anchoredTransform({ x: 0, y: 0, width: 400, height: 100 }, viewport, insets);
    expect(t.k).toBeCloseTo(336 / 400);
    expect(t.x).toBe(24);
    expect(t.y).toBe(24);
  });

  it("pans rather than shrinking below the readable floor", () => {
    const t = anchoredTransform({ x: -50, y: 40, width: 700, height: 354 }, viewport, insets);
    expect(t.k).toBe(0.7);
    expect(t.x).toBeCloseTo(24 + 50 * 0.7);
    expect(t.y).toBeCloseTo(24 - 40 * 0.7);
  });

  it("keeps clear of a bar across the top", () => {
    expect(anchoredTransform({ x: 0, y: 0, width: 10, height: 10 }, viewport, { ...insets, insetTop: 60 }).y).toBe(84);
  });
});

describe("panIntoViewAtZoom", () => {
  // The Duo's outer display with a medium sheet: 678 tall, the sheet covering 396 at the foot
  const viewport = { width: 466, height: 678 };
  const sheet = { insetRight: 92, insetBottom: 396, padding: 24 };

  it("lifts a box under the sheet into the part above it, keeping the zoom", () => {
    const next = panIntoViewAtZoom({ x: 100, y: 400, width: 60, height: 40 }, { k: 1.5, x: 0, y: 0 }, viewport, sheet);
    expect(next).not.toBeNull();
    expect(next!.k).toBe(1.5);
    // Its foot lands on the sheet's top less the padding
    expect(next!.y + (400 + 40) * 1.5).toBeCloseTo(678 - 396 - 24);
    expect(next!.x).toBe(0);
  });

  it("leaves a box already above the sheet where it is", () => {
    expect(panIntoViewAtZoom({ x: 40, y: 40, width: 60, height: 40 }, { k: 1, x: 0, y: 0 }, viewport, sheet)).toBeNull();
  });

  it("brings in the top-left corner of a box taller than the room above the sheet", () => {
    const next = panIntoViewAtZoom({ x: 0, y: 600, width: 100, height: 400 }, { k: 1, x: 0, y: 0 }, viewport, sheet);
    expect(next!.y + 600).toBeCloseTo(24);
    expect(next!.k).toBe(1);
  });

  it("does nothing where a sheet pulled to its large detent leaves no room", () => {
    expect(panIntoViewAtZoom({ x: 100, y: 400, width: 60, height: 40 }, { k: 1, x: 0, y: 0 }, viewport, { ...sheet, insetBottom: 620 })).toBeNull();
  });

  it("keeps clear of the strip on the right as well", () => {
    const next = panIntoViewAtZoom({ x: 400, y: 40, width: 40, height: 40 }, { k: 1, x: 0, y: 0 }, viewport, sheet);
    expect(next!.x + 440).toBeCloseTo(466 - 92 - 24);
    expect(next!.y).toBe(0);
  });
});
