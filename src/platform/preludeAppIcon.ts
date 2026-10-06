// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { registerPlugin } from "@capacitor/core";

/**
 * The Home Screen icon, switched between the light tile and the dark one. The
 * system keeps the choice itself, so the renderer stores nothing: it asks.
 *
 * Answers arrive as plain strings from native code, which is why the bridge
 * parses them rather than trusting the type below.
 */
export interface PreludeAppIconPlugin {
  getAppIcon(): Promise<{ icon: string }>;
  setAppIcon(options: { icon: string }): Promise<{ icon: string }>;
}

export const PreludeAppIcon = registerPlugin<PreludeAppIconPlugin>("PreludeAppIcon");
