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

import { color as parseCssColor } from "d3";

/** Channel values as the picker's fields hold them. */
export interface Rgb {
  r: number;
  g: number;
  b: number;
}

/** Process ink percentages, 0–100, as a print-minded picker states them. */
export interface Cmyk {
  c: number;
  m: number;
  y: number;
  k: number;
}

/** Hue in degrees, saturation and value as fractions — what the picker's square works in. */
export interface Hsv {
  h: number;
  s: number;
  v: number;
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/** `<input type="color">` and the swatch need #rrggbb; expand shorthand, reject anything else. */
export function toHexColor(value: string): string {
  const v = value.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(v)) return v;
  if (/^#[0-9a-f]{3}$/.test(v)) return `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}`;
  return "#000000";
}

/**
 * Parses anything a user might paste as a color — "#1a2b3c", "#f00", bare hex
 * like "1a2b3c", named colors like "tomato", or "rgb(…)" — to #rrggbb.
 */
export function parseColorInput(value: string): string | null {
  const v = value.trim();
  if (!v) return null;
  const parsed =
    parseCssColor(v) ?? (/^[0-9a-f]{3}$|^[0-9a-f]{6}$/i.test(v) ? parseCssColor(`#${v}`) : null);
  return parsed ? parsed.formatHex() : null;
}

export function hexToRgb(hex: string): Rgb {
  const h = toHexColor(hex);
  return {
    r: parseInt(h.slice(1, 3), 16),
    g: parseInt(h.slice(3, 5), 16),
    b: parseInt(h.slice(5, 7), 16),
  };
}

export function rgbToHex({ r, g, b }: Rgb): string {
  const to = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, "0");
  return `#${to(r)}${to(g)}${to(b)}`;
}

/**
 * The plain arithmetic conversion, with no color management behind it.
 *
 * A real CMYK number depends on a press profile the app has no way to know, so
 * these percentages are a way to *state* a color, not a promise about ink — the
 * same thing a design tool's picker gives you before a profile is assigned.
 *
 * Whole-percent inks cannot address every 8-bit color, so a round trip through
 * {@link cmykToRgb} lands within one step per channel rather than exactly back.
 * The hex stays the color of record for that reason: these numbers are derived
 * for display, and only replace it when someone types one.
 */
export function rgbToCmyk({ r, g, b }: Rgb): Cmyk {
  const rf = r / 255;
  const gf = g / 255;
  const bf = b / 255;
  const k = 1 - Math.max(rf, gf, bf);
  if (k === 1) return { c: 0, m: 0, y: 0, k: 100 };
  const pct = (v: number) => Math.round(((1 - v - k) / (1 - k)) * 100);
  return { c: pct(rf), m: pct(gf), y: pct(bf), k: Math.round(k * 100) };
}

export function cmykToRgb({ c, m, y, k }: Cmyk): Rgb {
  const cf = clamp(c, 0, 100) / 100;
  const mf = clamp(m, 0, 100) / 100;
  const yf = clamp(y, 0, 100) / 100;
  const kf = clamp(k, 0, 100) / 100;
  return {
    r: Math.round(255 * (1 - cf) * (1 - kf)),
    g: Math.round(255 * (1 - mf) * (1 - kf)),
    b: Math.round(255 * (1 - yf) * (1 - kf)),
  };
}

export function hexToCmyk(hex: string): Cmyk {
  return rgbToCmyk(hexToRgb(hex));
}

export function cmykToHex(cmyk: Cmyk): string {
  return rgbToHex(cmykToRgb(cmyk));
}

/**
 * HSV rather than HSL, because the picker's square is a saturation/value plane:
 * its top-right corner is the pure hue, which is what makes dragging toward a
 * corner mean something. An HSL square puts pure hue in the middle of an edge.
 */
export function hexToHsv(hex: string): Hsv {
  const { r, g, b } = hexToRgb(hex);
  const rf = r / 255;
  const gf = g / 255;
  const bf = b / 255;
  const max = Math.max(rf, gf, bf);
  const min = Math.min(rf, gf, bf);
  const d = max - min;

  let h = 0;
  if (d !== 0) {
    if (max === rf) h = ((gf - bf) / d) % 6;
    else if (max === gf) h = (bf - rf) / d + 2;
    else h = (rf - gf) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s: max === 0 ? 0 : d / max, v: max };
}

export function hsvToHex({ h, s, v }: Hsv): string {
  const hh = ((h % 360) + 360) % 360;
  const sf = clamp(s, 0, 1);
  const vf = clamp(v, 0, 1);
  const c = vf * sf;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = vf - c;
  const [r, g, b] =
    hh < 60 ? [c, x, 0]
    : hh < 120 ? [x, c, 0]
    : hh < 180 ? [0, c, x]
    : hh < 240 ? [0, x, c]
    : hh < 300 ? [x, 0, c]
    : [c, 0, x];
  return rgbToHex({ r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255 });
}

/**
 * Whether a color needs dark text laid over it. Uses the sRGB relative
 * luminance the contrast guidelines are defined against rather than a plain
 * channel average, which calls saturated blues light and saturated yellows dark.
 */
export function isLightColor(hex: string): boolean {
  const { r, g, b } = hexToRgb(hex);
  const lin = (n: number) => {
    const c = n / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b) > 0.4;
}
