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
