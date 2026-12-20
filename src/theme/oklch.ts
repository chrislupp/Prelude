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

/**
 * The sliver of OKLCH arithmetic the palette derivation needs.
 *
 * Palettes are derived by interpolating lightness and chroma between a theme's
 * key colors, which is only well behaved in a perceptually uniform space — the
 * same interpolation in sRGB darkens and desaturates through the middle. CSS
 * can do this at paint time with `color-mix(in oklch, …)`, but the result is
 * then opaque to tests and to anyone reading the palette table, so the mixing
 * happens here and the tokens ship as plain `oklch()` literals.
 */

export interface Oklch {
  /** Perceptual lightness, 0 (black) to 1 (white). */
  l: number;
  /** Chroma. 0 is grey; the sRGB gamut runs out somewhere below 0.4. */
  c: number;
  /** Hue angle in degrees. */
  h: number;
}

/** `oklch(L C H)`, where L is either a 0–1 number or a percentage. */
const OKLCH_PATTERN = /^oklch\(\s*([0-9.]+)(%?)\s+([0-9.]+)\s+([0-9.]+)\s*\)$/i;

export function parseOklch(value: string): Oklch {
  const match = OKLCH_PATTERN.exec(value.trim());
  if (!match) throw new Error(`Not an oklch() color: ${value}`);
  const [, lightness, percent, chroma, hue] = match;
  return {
    l: Number(lightness) / (percent ? 100 : 1),
    c: Number(chroma),
    h: Number(hue),
  };
}

/** Rounds to the precision the palette table is written at; keeps diffs stable. */
export function formatOklch({ l, c, h }: Oklch): string {
  const round = (n: number, places: number) => Number(n.toFixed(places));
  return `oklch(${round(clamp(l, 0, 1), 4)} ${round(Math.max(c, 0), 4)} ${round(h, 2)})`;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function lerp(from: number, to: number, t: number): number {
  return from + (to - from) * t;
}

/** Accepts either notation a palette writes: `#rrggbb` or `oklch(L C H)`. */
export function parseColor(value: string): Oklch {
  const hex = /^#([0-9a-f]{6})$/i.exec(value.trim());
  if (!hex) return parseOklch(value);
  const [r, g, b] = [0, 2, 4].map((i) => srgbToLinear(parseInt(hex[1].slice(i, i + 2), 16) / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
  return {
    l: 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    c: Math.hypot(a, bb),
    h: ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360,
  };
}

function srgbToLinear(channel: number): number {
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

/**
 * WCAG relative luminance. OKLCH lightness is perceptual and contrast is not,
 * so the two disagree: two colors an equal lightness step apart can differ by
 * several points of contrast ratio depending on where on the ramp they sit.
 * Legibility has to be judged here, not on `Oklch.l`.
 */
export function relativeLuminance({ l, c, h }: Oklch): number {
  const rad = (h * Math.PI) / 180;
  const a = c * Math.cos(rad);
  const b = c * Math.sin(rad);
  const lCube = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const mCube = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const sCube = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const linear = [
    4.0767416621 * lCube - 3.3077115913 * mCube + 0.2309699292 * sCube,
    -1.2684380046 * lCube + 2.6097574011 * mCube - 0.3413193965 * sCube,
    -0.0041960863 * lCube - 0.7034186147 * mCube + 1.707614701 * sCube,
  ].map((channel) => clamp(channel, 0, 1));
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

/**
 * The `#rrggbb` a color is drawn as on an sRGB screen, clamped into the gamut.
 * The native shell takes its theme colors in this form: UIKit has no OKLCH.
 */
export function toHex({ l, c, h }: Oklch): string {
  const rad = (h * Math.PI) / 180;
  const a = c * Math.cos(rad);
  const b = c * Math.sin(rad);
  const lCube = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const mCube = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const sCube = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const linear = [
    4.0767416621 * lCube - 3.3077115913 * mCube + 0.2309699292 * sCube,
    -1.2684380046 * lCube + 2.6097574011 * mCube - 0.3413193965 * sCube,
    -0.0041960863 * lCube - 0.7034186147 * mCube + 1.707614701 * sCube,
  ];
  return `#${linear
    .map((channel) => {
      const x = clamp(channel, 0, 1);
      const encoded = x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055;
      return Math.round(clamp(encoded, 0, 1) * 255).toString(16).padStart(2, "0");
    })
    .join("")}`;
}

/** WCAG contrast ratio, 1 (identical) to 21 (black on white). */
export function contrastRatio(a: Oklch, b: Oklch): number {
  const [brighter, darker] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
  return (brighter + 0.05) / (darker + 0.05);
}
