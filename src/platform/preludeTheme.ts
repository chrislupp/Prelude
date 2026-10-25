// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { registerPlugin } from "@capacitor/core";
import { parseColor, toHex } from "../theme/oklch";
import type { Appearance, Palette } from "../theme/palette";

/** One appearance of the theme, as the native controls draw it. Every value is `#rrggbb`. */
export interface NativeThemeTokens {
  /** Selected symbols, checkmarks and text in the accent: the palette's accent 400. */
  mark: string;
  /** The primary action's fill: accent 500. */
  fill: string;
  /** Text and symbols on that fill. */
  onFill: string;
  /** The page behind everything: chrome 950. */
  page: string;
  /** Cards and rows on the page: chrome 900. */
  surface: string;
}

/** Both appearances, so the native side follows a light/dark switch without asking again. */
export type NativeTheme = Record<Appearance, NativeThemeTokens>;

/** The theme the native controls draw with, from a palette. */
export function nativeTheme(palette: Palette): NativeTheme {
  const hex = (value: string) => toHex(parseColor(value));
  const tokens = (appearance: Appearance): NativeThemeTokens => {
    const t = palette.modes[appearance];
    return { mark: hex(t.accent[400]), fill: hex(t.accent[500]), onFill: hex(t.accentForeground), page: hex(t.chrome[950]), surface: hex(t.chrome[900]) };
  };
  return { light: tokens("light"), dark: tokens("dark") };
}

export interface PreludeThemePlugin {
  apply(theme: NativeTheme): Promise<void>;
}

export const PreludeTheme = registerPlugin<PreludeThemePlugin>("PreludeTheme");
