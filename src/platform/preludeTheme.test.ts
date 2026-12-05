// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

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
