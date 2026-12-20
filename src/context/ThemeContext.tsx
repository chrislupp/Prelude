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

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { applyNativeTheme } from "../utils/desktop";
import { nativeTheme } from "../platform/preludeTheme";
import {
  BUILT_IN_PALETTES,
  DEFAULT_PALETTE_ID,
  findPalette,
  inkCssVariables,
  paletteCssVariables,
} from "../theme/palette";
import type { Appearance, Palette, PaletteTokens } from "../theme/palette";
import { setDarkCanvasChrome } from "../utils/diagramStyle";

/**
 * The resolved appearance. It stays a binary even though the user can now ask
 * for "system", because the diagram renderer keys off it — `N2Data.isDarkMode`
 * and the canvas backgrounds in `diagramStyle` are indexed by exactly these
 * two values, and every palette has to answer to one of them.
 */
export type Theme = Appearance;

/** What the user chose. "system" resolves to a `Theme` on every media change. */
export type AppearanceMode = Theme | "system";

const THEME_STORAGE_KEY = "prelude-theme";
const LABELS_KEY = "prelude-toolbar-labels";
const PALETTE_STORAGE_KEY = "prelude-palette";

const DARK_QUERY = "(prefers-color-scheme: dark)";

export interface ThemeContextValue {
  getCurrent: () => { appearanceMode: AppearanceMode; theme: Theme; paletteId: string };
  /** The appearance in force right now, with "system" already resolved. */
  theme: Theme;
  /** Pins an appearance. Equivalent to `setAppearanceMode` with a non-system value. */
  setTheme: (theme: Theme) => void;
  appearanceMode: AppearanceMode;
  setAppearanceMode: (mode: AppearanceMode) => void;
  palette: Palette;
  /**
   * The active palette's half for the current appearance. Canvas painting
   * happens in D3, outside the reach of a utility class, so it reads the same
   * token values Tailwind is compiling rather than a parallel set of literals.
   */
  tokens: PaletteTokens;
  setPaletteId: (id: string) => void;
  /** Every palette the picker can offer, default first. */
  palettes: Palette[];
  toolbarLabels: boolean;
  setToolbarLabels: (enabled: boolean) => void;
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStored(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // localStorage unavailable (e.g. restricted webview) — the choice still
    // applies for the session, it just won't survive a relaunch.
  }
}

export function loadStoredAppearanceMode(): AppearanceMode {
  const stored = readStored(THEME_STORAGE_KEY);
  return stored === "light" || stored === "system" ? stored : "dark";
}

export function loadStoredPaletteId(): string {
  return findPalette(readStored(PALETTE_STORAGE_KEY)).id;
}

/**
 * Reports the OS preference, or dark where the host cannot say. Older webviews
 * and jsdom have no `matchMedia`; dark is the app's own default, so an
 * unanswerable query lands on the same appearance as a fresh install.
 */
export function prefersDarkAppearance(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return true;
  return window.matchMedia(DARK_QUERY).matches;
}

function resolveAppearance(mode: AppearanceMode, systemPrefersDark: boolean): Theme {
  if (mode !== "system") return mode;
  return systemPrefersDark ? "dark" : "light";
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [toolbarLabels, setToolbarLabels] = useState(() => readStored(LABELS_KEY) === "true");
  useEffect(() => writeStored(LABELS_KEY, String(toolbarLabels)), [toolbarLabels]);
  const [appearanceMode, setAppearanceModeState] = useState<AppearanceMode>(loadStoredAppearanceMode);
  const [paletteId, setPaletteIdState] = useState<string>(loadStoredPaletteId);
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(prefersDarkAppearance);

  // Only worth listening while the user is actually following the system.
  useEffect(() => {
    if (appearanceMode !== "system") return;
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const query = window.matchMedia(DARK_QUERY);
    setSystemPrefersDark(query.matches);
    const onChange = (event: MediaQueryListEvent) => setSystemPrefersDark(event.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, [appearanceMode]);

  const theme = resolveAppearance(appearanceMode, systemPrefersDark);
  const palette = useMemo(() => findPalette(paletteId), [paletteId]);

  // Set during render, like the diagram style, so the module holds the ramp
  // before any child effect draws a diagram with it.
  useMemo(() => {
    const { chrome } = palette.modes.dark;
    setDarkCanvasChrome({
      plate: chrome[700],
      band: chrome[600],
      couplingFill: chrome[900],
      couplingStroke: chrome[200],
      process: chrome[100],
    });
  }, [palette]);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("light", theme === "light");
    root.dataset.palette = palette.id;
    // Inline properties outrank the `@theme` and `html.light` blocks in
    // index.css, which stay as the pre-hydration default.
    for (const [name, value] of Object.entries(paletteCssVariables(palette.modes[theme]))) {
      root.style.setProperty(name, value);
    }
    for (const [name, value] of Object.entries(inkCssVariables(palette))) {
      root.style.setProperty(name, value);
    }
  }, [palette, theme]);

  useEffect(() => {
    writeStored(THEME_STORAGE_KEY, appearanceMode);
  }, [appearanceMode]);

  useEffect(() => {
    writeStored(PALETTE_STORAGE_KEY, paletteId);
  }, [paletteId]);

  // A native shell draws its own controls; they take the theme from here, both
  // appearances at once so a light/dark switch needs no second message.
  useEffect(() => {
    void applyNativeTheme(nativeTheme(palette)).catch(() => {});
  }, [palette]);

  const current = useRef({ appearanceMode, theme, paletteId });
  current.current = { appearanceMode, theme, paletteId };
  const getCurrent = useCallback(() => current.current, []);
  const setAppearanceMode = useCallback((mode: AppearanceMode) => {
    const prefersDark = prefersDarkAppearance();
    current.current = { ...current.current, appearanceMode: mode, theme: resolveAppearance(mode, prefersDark) };
    if (mode === "system") setSystemPrefersDark(prefersDark);
    setAppearanceModeState(mode);
  }, []);
  const setTheme = setAppearanceMode;
  const setPaletteId = useCallback(
    (id: string) => {
      const next = findPalette(id).id;
      current.current = { ...current.current, paletteId: next };
      setPaletteIdState(next);
    },
    [],
  );

  const value = useMemo(
    () => ({
      getCurrent,
      theme,
      setTheme,
      appearanceMode,
      setAppearanceMode,
      palette,
      tokens: palette.modes[theme],
      setPaletteId,
      palettes: BUILT_IN_PALETTES,
      toolbarLabels, setToolbarLabels,
    }),
    [theme, setTheme, appearanceMode, setAppearanceMode, palette, setPaletteId, toolbarLabels],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/** The theme in force, or null outside a provider — for leaf components that only read the appearance. */
export function useOptionalTheme(): ThemeContextValue | null {
  return useContext(ThemeContext) ?? null;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used within a ThemeProvider");
  return ctx;
}

export { DEFAULT_PALETTE_ID };
