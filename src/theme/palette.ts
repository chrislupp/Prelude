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

import { clamp, contrastRatio, formatOklch, lerp, parseOklch } from "./oklch";
import type { Oklch } from "./oklch";

/**
 * A palette supplies the values behind the design tokens; it does not add new
 * ones. Every component already styles itself from the `chrome` ramp and the
 * `accent` ramp, so switching palettes is a matter of rewriting those custom
 * properties on `<html>` and nothing else. Adding a token here means auditing
 * every component; adding a palette means adding a row to
 * `BUILT_IN_PALETTES`.
 */

export type Appearance = "light" | "dark";

/**
 * The chrome ramp, from page background (950) to strongest text (100). The
 * names are fixed points, not lightness values: 950 is "the page" and 100 is
 * "the text" in both appearances, which is what lets one set of utility
 * classes serve light and dark without a single `dark:` variant.
 */
export const CHROME_STEPS = [950, 900, 800, 700, 600, 500, 400, 300, 200, 100] as const;
export type ChromeStep = (typeof CHROME_STEPS)[number];

export const ACCENT_STEPS = [600, 500, 400, 300] as const;
export type AccentStep = (typeof ACCENT_STEPS)[number];

/**
 * A filled accent surface and what is written on it: primary buttons, and the
 * "+" and collapse discs on the canvas. It is its own role rather than
 * accent-500 because the brand color is tuned to read *on the page*, not to
 * carry text — Prelude's former teal took white at 2.6:1, and light mode's dark ink
 * flipped to near-white on it at 2.3:1. `fill` and `ink` are held to AA for
 * normal text in every palette and appearance.
 */
export interface AccentSolid {
  fill: string;
  /** Hover moves the fill away from the ink, so it never loses contrast. */
  hover: string;
  /** Text and glyphs on `fill` and `hover`. */
  ink: string;
}

export interface PaletteTokens {
  chrome: Record<ChromeStep, string>;
  accent: Record<AccentStep, string>;
  solid: AccentSolid;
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
  dark: { 950: 0, 900: 0.0411, 800: 0.1006, 700: 0.1689, 600: 0.2498, 500: 0.36, 400: 0.4485, 300: 0.654, 200: 0.8645, 100: 1 },
  light: { 950: 0, 900: -0.0579, 800: 0.0287, 700: 0.1002, 600: 0.2192, 500: 0.4, 400: 0.5844, 300: 0.7023, 200: 0.8508, 100: 1 },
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
 * WCAG 1.4.11 for the boundary of a control. chrome-500 is the border of a
 * field, and 700 — the step fields used before it existed — measured 1.3:1.
 */
const CONTROL_CONTRAST_FLOOR = 3;

/** WCAG AA for normal text: a button label is body-size type. */
export const SOLID_CONTRAST_FLOOR = 4.5;

/** How far the hover fill steps away from the ink, in OKLCH lightness. */
const SOLID_HOVER_STEP = 0.06;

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
function enforceContrast(color: Oklch, backgrounds: Oklch[], limit: number, floor = MUTED_CONTRAST_FLOOR): Oklch {
  const target = floor + CONTRAST_ROUNDING_MARGIN;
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
 * The three colors a palette is derived from. Anything else — borders, muted
 * text, hover surfaces — is interpolation, so a new palette is three decisions
 * rather than a table of twenty-eight values.
 */
export interface KeyColors {
  /** The page background. Its hue tints the whole chrome ramp. */
  canvas: string;
  /** Primary text on that background. Sets the far end of the ramp. */
  text: string;
  /** The brand color, at the weight it is meant to read on `canvas`. */
  accent: string;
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
  ramp[500] = enforceContrast(ramp[500], [ramp[900], ramp[950]], text.l, CONTROL_CONTRAST_FLOOR);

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

  return { chrome, accent: accents, solid: deriveSolid(appearance, accent, ramp) };
}

/**
 * The filled-accent role for a derived palette. On a light page the fill takes
 * light ink and deepens until it carries it — the convention for a filled
 * button on paper. On a dark page the accent keeps whichever ink it already
 * favours, so a vivid green stays vivid under dark text and a deep violet
 * stays deep under light text. Either way the fill only ever moves away from
 * its ink, toward the floor and no further.
 */
function deriveSolid(appearance: Appearance, accent: Oklch, ramp: Record<ChromeStep, Oklch>): AccentSolid {
  // The ramp's extremes, picked by lightness: which end is dark flips with the
  // appearance, and in light mode the panel (900) is lighter than the page.
  const steps = CHROME_STEPS.map((step) => ramp[step]);
  const darkest = steps.reduce((a, b) => (b.l < a.l ? b : a));
  const lightest = steps.reduce((a, b) => (b.l > a.l ? b : a));
  const ink =
    appearance === "light" || contrastRatio(accent, lightest) > contrastRatio(accent, darkest) ? lightest : darkest;
  const away = ink === lightest ? 0 : 1;
  const fill = enforceContrast(accent, [ink], away, SOLID_CONTRAST_FLOOR);
  const hover = { ...fill, l: clamp(fill.l + (away === 1 ? SOLID_HOVER_STEP : -SOLID_HOVER_STEP), 0, 1) };
  return { fill: formatOklch(fill), hover: formatOklch(hover), ink: formatOklch(ink) };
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
  description: "Ink navy and paper, with ocean blue",
  modes: {
    // The ramp is tinted with the navy the paper draws an explicit element in,
    // so the app's own surfaces are the notation's ink rather than a neutral
    // gray beside it.
    dark: {
      chrome: {
        950: "#09111c",
        900: "#0e1826",
        800: "#152234",
        700: "#1e2e45",
        600: "#2b3e59",
        // Field borders: 3.6:1 on the panel.
        500: "#5d7090",
        // Muted text: 5.3:1 on the panel; it carries the app's smallest type.
        400: "#7c8da6",
        300: "#96a5ba",
        200: "#c5cfdc",
        100: "#e9eef5",
      },
      // Ocean's blue rather than the paper's partition teal: teal is a diagram
      // color, and as the UI accent it made a partition, a selection, and an
      // insertion target the same thing on the canvas.
      accent: { 600: "#5d99c4", 500: "#70b9ee", 400: "#81c9fd", 300: "#a5dbff" },
      solid: { fill: "#70b9ee", hover: "#83ccff", ink: "#09111c" },
    },
    light: {
      chrome: {
        950: "#f2f4f8",
        900: "#ffffff",
        800: "#e8ecf2",
        700: "#d5dbe5",
        600: "#b4bfce",
        500: "#74839a",
        400: "#586780",
        300: "#42506a",
        200: "#253349",
        100: "#0b1626",
      },
      accent: { 600: "#155586", 500: "#2672af", 400: "#17649f", 300: "#1e537f" },
      solid: { fill: "#2672af", hover: "#0c609c", ink: "#ffffff" },
    },
  },
};

/**
 * Five alternative palettes, carried over by their key colors from T3 Code.
 * The ids are kept from that origin because they are stored in localStorage;
 * the labels are Prelude's own.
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
  derived("t3-chat", "Mauve", "Pink on warm mauve", {
    light: {
      canvas: "oklch(0.982446 0.010114 325.653)",
      text: "oklch(0.325698 0.116116 325.037)",
      accent: "oklch(0.591646 0.217985 0.584)",
    },
    dark: {
      canvas: "oklch(0.22813 0.020366 307.469)",
      text: "oklch(0.980735 0.004092 301.426)",
      accent: "oklch(0.591646 0.217985 0.584)",
    },
  }),
  derived("grove", "Grove", "Deep forest green", {
    light: {
      canvas: "oklch(0.972369 0.005497 157.15)",
      text: "oklch(0.222003 0.03479 328.979)",
      accent: "oklch(0.523295 0.112292 158.089)",
    },
    dark: {
      canvas: "oklch(0.260865 0.02152 162.75)",
      text: "oklch(0.990339 0.008411 325.64)",
      accent: "oklch(0.796228 0.133058 157.319)",
    },
  }),
  derived("ocean", "Ocean", "Cool marine blue", {
    light: {
      canvas: "oklch(0.974199 0.002856 241.597)",
      text: "oklch(0.222003 0.03479 328.979)",
      accent: "oklch(0.536684 0.120219 247.01)",
    },
    dark: {
      canvas: "oklch(0.242641 0.024125 250.573)",
      text: "oklch(0.990339 0.008411 325.64)",
      accent: "oklch(0.758933 0.105833 241.548)",
    },
  }),
  derived("ember", "Ember", "Warm rust and amber", {
    light: {
      canvas: "oklch(0.976527 0.002685 60.725)",
      text: "oklch(0.222003 0.03479 328.979)",
      accent: "oklch(0.552831 0.129438 44.656)",
    },
    dark: {
      canvas: "oklch(0.245899 0.019144 42.044)",
      text: "oklch(0.990339 0.008411 325.64)",
      accent: "oklch(0.762174 0.124117 52.082)",
    },
  }),
  derived("iris", "Iris", "Violet on cool slate", {
    light: {
      canvas: "oklch(0.976531 0.003855 303.226)",
      text: "oklch(0.222003 0.03479 328.979)",
      accent: "oklch(0.525348 0.15373 294.176)",
    },
    dark: {
      canvas: "oklch(0.225975 0.031062 293.741)",
      text: "oklch(0.990339 0.008411 325.64)",
      accent: "oklch(0.671712 0.169136 293.929)",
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
  const variables: Record<string, string> = {};
  for (const step of CHROME_STEPS) variables[`--color-chrome-${step}`] = tokens.chrome[step];
  for (const step of ACCENT_STEPS) variables[`--color-accent-${step}`] = tokens.accent[step];
  variables["--color-accent-solid"] = tokens.solid.fill;
  variables["--color-accent-solid-hover"] = tokens.solid.hover;
  variables["--color-accent-ink"] = tokens.solid.ink;
  return variables;
}

/**
 * The ink column's own copy of the tokens. The navigation columns are ink in
 * both appearances, so they read from the palette's *dark* ramp whatever the
 * page is doing. `.ink` in index.css swaps these in for the `--color-*` names,
 * which is why a control inside a column needs no classes of its own.
 */
export function inkCssVariables(palette: Palette): Record<string, string> {
  const variables: Record<string, string> = {};
  for (const [name, value] of Object.entries(paletteCssVariables(palette.modes.dark))) {
    variables[name.replace("--color-", "--ink-")] = value;
  }
  return variables;
}

/**
 * The surface the diagram is drawn on. Dark mode draws on the page itself; light
 * mode draws on the panel white, which is the sheet an export is printed on, so
 * what the canvas shows is what the figure will look like.
 */
export function canvasColor(tokens: PaletteTokens, appearance: Appearance): string {
  return appearance === "light" ? tokens.chrome[900] : tokens.chrome[950];
}

/**
 * Three colors that stand for a palette in the picker, in the order a
 * component would layer them: page, panel, accent.
 */
export function paletteSwatches(palette: Palette, appearance: Appearance): [string, string, string] {
  const tokens = palette.modes[appearance];
  return [tokens.chrome[950], tokens.chrome[800], tokens.accent[500]];
}
