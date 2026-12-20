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
