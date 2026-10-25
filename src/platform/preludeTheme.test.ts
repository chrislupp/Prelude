// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, it, expect } from "vitest";
import { nativeTheme } from "./preludeTheme";
import { BUILT_IN_PALETTES, findPalette } from "../theme/palette";
import { parseColor, toHex } from "../theme/oklch";

describe("toHex", () => {
  it("round-trips an sRGB color through OKLCH", () => {
    for (const hex of ["#00b2a9", "#eef1f5", "#0b0e14", "#ffffff", "#000000"]) expect(toHex(parseColor(hex))).toBe(hex);
  });
  it("clamps a color outside the sRGB gamut", () => {
    expect(toHex({ l: 0.7, c: 0.4, h: 30 })).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe("nativeTheme", () => {
  // The native shell's built-in default, before the web side reports, is this theme: keep the two in step
  it("hands the native shell Ocean's colors for each appearance", () => {
    const theme = nativeTheme(findPalette("ocean"));
    expect(theme.light).toEqual({ mark: "#17649f", fill: "#2672af", onFill: "#f5f7f8", page: "#f5f7f8", surface: "#ffffff" });
    expect(theme.dark).toEqual({ mark: "#85cdff", fill: "#70b9ee", onFill: "#17212b", page: "#17212b", surface: "#1e2834" });
  });
  it("converts every built-in palette, OKLCH ones included, to hex", () => {
    for (const palette of BUILT_IN_PALETTES) {
      const theme = nativeTheme(palette);
      for (const tokens of [theme.light, theme.dark]) for (const value of Object.values(tokens)) expect(value).toMatch(/^#[0-9a-f]{6}$/);
    }
    expect(nativeTheme(BUILT_IN_PALETTES[1]).light.mark).not.toBe(nativeTheme(BUILT_IN_PALETTES[0]).light.mark);
  });
});
