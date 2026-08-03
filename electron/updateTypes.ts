// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

// Shared main <-> preload <-> renderer contract for the auto-updater.
// Types only: preload bundles this module, so it must have no runtime imports.

export type UpdateStatus =
  | "idle"
  | "checking"
  | "available"
  | "downloading"
  | "downloaded"
  | "up-to-date"
  | "unavailable"
  | "error"
  | "unsupported";

export type UpdateTrigger = "auto" | "manual";

export interface UpdateState {
  status: UpdateStatus;
  currentVersion: string;
  availableVersion: string | null;
  releaseName: string | null;
  /** Plain text. HTML is already stripped in the main process. */
  releaseNotes: string | null;
  releaseDate: string | null;
  /** 0..100 */
  percent: number;
  transferred: number;
  total: number;
  bytesPerSecond: number;
  /** User-facing copy. Never a raw stack or URL. */
  message: string | null;
  trigger: UpdateTrigger | null;
  checkedAt: number | null;
}

export interface UpdateSettings {
  autoCheck: boolean;
  allowPrerelease: boolean;
}

export const DEFAULT_UPDATE_SETTINGS: UpdateSettings = {
  autoCheck: true,
  allowPrerelease: false,
};

export function createInitialUpdateState(currentVersion: string, status: UpdateStatus = "idle"): UpdateState {
  return {
    status,
    currentVersion,
    availableVersion: null,
    releaseName: null,
    releaseNotes: null,
    releaseDate: null,
    percent: 0,
    transferred: 0,
    total: 0,
    bytesPerSecond: 0,
    message: null,
    trigger: null,
    checkedAt: null,
  };
}
