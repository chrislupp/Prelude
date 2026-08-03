// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import type { ElectronAPI } from "../../electron/preload";

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}

export {};
