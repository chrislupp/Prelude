// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import type { ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { ThemeProvider } from "./ThemeContext";
import { DiagramStyleProvider } from "./DiagramStyleContext";
import { UpdateProvider } from "./UpdateContext";
import { NavigationProvider } from "./NavigationContext";
import { SettingsProvider } from "./SettingsContext";

export function SettingsTestProviders({ children }: { children: ReactNode }) {
  return <MemoryRouter initialEntries={["/settings"]}><NavigationProvider><ThemeProvider><DiagramStyleProvider><UpdateProvider><SettingsProvider>
    {children}
  </SettingsProvider></UpdateProvider></DiagramStyleProvider></ThemeProvider></NavigationProvider></MemoryRouter>;
}
