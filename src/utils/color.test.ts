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
import {
  cmykToHex,
  cmykToRgb,
  hexToCmyk,
  hexToHsv,
  hexToRgb,
  hsvToHex,
  isLightColor,
  parseColorInput,
  rgbToCmyk,
  rgbToHex,
  toHexColor,
} from "./color";

describe("toHexColor", () => {
  it("passes full hex through and expands shorthand", () => {
    expect(toHexColor("#1A2B3C")).toBe("#1a2b3c");
    expect(toHexColor("#0af")).toBe("#00aaff");
  });

  it("falls back to black for anything it cannot read", () => {
    expect(toHexColor("tomato")).toBe("#000000");
    expect(toHexColor("")).toBe("#000000");
  });
});

describe("parseColorInput", () => {
  it("accepts hex, shorthand, bare hex, named colors, and rgb()", () => {
    expect(parseColorInput("#1a2b3c")).toBe("#1a2b3c");
    expect(parseColorInput("#0af")).toBe("#00aaff");
    expect(parseColorInput("1a2b3c")).toBe("#1a2b3c");
    expect(parseColorInput("tomato")).toBe("#ff6347");
    expect(parseColorInput("rgb(255, 0, 0)")).toBe("#ff0000");
  });

  it("returns null for empty or unreadable text", () => {
    expect(parseColorInput("")).toBeNull();
    expect(parseColorInput("   ")).toBeNull();
    expect(parseColorInput("not-a-color")).toBeNull();
  });
});

describe("rgb", () => {
  it("round-trips a hex through channels", () => {
    expect(hexToRgb("#702082")).toEqual({ r: 112, g: 32, b: 130 });
    expect(rgbToHex({ r: 112, g: 32, b: 130 })).toBe("#702082");
  });

  it("clamps and rounds channels that came from arithmetic", () => {
    expect(rgbToHex({ r: -5, g: 255.6, b: 12.4 })).toBe("#00ff0c");
  });
});

describe("cmyk", () => {
  it("states the process inks for a color", () => {
    expect(hexToCmyk("#ff0000")).toEqual({ c: 0, m: 100, y: 100, k: 0 });
    expect(hexToCmyk("#00ffff")).toEqual({ c: 100, m: 0, y: 0, k: 0 });
    expect(hexToCmyk("#ffffff")).toEqual({ c: 0, m: 0, y: 0, k: 0 });
  });

  it("puts pure black entirely in K", () => {
    expect(hexToCmyk("#000000")).toEqual({ c: 0, m: 0, y: 0, k: 100 });
  });

  it("round-trips to within one step per channel, the most whole inks can hold", () => {
    // Whole-percent inks cannot address all 16.7M colors, so this is the honest
    // bound. It is why the hex, not the ink, is the color of record.
    for (const hex of ["#702082", "#00274c", "#9a3324", "#00b2a9", "#ffffff", "#7f7f7f"]) {
      const back = hexToRgb(cmykToHex(hexToCmyk(hex)));
      const from = hexToRgb(hex);
      for (const ch of ["r", "g", "b"] as const) {
        expect(Math.abs(back[ch] - from[ch]), `${hex} ${ch}`).toBeLessThanOrEqual(1);
      }
    }
  });

  it("keeps the primaries and the extremes exact", () => {
    for (const hex of ["#ff0000", "#00ff00", "#0000ff", "#ffffff", "#000000"]) {
      expect(cmykToHex(hexToCmyk(hex)), hex).toBe(hex);
    }
  });

  it("clamps out-of-range ink percentages instead of producing a broken color", () => {
    expect(cmykToRgb({ c: -20, m: 0, y: 0, k: 0 })).toEqual({ r: 255, g: 255, b: 255 });
    expect(cmykToRgb({ c: 0, m: 0, y: 0, k: 400 })).toEqual({ r: 0, g: 0, b: 0 });
  });

  it("matches the round trip through explicit rgb", () => {
    expect(rgbToCmyk({ r: 0, g: 128, b: 0 })).toEqual({ c: 100, m: 0, y: 100, k: 50 });
  });
});

describe("hsv", () => {
  it("reads the hue, saturation, and value of a color", () => {
    expect(hexToHsv("#ff0000")).toEqual({ h: 0, s: 1, v: 1 });
    expect(hexToHsv("#00ff00")).toEqual({ h: 120, s: 1, v: 1 });
    expect(hexToHsv("#0000ff")).toEqual({ h: 240, s: 1, v: 1 });
    expect(hexToHsv("#000000")).toEqual({ h: 0, s: 0, v: 0 });
    expect(hexToHsv("#ffffff")).toEqual({ h: 0, s: 0, v: 1 });
  });

  it("round-trips a color through the picker's own coordinates", () => {
    for (const hex of ["#702082", "#00274c", "#9a3324", "#00b2a9", "#8fb8e6"]) {
      expect(hsvToHex(hexToHsv(hex)), hex).toBe(hex);
    }
  });

  it("wraps hue rather than clipping it, so dragging past an end continues", () => {
    expect(hsvToHex({ h: 360, s: 1, v: 1 })).toBe(hsvToHex({ h: 0, s: 1, v: 1 }));
    expect(hsvToHex({ h: -60, s: 1, v: 1 })).toBe(hsvToHex({ h: 300, s: 1, v: 1 }));
  });
});

describe("isLightColor", () => {
  it("judges by luminance, not by a channel average", () => {
    expect(isLightColor("#ffffff")).toBe(true);
    expect(isLightColor("#000000")).toBe(false);
    // Both are mid-range by channel average; only one of them is actually light.
    expect(isLightColor("#ffff00")).toBe(true);
    expect(isLightColor("#0000ff")).toBe(false);
  });
});
