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
import { nativeTheme } from "./preludeTheme";
import { BUILT_IN_PALETTES, DEFAULT_PALETTE_ID, findPalette } from "../theme/palette";
import { contrastRatio, parseColor, toHex } from "../theme/oklch";

describe("toHex", () => {
  it("round-trips an sRGB color through OKLCH", () => {
    for (const hex of ["#00b2a9", "#eef1f5", "#0b0e14", "#ffffff", "#000000"]) expect(toHex(parseColor(hex))).toBe(hex);
  });
  it("clamps a color outside the sRGB gamut", () => {
    expect(toHex({ l: 0.7, c: 0.4, h: 30 })).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe("nativeTheme", () => {
  // The native shell's built-in default, before the web side reports, is this
  // theme (`PreludeTheme` in PreludeEditorController.swift): keep the two in step.
  it("hands the native shell the default palette's colors for each appearance", () => {
    const theme = nativeTheme(findPalette(DEFAULT_PALETTE_ID));
    expect(theme.light).toEqual({ mark: "#17649f", fill: "#2672af", onFill: "#ffffff", page: "#f2f4f8", surface: "#ffffff" });
    expect(theme.dark).toEqual({ mark: "#81c9fd", fill: "#70b9ee", onFill: "#09111c", page: "#09111c", surface: "#0e1826" });
  });
  // The fill is the solid accent, not accent 500: Mauve's dark fill takes light
  // ink, which is only legible because the solid role deepens it to carry it.
  it("fills with each palette's solid accent and writes on it in that accent's ink", () => {
    expect(BUILT_IN_PALETTES.map((palette) => palette.id)).toEqual(["prelude", "t3-chat", "grove", "ocean", "ember", "iris"]);
    for (const palette of BUILT_IN_PALETTES) {
      const theme = nativeTheme(palette);
      for (const appearance of ["light", "dark"] as const) {
        const { solid } = palette.modes[appearance];
        expect(theme[appearance].fill).toBe(toHex(parseColor(solid.fill)));
        expect(theme[appearance].onFill).toBe(toHex(parseColor(solid.ink)));
        expect(contrastRatio(parseColor(theme[appearance].fill), parseColor(theme[appearance].onFill))).toBeGreaterThanOrEqual(4.4);
      }
    }
    expect(nativeTheme(findPalette("t3-chat")).dark).toMatchObject({ fill: "#d82274", onFill: "#f9f8fb" });
  });
  it("converts every built-in palette, OKLCH ones included, to hex", () => {
    for (const palette of BUILT_IN_PALETTES) {
      const theme = nativeTheme(palette);
      for (const tokens of [theme.light, theme.dark]) for (const value of Object.values(tokens)) expect(value).toMatch(/^#[0-9a-f]{6}$/);
    }
    expect(nativeTheme(BUILT_IN_PALETTES[1]).light.mark).not.toBe(nativeTheme(BUILT_IN_PALETTES[0]).light.mark);
  });
});
