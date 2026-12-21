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
import { contrastRatio, parseColor, parseOklch } from "./oklch";
import {
  ACCENT_STEPS,
  BUILT_IN_PALETTES,
  CHROME_STEPS,
  PRELUDE_PALETTE,
  SOLID_CONTRAST_FLOOR,
  T3_PALETTES,
  canvasColor,
  deriveTokens,
  findPalette,
  paletteCssVariables,
  paletteSwatches,
} from "./palette";
import type { Appearance, Palette } from "./palette";
import { SEVERITY_COLORS } from "./severity";

/** Perceptual lightness of a token, whichever notation the palette wrote it in. */
function lightness(color: string): number {
  if (color.startsWith("oklch(")) return parseOklch(color).l;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255);
  // sRGB -> linear -> OKLab L. Only the L channel is needed here.
  const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const [lr, lg, lb] = [lin(r), lin(g), lin(b)];
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
}

const APPEARANCES: Appearance[] = ["light", "dark"];

describe("palette", () => {
  it("ships Prelude first, then the five T3 Code themes", () => {
    expect(BUILT_IN_PALETTES[0]).toBe(PRELUDE_PALETTE);
    expect(T3_PALETTES.map((p) => p.id)).toEqual(["t3-chat", "grove", "ocean", "ember", "iris"]);
  });

  it("every palette defines every token in both appearances", () => {
    for (const palette of BUILT_IN_PALETTES) {
      for (const appearance of APPEARANCES) {
        const tokens = palette.modes[appearance];
        for (const step of CHROME_STEPS) expect(tokens.chrome[step], `${palette.id}/${appearance}/chrome-${step}`).toBeTruthy();
        for (const step of ACCENT_STEPS) expect(tokens.accent[step], `${palette.id}/${appearance}/accent-${step}`).toBeTruthy();
        expect(tokens.solid.fill).toBeTruthy();
        expect(tokens.solid.hover).toBeTruthy();
        expect(tokens.solid.ink).toBeTruthy();
      }
    }
  });

  // The ramp names are fixed points, not lightness values: components read 950
  // as "the page" and 100 as "the text" in both appearances. A palette that
  // inverted one of them would render text on text.
  it("runs 950 to 100 dark-to-light in dark mode and light-to-dark in light mode", () => {
    for (const palette of BUILT_IN_PALETTES) {
      const dark = palette.modes.dark;
      expect(lightness(dark.chrome[950]), `${palette.id} dark`).toBeLessThan(lightness(dark.chrome[100]));
      const light = palette.modes.light;
      expect(lightness(light.chrome[950]), `${palette.id} light`).toBeGreaterThan(lightness(light.chrome[100]));
    }
  });

  it("keeps text legible against the page in both appearances", () => {
    for (const palette of BUILT_IN_PALETTES) {
      for (const appearance of APPEARANCES) {
        const tokens = palette.modes[appearance];
        const gap = Math.abs(lightness(tokens.chrome[100]) - lightness(tokens.chrome[950]));
        expect(gap, `${palette.id}/${appearance}`).toBeGreaterThan(0.6);
      }
    }
  });

  // Muted labels (400) and secondary text (300) sit on the panel, not the page.
  it("separates muted text from the surfaces behind it", () => {
    for (const palette of BUILT_IN_PALETTES) {
      for (const appearance of APPEARANCES) {
        const tokens = palette.modes[appearance];
        const panel = lightness(tokens.chrome[900]);
        for (const step of [400, 300, 200, 100] as const) {
          expect(Math.abs(lightness(tokens.chrome[step]) - panel), `${palette.id}/${appearance}/chrome-${step}`).toBeGreaterThan(0.18);
        }
      }
    }
  });

  // Lightness separation alone does not make text readable — OKLCH lightness
  // and WCAG contrast diverge, and the ramp's original 400 cleared the check
  // above while sitting at 3.2:1. Every step that carries text is measured on
  // the panel it is read against, in the units legibility is defined in.
  it("meets AA for every text step against the panel", () => {
    for (const palette of BUILT_IN_PALETTES) {
      for (const appearance of APPEARANCES) {
        const { chrome } = palette.modes[appearance];
        const panel = parseColor(chrome[900]);
        for (const step of [400, 300, 200, 100] as const) {
          const ratio = contrastRatio(parseColor(chrome[step]), panel);
          expect(ratio, `${palette.id}/${appearance}/chrome-${step} on panel`).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });

  // Red and amber text is read on the page as often as on a panel: Delete at
  // the foot of the Library's inspector, a caption under one of its fields.
  // The light red was #dc2626 at both steps, which is 4.8:1 on white and 4.4:1
  // on the page.
  it("keeps severity text readable on the page and the panel, under every palette", () => {
    for (const palette of BUILT_IN_PALETTES) {
      for (const appearance of APPEARANCES) {
        const { chrome } = palette.modes[appearance];
        for (const ramp of ["error", "warning"] as const) {
          for (const step of [400, 300] as const) {
            for (const ground of [900, 950] as const) {
              const ratio = contrastRatio(
                parseColor(SEVERITY_COLORS[appearance][ramp][step]),
                parseColor(chrome[ground]),
              );
              expect(ratio, `${palette.id}/${appearance}/${ramp}-${step} on chrome-${ground}`).toBeGreaterThanOrEqual(4.5);
            }
          }
        }
      }
    }
  });

  it("keeps muted text readable on the page as well as the panel", () => {
    for (const palette of BUILT_IN_PALETTES) {
      for (const appearance of APPEARANCES) {
        const { chrome } = palette.modes[appearance];
        const ratio = contrastRatio(parseColor(chrome[400]), parseColor(chrome[950]));
        expect(ratio, `${palette.id}/${appearance}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  // Muted has to stay a distinct step from secondary after being lifted.
  it("keeps muted below secondary text", () => {
    for (const palette of BUILT_IN_PALETTES) {
      for (const appearance of APPEARANCES) {
        const { chrome } = palette.modes[appearance];
        const towardText = Math.sign(lightness(chrome[100]) - lightness(chrome[950]));
        const gap = (lightness(chrome[300]) - lightness(chrome[400])) * towardText;
        expect(gap, `${palette.id}/${appearance}`).toBeGreaterThan(0.04);
      }
    }
  });

  it("moves the outer accent steps toward the text so they read on the page", () => {
    for (const palette of BUILT_IN_PALETTES) {
      for (const appearance of APPEARANCES) {
        const { accent, chrome } = palette.modes[appearance];
        const towardText = Math.sign(lightness(chrome[100]) - lightness(chrome[950]));
        const shift = (lightness(accent[300]) - lightness(accent[500])) * towardText;
        expect(shift, `${palette.id}/${appearance}`).toBeGreaterThan(0);
        expect(lightness(accent[600])).toBeLessThan(lightness(accent[500]));
      }
    }
  });

  // A filled accent carries a button label, so it is held to AA for body text
  // — in its resting and its hover state. White on Prelude's teal measured
  // 2.6:1 and light mode's flipped ink 2.3:1 before this role existed.
  it("holds every filled accent and its hover to 4.5:1 against the ink", () => {
    for (const palette of BUILT_IN_PALETTES) {
      for (const appearance of APPEARANCES) {
        const { fill, hover, ink } = palette.modes[appearance].solid;
        const ratio = (a: string) => contrastRatio(parseColor(a), parseColor(ink));
        expect(ratio(fill), `${palette.id}/${appearance} fill`).toBeGreaterThanOrEqual(SOLID_CONTRAST_FLOOR);
        expect(ratio(hover), `${palette.id}/${appearance} hover`).toBeGreaterThanOrEqual(ratio(fill));
      }
    }
  });

  it("puts Prelude's blue under dark ink in dark mode and white ink in light mode", () => {
    expect(PRELUDE_PALETTE.modes.dark.solid).toEqual({ fill: "#70b9ee", hover: "#83ccff", ink: "#09111c" });
    expect(PRELUDE_PALETTE.modes.light.solid).toEqual({ fill: "#2672af", hover: "#0c609c", ink: "#ffffff" });
  });

  // The paper's partition teal is a diagram color. Borrowed as the UI accent it
  // made a partition, a selection, and an insertion target one color.
  it("keeps Prelude's accent off the partition teal", () => {
    for (const appearance of APPEARANCES) {
      expect(PRELUDE_PALETTE.modes[appearance].accent[500].toLowerCase()).not.toBe("#00b2a9");
    }
  });

  describe("deriveTokens", () => {
    const keys = {
      canvas: "oklch(0.2 0.02 260)",
      text: "oklch(0.95 0.01 260)",
      accent: "oklch(0.7 0.12 190)",
    };

    it("anchors the ramp ends on the canvas and text colors", () => {
      const tokens = deriveTokens("dark", keys);
      expect(parseOklch(tokens.chrome[950])).toMatchObject({ l: 0.2, c: 0.02 });
      expect(parseOklch(tokens.chrome[100])).toMatchObject({ l: 0.95, c: 0.01 });
      expect(tokens.accent[500]).toBe("oklch(0.7 0.12 190)");
    });

    // Interpolating hue as well would swing mid-ramp greys through whatever
    // sits between the background and the text.
    it("tints the whole ramp with the canvas hue", () => {
      const tokens = deriveTokens("dark", { ...keys, text: "oklch(0.95 0.04 20)" });
      for (const step of CHROME_STEPS) expect(parseOklch(tokens.chrome[step]).h).toBe(260);
    });

    it("carries the accent hue across every accent step", () => {
      const tokens = deriveTokens("light", keys);
      for (const step of ACCENT_STEPS) expect(parseOklch(tokens.accent[step]).h).toBe(190);
    });

    it("keeps the ink a dark-mode accent already favours", () => {
      const vivid = deriveTokens("dark", { ...keys, accent: "oklch(0.85 0.12 190)" });
      expect(vivid.solid.ink).toBe(vivid.chrome[950]);
      expect(vivid.solid.fill).toBe("oklch(0.85 0.12 190)");
      const deep = deriveTokens("dark", { ...keys, accent: "oklch(0.45 0.12 190)" });
      expect(deep.solid.ink).toBe(deep.chrome[100]);
    });

    // A filled button on paper takes light ink, so a light accent is deepened
    // until it carries it rather than taking dark text.
    it("deepens a light-mode accent under the lightest ink", () => {
      const light = deriveTokens("light", {
        canvas: "oklch(0.97 0.005 260)",
        text: "oklch(0.2 0.03 260)",
        accent: "oklch(0.85 0.12 190)",
      });
      expect(light.solid.ink).toBe(light.chrome[900]);
      expect(parseOklch(light.solid.fill).l).toBeLessThan(0.85);
      expect(parseOklch(light.solid.fill).h).toBe(190);
    });

    it("clamps a light-mode panel that would overshoot white", () => {
      const tokens = deriveTokens("light", { ...keys, canvas: "oklch(0.99 0.002 260)", text: "oklch(0.2 0.03 260)" });
      expect(parseOklch(tokens.chrome[900]).l).toBeLessThanOrEqual(1);
    });
  });

  describe("findPalette", () => {
    it("returns the named palette", () => {
      expect(findPalette("ocean").label).toBe("Ocean");
    });

    // The id comes out of localStorage, so it can name a palette this build
    // does not have.
    it("falls back to Prelude for an unknown, missing, or empty id", () => {
      for (const id of ["nope", null, undefined, ""]) {
        expect(findPalette(id)).toBe(PRELUDE_PALETTE);
      }
    });
  });

  it("draws the light diagram on the panel white and the dark one on the page", () => {
    expect(canvasColor(PRELUDE_PALETTE.modes.light, "light")).toBe("#ffffff");
    expect(canvasColor(PRELUDE_PALETTE.modes.dark, "dark")).toBe("#09111c");
  });

  describe("paletteCssVariables", () => {
    it("names every variable the way Tailwind's @theme block does", () => {
      const variables = paletteCssVariables(PRELUDE_PALETTE.modes.dark);
      expect(variables["--color-chrome-950"]).toBe("#09111c");
      expect(variables["--color-accent-500"]).toBe("#70b9ee");
      expect(variables["--color-accent-solid"]).toBe("#70b9ee");
      expect(variables["--color-accent-solid-hover"]).toBe("#83ccff");
      expect(variables["--color-accent-ink"]).toBe("#09111c");
      // The three solid-accent roles ride along with the two ramps.
      expect(Object.keys(variables)).toHaveLength(CHROME_STEPS.length + ACCENT_STEPS.length + 3);
    });

    // A palette that left a variable unset would inherit the previous one.
    it("covers the same variables for every palette", () => {
      const expected = Object.keys(paletteCssVariables(PRELUDE_PALETTE.modes.dark)).sort();
      for (const palette of BUILT_IN_PALETTES) {
        for (const appearance of APPEARANCES) {
          expect(Object.keys(paletteCssVariables(palette.modes[appearance])).sort()).toEqual(expected);
        }
      }
    });
  });

  it("previews a palette as page, panel, accent", () => {
    const palette: Palette = PRELUDE_PALETTE;
    expect(paletteSwatches(palette, "dark")).toEqual(["#09111c", "#152234", "#70b9ee"]);
  });
});
