// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { registerPlugin } from "@capacitor/core";
import type { PluginListenerHandle } from "@capacitor/core";

/** The native side reports the edge it got from UIKit, `left`, `right`, or `none`. */
interface NativeLayout {
  edge: string;
  top: number;
  /** Absent from a native shell built before it was reported. */
  bottom?: number;
  /** Likewise absent from an older shell. */
  statusItems?: { x: number; y: number; width: number; height: number }[];
}

/** iPhone Duo's vertical bar, as `PreludeViewController` reads it from UIKit. */
export interface PreludeBarsPlugin {
  getLayout(): Promise<NativeLayout>;
  addListener(event: "layout", listener: (layout: NativeLayout) => void): Promise<PluginListenerHandle>;
}

export const PreludeBars = registerPlugin<PreludeBarsPlugin>("PreludeBars");
