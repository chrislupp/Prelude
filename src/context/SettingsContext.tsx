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

import { createContext, useContext, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import { createSettingsController } from "../application/settings";
import type { SettingsController, SettingsPalette } from "../application/settings";
import type { Palette, PaletteTokens } from "../theme/palette";
import * as desktop from "../utils/desktop";
import { useTheme } from "./ThemeContext";
import { useDiagramStyle } from "./DiagramStyleContext";
import { useUpdates } from "./UpdateContext";
import { useNavigation } from "./NavigationContext";

const SettingsContext = createContext<SettingsController | null>(null);

/**
 * A palette as a settings snapshot carries it. The native Settings screen
 * validates this shape key for key (`preludeSettingsContract.ts` and its Swift
 * twin), so what the React picker alone shows — a description, the field-border
 * step, the hover of a solid fill — stays out of it. `accentForeground` is the
 * ink a solid accent fill carries.
 */
const settingsTones = ({ chrome, accent, solid }: PaletteTokens): SettingsPalette["modes"]["light"] => ({
  chrome: { 950: chrome[950], 900: chrome[900], 800: chrome[800], 700: chrome[700], 600: chrome[600], 400: chrome[400], 300: chrome[300], 200: chrome[200], 100: chrome[100] },
  accent: { 600: accent[600], 500: accent[500], 400: accent[400], 300: accent[300] },
  accentForeground: solid.ink,
});
const settingsPaletteCache = new WeakMap<Palette[], SettingsPalette[]>();
export function settingsPalettes(palettes: Palette[]): SettingsPalette[] {
  let mapped = settingsPaletteCache.get(palettes);
  if (!mapped) {
    mapped = palettes.map(({ id, label, modes }) => ({ id, label, modes: { light: settingsTones(modes.light), dark: settingsTones(modes.dark) } }));
    settingsPaletteCache.set(palettes, mapped);
  }
  return mapped;
}

/** Mount inside Theme/DiagramStyle/Update/Navigation providers, outside Routes.
 * This adapter owns no feature rules: contexts keep their persistence authority. */
export function SettingsProvider({ children }: { children: ReactNode }) {
  const theme = useTheme(), style = useDiagramStyle(), updates = useUpdates(), navigation = useNavigation();
  const latest = useRef({ theme, style, updates });
  latest.current = { theme, style, updates };
  const [controller] = useState(() => createSettingsController({
    theme: {
      getCurrent: () => latest.current.theme.getCurrent(),
      get palettes() { return settingsPalettes(latest.current.theme.palettes); },
      setAppearanceMode: (mode) => latest.current.theme.setAppearanceMode(mode),
      setPaletteId: (id) => latest.current.theme.setPaletteId(id),
    },
    style: {
      getCurrent: () => latest.current.style.getCurrent(), fieldRevision: (path) => latest.current.style.fieldRevision(path),
      applyTemplate: (id) => latest.current.style.applyTemplate(id), updateStyle: (patch) => latest.current.style.updateStyle(patch),
      updateBoundary: (patch) => latest.current.style.updateBoundary(patch), resetToBase: () => latest.current.style.resetToBase(),
      saveAsTemplate: (name, isCurrent) => latest.current.style.saveAsTemplate(name, isCurrent), deleteTemplate: (id, isCurrent) => latest.current.style.deleteTemplate(id, isCurrent),
    },
    updates: {
      getCurrent: () => latest.current.updates.getCurrent?.() ?? { state: latest.current.updates.state, settings: latest.current.updates.settings, supported: latest.current.updates.supported }, updateSettings: (patch) => latest.current.updates.updateSettings(patch),
      check: () => latest.current.updates.check(), download: () => latest.current.updates.download(),
      install: () => latest.current.updates.install(), openReleasePage: () => latest.current.updates.openReleasePage(),
    }, host: desktop, navigation,
  }));
  useLayoutEffect(() => controller.connect(), [controller]);
  useLayoutEffect(() => controller.refresh(), [controller, theme, style, updates]);
  return <SettingsContext.Provider value={controller}>{children}</SettingsContext.Provider>;
}
export function useSettingsController(): SettingsController {
  const controller = useContext(SettingsContext);
  if (!controller) throw new Error("useSettingsController must be used within SettingsProvider");
  return controller;
}
export function useSettingsSnapshot() {
  const controller = useSettingsController();
  return useSyncExternalStore(controller.subscribe, controller.getSnapshot);
}
/** Compatibility until the parent registers the root provider; never nests it. */
export function SettingsProviderFallback({ children }: { children: ReactNode }) {
  const controller = useContext(SettingsContext);
  return controller ? <>{children}</> : <SettingsProvider>{children}</SettingsProvider>;
}
