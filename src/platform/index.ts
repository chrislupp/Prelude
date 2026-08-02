// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { createElectronBridge } from "./electronBridge";
import { createWebBridge } from "./webBridge";
import type { PlatformBridge } from "./types";

export * from "./types";

let cached: PlatformBridge | null = null;

function detect(): PlatformBridge {
  const api = typeof window !== "undefined" ? window.electronAPI : undefined;
  return api ? createElectronBridge(api) : createWebBridge();
}

/** The bridge for the host this renderer is running in. Resolved once. */
export function getPlatform(): PlatformBridge {
  if (!cached) cached = detect();
  return cached;
}

/** Test seam: forces the next getPlatform() to re-detect the host. */
export function resetPlatform(): void {
  cached = null;
}
