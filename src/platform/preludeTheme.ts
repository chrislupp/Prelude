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

import { registerPlugin } from "@capacitor/core";
import { parseColor, toHex } from "../theme/oklch";
import type { Appearance, Palette } from "../theme/palette";

/** One appearance of the theme, as the native controls draw it. Every value is `#rrggbb`. */
export interface NativeThemeTokens {
  /** Selected symbols, checkmarks and text in the accent: the palette's accent 400. */
  mark: string;
  /** The primary action's fill: the palette's solid accent, the same key the web controls fill with. */
  fill: string;
  /** Text and symbols on that fill: the solid accent's ink, held to 4.5:1 against it in every palette. */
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
    return { mark: hex(t.accent[400]), fill: hex(t.solid.fill), onFill: hex(t.solid.ink), page: hex(t.chrome[950]), surface: hex(t.chrome[900]) };
  };
  return { light: tokens("light"), dark: tokens("dark") };
}

export interface PreludeThemePlugin {
  apply(theme: NativeTheme): Promise<void>;
}

export const PreludeTheme = registerPlugin<PreludeThemePlugin>("PreludeTheme");
