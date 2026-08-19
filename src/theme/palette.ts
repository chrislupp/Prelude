// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { contrastRatio, formatOklch, lerp, parseOklch } from "./oklch";
import type { Oklch } from "./oklch";

/**
 * A palette supplies the values behind the design tokens; it does not add new
 * ones. Every component already styles itself from the `chrome` ramp, the
 * `accent` ramp, and `--color-star`, so switching palettes is a matter of
 * rewriting those custom properties on `<html>` and nothing else. Adding a
 * token here means auditing every component; adding a palette means adding a
 * row to `BUILT_IN_PALETTES`.
 */

export type Appearance = "light" | "dark";

/**
 * The chrome ramp, from page background (950) to strongest text (100). The
 * names are fixed points, not lightness values: 950 is "the page" and 100 is
 * "the text" in both appearances, which is what lets one set of utility
 * classes serve light and dark without a single `dark:` variant.
 */
export const CHROME_STEPS = [950, 900, 800, 700, 600, 400, 300, 200, 100] as const;
export type ChromeStep = (typeof CHROME_STEPS)[number];

export const ACCENT_STEPS = [600, 500, 400, 300] as const;
export type AccentStep = (typeof ACCENT_STEPS)[number];

export interface PaletteTokens {
  chrome: Record<ChromeStep, string>;
  accent: Record<AccentStep, string>;
  /**
   * For a glyph sitting on an accent-500 fill — the "+" in the add button, the
   * chevron in the collapse toggle. It cannot be a fixed white: Grove and Ember
   * carry accents light enough in dark mode that a white glyph disappears into
   * them.
   */
  accentForeground: string;
  /** Highlight for the launch screen's starfield. */
  star: string;
}

export interface Palette {
  id: string;
  label: string;
  description: string;
  /** Both appearances are always present: a palette is a look, not a mode. */
  modes: Record<Appearance, PaletteTokens>;
}

/**
 * Where each ramp step sits between the page background and the text color,
 * measured off Prelude's own hand-tuned ramps. Deriving a palette from these
 * rather than from evenly spaced stops keeps a new palette's contrast
 * structure identical to the one every component was designed against.
 *
 * Light's 900 is negative on purpose. It is the panel background, and light
 * mode puts white cards on a tinted page — so the panel sits just past the
 * background, away from the text.
 */
const RAMP_POSITIONS: Record<Appearance, Record<ChromeStep, number>> = {
  dark: { 950: 0, 900: 0.0411, 800: 0.1006, 700: 0.1689, 600: 0.2498, 400: 0.4485, 300: 0.654, 200: 0.8645, 100: 1 },
  light: { 950: 0, 900: -0.0579, 800: 0.0287, 700: 0.1002, 600: 0.2192, 400: 0.5844, 300: 0.7023, 200: 0.8508, 100: 1 },
};

/**
 * Chroma does not run straight from background to text: both ends are close to
 * neutral and the middle of the ramp — borders, muted labels — carries the
 * tint that identifies the palette. This parabola reproduces the bulge in
 * Prelude's own ramps to within a thousandth.
 */
const CHROMA_BULGE = 0.075;

/** Lightness shift of each accent step, as a fraction of the gap to the text color. */
const ACCENT_POSITIONS: Record<Appearance, Record<AccentStep, number>> = {
  dark: { 600: 0, 500: 0, 400: 0.265, 300: 0.605 },
  light: { 600: 0, 500: 0, 400: 0.147, 300: 0.329 },
};

/**
 * 600 is the only accent step that moves away from the text in both
 * appearances — it backs solid fills, so it darkens even on a light page where
 * every other step gets darker too.
 */
const ACCENT_600_DARKENING = 0.1;

/** Accent chroma relative to 500: the outer steps read as tints, not as new hues. */
const ACCENT_CHROMA: Record<AccentStep, number> = { 600: 0.85, 500: 1, 400: 0.98, 300: 0.76 };

/**
 * Above this lightness an accent needs dark glyphs on it rather than light.
 * Set above Prelude's own accent (0.688) on purpose: a white "+" on that teal
 * is the look the app already ships, and the threshold is here to catch the
 * genuinely light accents — Grove's and Ember's dark-mode greens — not to
 * relitigate a working one.
 */
const ACCENT_INK_THRESHOLD = 0.72;

/**
 * WCAG AA for normal text. chrome-400 is the muted label — the smallest type
 * the app sets, at 10px — so it is the step that has to be checked, and the
 * one the ramp's own proportions land nearest the edge.
 *
 * Measured against the panel (chrome-900) rather than the raised surface
 * (chrome-800). Panels are where muted text actually lives; raised is a hover
 * state, and holding 4.5 against it would push muted so close to secondary
 * (chrome-300) that the two steps stop meaning different things.
 */
const MUTED_CONTRAST_FLOOR = 4.5;

/**
 * The search aims slightly past the floor because the result is rounded to
 * four decimals on its way into the token table, which is enough to drop a
 * value that landed exactly on 4.5 to 4.4990.
 */
const CONTRAST_ROUNDING_MARGIN = 0.02;

/**
 * Moves a color away from its background until it clears the floor, along the
 * line toward `limit`. Direction falls out of the endpoints: in dark mode the
 * text end is lighter, in light mode it is darker, so the same call lifts or
 * deepens as the appearance requires.
 */
function enforceContrast(color: Oklch, backgrounds: Oklch[], limit: number): Oklch {
  const target = MUTED_CONTRAST_FLOOR + CONTRAST_ROUNDING_MARGIN;
  const clears = (candidate: Oklch) =>
    backgrounds.every((background) => contrastRatio(candidate, background) >= target);
  if (clears(color)) return color;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (clears({ ...color, l: lerp(color.l, limit, mid) })) hi = mid;
    else lo = mid;
  }
  return { ...color, l: lerp(color.l, limit, hi) };
}

/**
 * The four colors a palette is derived from. Anything else — borders, muted
 * text, hover surfaces — is interpolation, so a new palette is four decisions
 * rather than twenty-six.
 */
export interface KeyColors {
  /** The page background. Its hue tints the whole chrome ramp. */
  canvas: string;
  /** Primary text on that background. Sets the far end of the ramp. */
  text: string;
  /** The brand color, at the weight it is meant to read on `canvas`. */
  accent: string;
  /** The launch screen's star highlight. */
  star: string;
}

export function deriveTokens(appearance: Appearance, keys: KeyColors): PaletteTokens {
  const canvas = parseOklch(keys.canvas);
  const text = parseOklch(keys.text);
  const accent = parseOklch(keys.accent);

  // One hue for the whole ramp, taken from the canvas. Interpolating hue as
  // well would swing the mid-ramp greys through whatever lies between the
  // background and the text — in a green palette with a mauve near-black, that
  // is blue, and the borders of a forest theme come out cold.
  const ramp = {} as Record<ChromeStep, Oklch>;
  for (const step of CHROME_STEPS) {
    const t = RAMP_POSITIONS[appearance][step];
    ramp[step] = {
      l: lerp(canvas.l, text.l, t),
      c: lerp(canvas.c, text.c, t) + CHROMA_BULGE * t * (1 - t),
      h: canvas.h,
    };
  }

  // The ramp's proportions come from Prelude, whose own muted step sat below
  // AA. Reproducing that faithfully would reproduce the bug in every palette,
  // so the step is checked and moved if it falls short. Bounded by the primary
  // text color, which by construction has contrast to spare, so muted can
  // never overshoot past it.
  //
  // Both surfaces are checked because neither is reliably the harder one: in
  // dark mode the panel sits above the page and is the closer of the two, but
  // light mode puts white cards on a tinted page, which inverts that.
  ramp[400] = enforceContrast(ramp[400], [ramp[900], ramp[950]], text.l);

  const chrome = {} as Record<ChromeStep, string>;
  for (const step of CHROME_STEPS) chrome[step] = formatOklch(ramp[step]);

  const accents = {} as Record<AccentStep, string>;
  for (const step of ACCENT_STEPS) {
    const toward = lerp(accent.l, text.l, ACCENT_POSITIONS[appearance][step]);
    accents[step] = formatOklch({
      l: step === 600 ? toward - ACCENT_600_DARKENING : toward,
      c: accent.c * ACCENT_CHROMA[step],
      h: accent.h,
    });
  }

  // The ramp ends are the palette's own extremes, but which one is dark flips
  // with the appearance, so they are picked by lightness rather than by name.
  const [darkInk, lightInk] =
    canvas.l < text.l ? [chrome[950], chrome[100]] : [chrome[100], chrome[950]];

  return {
    chrome,
    accent: accents,
    accentForeground: accent.l > ACCENT_INK_THRESHOLD ? darkInk : lightInk,
    star: keys.star,
  };
}

function derived(
  id: string,
  label: string,
  description: string,
  keys: Record<Appearance, KeyColors>,
): Palette {
  return {
    id,
    label,
    description,
    modes: { light: deriveTokens("light", keys.light), dark: deriveTokens("dark", keys.dark) },
  };
}

/**
 * Prelude's own look, kept as the literal values it has always shipped rather
 * than run through the derivation. They are the measurements the ramp
 * constants above were fitted to, so re-deriving them would only introduce a
 * rounding difference in the default palette.
 */
export const PRELUDE_PALETTE: Palette = {
  id: "prelude",
  label: "Prelude",
  description: "Graphite instrument chrome with partition teal",
  modes: {
    dark: {
      chrome: {
        950: "#0b0e14",
        900: "#11151d",
        800: "#1a2029",
        700: "#252d39",
        600: "#333d4d",
        // Lifted from #5b6878, which read at 3.22:1 on the panel — below AA,
        // and the step carries the app's smallest type.
        400: "#738090",
        300: "#8b97a7",
        200: "#c2cad4",
        100: "#e8ecf0",
      },
      accent: { 600: "#008f88", 500: "#00b2a9", 400: "#2cc8c0", 300: "#7fdedb" },
      accentForeground: "#ffffff",
      star: "#ffd87a",
    },
    light: {
      chrome: {
        950: "#eef1f5",
        900: "#ffffff",
        800: "#e6eaf0",
        700: "#d2d9e2",
        600: "#b3bdc9",
        400: "#5e6b7c",
        300: "#46535f",
        200: "#2b3542",
        100: "#131a22",
      },
      accent: { 600: "#008f88", 500: "#00b2a9", 400: "#009a92", 300: "#0a7d77" },
      accentForeground: "#ffffff",
      star: "#ffd87a",
    },
  },
};

/**
 * The five palettes T3 Code ships, carried over by their key colors.
 *
 * T3 Code paints from a role vocabulary (`toolbarControlHover`, `sidebarRowSelected`,
 * fifty-odd others) that has no counterpart here, so the values are not copied
 * across one-to-one — nothing would receive most of them. What is carried over
 * is what makes each palette recognizable: its canvas, its text, its accent,
 * and its warning color, re-derived onto Prelude's ramp.
 *
 * The accent is taken from T3 Code's `focus` role rather than its `accent`
 * role. The two agree everywhere except T3 Chat's dark variant, where `accent`
 * is a dim fill meant to sit behind its own foreground color and `focus` is the
 * vivid pink the theme is known for. Prelude's accent-500 is a highlight, not
 * a fill, so `focus` is the matching role.
 */
export const T3_PALETTES: Palette[] = [
  derived("t3-chat", "T3 Chat", "Pink on warm mauve, from T3 Code", {
    light: {
      canvas: "oklch(0.982446 0.010114 325.653)",
      text: "oklch(0.325698 0.116116 325.037)",
      accent: "oklch(0.591646 0.217985 0.584)",
      star: "oklch(0.76859 0.164659 70.08)",
    },
    dark: {
      canvas: "oklch(0.22813 0.020366 307.469)",
      text: "oklch(0.980735 0.004092 301.426)",
      accent: "oklch(0.591646 0.217985 0.584)",
      star: "oklch(0.76859 0.164659 70.08)",
    },
  }),
  derived("grove", "Grove", "Deep forest green, from T3 Code", {
    light: {
      canvas: "oklch(0.972369 0.005497 157.15)",
      text: "oklch(0.222003 0.03479 328.979)",
      accent: "oklch(0.523295 0.112292 158.089)",
      star: "oklch(0.772406 0.172798 65.367)",
    },
    dark: {
      canvas: "oklch(0.260865 0.02152 162.75)",
      text: "oklch(0.990339 0.008411 325.64)",
      accent: "oklch(0.796228 0.133058 157.319)",
      star: "oklch(0.772406 0.172798 65.367)",
    },
  }),
  derived("ocean", "Ocean", "Cool marine blue, from T3 Code", {
    light: {
      canvas: "oklch(0.974199 0.002856 241.597)",
      text: "oklch(0.222003 0.03479 328.979)",
      accent: "oklch(0.536684 0.120219 247.01)",
      star: "oklch(0.772406 0.172798 65.367)",
    },
    dark: {
      canvas: "oklch(0.242641 0.024125 250.573)",
      text: "oklch(0.990339 0.008411 325.64)",
      accent: "oklch(0.758933 0.105833 241.548)",
      star: "oklch(0.772406 0.172798 65.367)",
    },
  }),
  derived("ember", "Ember", "Warm rust and amber, from T3 Code", {
    light: {
      canvas: "oklch(0.976527 0.002685 60.725)",
      text: "oklch(0.222003 0.03479 328.979)",
      accent: "oklch(0.552831 0.129438 44.656)",
      star: "oklch(0.772406 0.172798 65.367)",
    },
    dark: {
      canvas: "oklch(0.245899 0.019144 42.044)",
      text: "oklch(0.990339 0.008411 325.64)",
      accent: "oklch(0.762174 0.124117 52.082)",
      star: "oklch(0.772406 0.172798 65.367)",
    },
  }),
  derived("iris", "Iris", "Violet on cool slate, from T3 Code", {
    light: {
      canvas: "oklch(0.976531 0.003855 303.226)",
      text: "oklch(0.222003 0.03479 328.979)",
      accent: "oklch(0.525348 0.15373 294.176)",
      star: "oklch(0.772406 0.172798 65.367)",
    },
    dark: {
      canvas: "oklch(0.225975 0.031062 293.741)",
      text: "oklch(0.990339 0.008411 325.64)",
      accent: "oklch(0.671712 0.169136 293.929)",
      star: "oklch(0.772406 0.172798 65.367)",
    },
  }),
];

export const BUILT_IN_PALETTES: Palette[] = [PRELUDE_PALETTE, ...T3_PALETTES];

export const DEFAULT_PALETTE_ID = PRELUDE_PALETTE.id;

/**
 * Falls back to the default rather than throwing: the id comes from
 * localStorage, so it can name a palette an older or newer build shipped.
 */
export function findPalette(id: string | null | undefined): Palette {
  return BUILT_IN_PALETTES.find((palette) => palette.id === id) ?? PRELUDE_PALETTE;
}

/** The custom properties to set on `<html>`, matching Tailwind's `@theme` names. */
export function paletteCssVariables(tokens: PaletteTokens): Record<string, string> {
  const variables: Record<string, string> = { "--color-star": tokens.star };
  for (const step of CHROME_STEPS) variables[`--color-chrome-${step}`] = tokens.chrome[step];
  for (const step of ACCENT_STEPS) variables[`--color-accent-${step}`] = tokens.accent[step];
  return variables;
}

/**
 * Three colors that stand for a palette in the picker, in the order a
 * component would layer them: page, panel, accent.
 */
export function paletteSwatches(palette: Palette, appearance: Appearance): [string, string, string] {
  const tokens = palette.modes[appearance];
  return [tokens.chrome[950], tokens.chrome[800], tokens.accent[500]];
}
