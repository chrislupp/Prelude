// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, it, expect } from "vitest";
import { nativeTheme } from "./preludeTheme";
import { BUILT_IN_PALETTES, PRELUDE_PALETTE } from "../theme/palette";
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
  it("hands the native shell Prelude's own colors for each appearance", () => {
    const theme = nativeTheme(PRELUDE_PALETTE);
    expect(theme.light).toEqual({ mark: "#009a92", fill: "#00b2a9", onFill: "#ffffff", page: "#eef1f5", surface: "#ffffff" });
    expect(theme.dark.mark).toBe("#2cc8c0");
    expect(theme.dark.page).toBe("#0b0e14");
  });
  it("converts every built-in palette, OKLCH ones included, to hex", () => {
    for (const palette of BUILT_IN_PALETTES) {
      const theme = nativeTheme(palette);
      for (const tokens of [theme.light, theme.dark]) for (const value of Object.values(tokens)) expect(value).toMatch(/^#[0-9a-f]{6}$/);
    }
    expect(nativeTheme(BUILT_IN_PALETTES[1]).light.mark).not.toBe(nativeTheme(PRELUDE_PALETTE).light.mark);
  });
});
