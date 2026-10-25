// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, it, expect } from "vitest";
import { contrastRatio, parseColor, parseOklch } from "./oklch";
import {
  ACCENT_STEPS,
  BUILT_IN_PALETTES,
  CHROME_STEPS,
  T3_PALETTES,
  DEFAULT_PALETTE_ID,
  deriveTokens,
  findPalette,
  paletteCssVariables,
  paletteSwatches,
} from "./palette";
import type { Appearance, Palette } from "./palette";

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
  it("ships the five T3 Code themes, Ocean first as the default", () => {
    expect(T3_PALETTES.map((p) => p.id)).toEqual(["t3-chat", "grove", "ocean", "ember", "iris"]);
    expect(BUILT_IN_PALETTES.map((p) => p.id)).toEqual(["ocean", "t3-chat", "grove", "ember", "iris"]);
    expect(DEFAULT_PALETTE_ID).toBe("ocean");
    expect(BUILT_IN_PALETTES.some((p) => p.id === "prelude")).toBe(false);
  });

  it("every palette defines every token in both appearances", () => {
    for (const palette of BUILT_IN_PALETTES) {
      for (const appearance of APPEARANCES) {
        const tokens = palette.modes[appearance];
        for (const step of CHROME_STEPS) expect(tokens.chrome[step], `${palette.id}/${appearance}/chrome-${step}`).toBeTruthy();
        for (const step of ACCENT_STEPS) expect(tokens.accent[step], `${palette.id}/${appearance}/accent-${step}`).toBeTruthy();
        expect(tokens.accentForeground).toBeTruthy();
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

  // A glyph on the accent fill — the "+" in the add button — has to survive
  // Grove's and Ember's dark-mode accents, which are light enough that white
  // on them is barely a shape.
  //
  // The bar is Prelude's own white-on-teal, which measures 0.31 and is the
  // look the app has always shipped. This catches a glyph that disappears
  // into its button, not one that is merely less crisp than the default.
  it("keeps a glyph legible on every accent fill", () => {
    for (const palette of BUILT_IN_PALETTES) {
      for (const appearance of APPEARANCES) {
        const { accent, accentForeground } = palette.modes[appearance];
        const gap = Math.abs(lightness(accentForeground) - lightness(accent[500]));
        expect(gap, `${palette.id}/${appearance}`).toBeGreaterThanOrEqual(0.31);
      }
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

    it("switches the accent glyph to dark ink once the accent is light", () => {
      const dark = deriveTokens("dark", { ...keys, accent: "oklch(0.85 0.12 190)" });
      expect(dark.accentForeground).toBe(dark.chrome[950]);
      const deep = deriveTokens("dark", { ...keys, accent: "oklch(0.45 0.12 190)" });
      expect(deep.accentForeground).toBe(deep.chrome[100]);
    });

    // In light mode the ramp ends swap which one is the dark ink.
    it("picks the glyph ink by lightness, not by ramp position", () => {
      const light = deriveTokens("light", {
        canvas: "oklch(0.97 0.005 260)",
        text: "oklch(0.2 0.03 260)",
        accent: "oklch(0.85 0.12 190)",
      });
      expect(light.accentForeground).toBe(light.chrome[100]);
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
    // "prelude" was a theme before it was removed, so an older store can still name it
    it("falls back to Ocean for an unknown, removed, missing, or empty id", () => {
      for (const id of ["nope", "prelude", null, undefined, ""]) {
        expect(findPalette(id).id).toBe("ocean");
      }
    });
  });

  describe("paletteCssVariables", () => {
    it("names every variable the way Tailwind's @theme block does", () => {
      const variables = paletteCssVariables(findPalette("ocean").modes.dark);
      expect(variables["--color-chrome-950"]).toBe(findPalette("ocean").modes.dark.chrome[950]);
      expect(variables["--color-accent-500"]).toBe(findPalette("ocean").modes.dark.accent[500]);
      expect(Object.keys(variables)).toHaveLength(CHROME_STEPS.length + ACCENT_STEPS.length);
    });

    // A palette that left a variable unset would inherit the previous one.
    it("covers the same variables for every palette", () => {
      const expected = Object.keys(paletteCssVariables(findPalette("ocean").modes.dark)).sort();
      for (const palette of BUILT_IN_PALETTES) {
        for (const appearance of APPEARANCES) {
          expect(Object.keys(paletteCssVariables(palette.modes[appearance])).sort()).toEqual(expected);
        }
      }
    });
  });

  it("previews a palette as page, panel, accent", () => {
    const palette: Palette = findPalette("ocean");
    const dark = palette.modes.dark;
    expect(paletteSwatches(palette, "dark")).toEqual([dark.chrome[950], dark.chrome[800], dark.accent[500]]);
  });
});
