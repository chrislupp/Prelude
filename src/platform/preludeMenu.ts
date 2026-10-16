// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { registerPlugin } from "@capacitor/core";
import type { PluginListenerHandle } from "@capacitor/core";
import type { MenuState, NativeMenuGroup } from "./types";

/**
 * The iPadOS menu bar. The renderer describes the menu and which of its
 * commands apply right now; the native side draws it, and sends back the id
 * of whatever is chosen from it or reached by its key equivalent.
 */
export interface PreludeMenuPlugin {
  setMenu(options: { menu: NativeMenuGroup[] }): Promise<void>;
  setState(options: MenuState): Promise<void>;
  addListener(event: "command", listener: (event: { id: string }) => void): Promise<PluginListenerHandle>;
}

export const PreludeMenu = registerPlugin<PreludeMenuPlugin>("PreludeMenu");
