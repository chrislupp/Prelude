// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { createContext, useContext, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import { createSettingsController } from "../application/settings";
import type { SettingsController } from "../application/settings";
import * as desktop from "../utils/desktop";
import { useTheme } from "./ThemeContext";
import { useDiagramStyle } from "./DiagramStyleContext";
import { useUpdates } from "./UpdateContext";
import { useNavigation } from "./NavigationContext";

const SettingsContext = createContext<SettingsController | null>(null);
/** Mount inside Theme/DiagramStyle/Update/Navigation providers, outside Routes.
 * This adapter owns no feature rules: contexts keep their persistence authority. */
export function SettingsProvider({ children }: { children: ReactNode }) {
  const theme = useTheme(), style = useDiagramStyle(), updates = useUpdates(), navigation = useNavigation();
  const latest = useRef({ theme, style, updates });
  latest.current = { theme, style, updates };
  const [controller] = useState(() => createSettingsController({
    theme: {
      getCurrent: () => latest.current.theme.getCurrent(),
      get palettes() { return latest.current.theme.palettes; },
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
