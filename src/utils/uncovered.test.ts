// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { clearStripInsets, placeInView, setStripInsets, uncoveredBounds } from "./uncovered";

describe("uncovered", () => {
  beforeEach(() => {
    window.innerWidth = 466;
    window.innerHeight = 678;
  });
  afterEach(() => clearStripInsets());

  it("is the whole window, less a margin, with no strip", () => {
    expect(uncoveredBounds()).toEqual({ left: 8, right: 458, top: 8, bottom: 670 });
  });

  it("leaves out a strip on the right", () => {
    setStripInsets(0, 80);
    expect(uncoveredBounds().right).toBe(466 - 80 - 8);
    expect(document.documentElement.style.getPropertyValue("--strip-right")).toBe("80px");
  });

  it("moves a box out from under the strip and off the bottom edge", () => {
    setStripInsets(0, 80);
    expect(placeInView(300, 600, 200, 150)).toEqual({ x: 466 - 80 - 8 - 200, y: 670 - 150 });
  });

  it("opens above its anchor when there is no room beneath it", () => {
    expect(placeInView(100, 600, 200, 300, 590)).toEqual({ x: 100, y: 290 });
  });

  it("stays put where it already fits", () => {
    expect(placeInView(100, 100, 200, 150, 90)).toEqual({ x: 100, y: 100 });
  });
});
