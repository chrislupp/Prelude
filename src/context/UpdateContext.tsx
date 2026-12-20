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

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import * as desktop from "../utils/desktop";
import type { UpdateSettings, UpdateState } from "../utils/desktop";

const DISMISSED_KEY = "prelude-update-dismissed";

const DEFAULT_SETTINGS: UpdateSettings = { autoCheck: true, allowPrerelease: false };

/** Used until main answers, and permanently when running outside Electron. */
function inertState(status: UpdateState["status"]): UpdateState {
  return {
    status,
    currentVersion: "",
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

function loadDismissedVersion(): string | null {
  try {
    return localStorage.getItem(DISMISSED_KEY);
  } catch {
    return null;
  }
}

export interface UpdateContextValue {
  getCurrent?: () => { state: UpdateState; settings: UpdateSettings; supported: boolean };
  state: UpdateState;
  settings: UpdateSettings;
  supported: boolean;
  /** Whether the on-screen notice should render right now. */
  visible: boolean;
  check: () => Promise<void>;
  download: () => Promise<void>;
  install: () => Promise<void>;
  dismiss: () => void;
  updateSettings: (patch: Partial<UpdateSettings>) => Promise<void>;
  openReleasePage: () => Promise<void>;
}

const UpdateContext = createContext<UpdateContextValue | undefined>(undefined);

export function UpdateProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<UpdateState>(() => inertState(desktop.canAutoUpdate() ? "idle" : "unsupported"));
  const [settings, setSettings] = useState<UpdateSettings>(DEFAULT_SETTINGS);
  const [dismissedVersion, setDismissedVersion] = useState<string | null>(loadDismissedVersion);

  const current = useRef({ state, settings });
  const confirmedSettings = useRef(settings);
  const settingsRevision = useRef(0);
  const hasConfirmedSettingsWrite = useRef(false);
  const pendingSettingsWrites = useRef(0);
  const stateRevision = useRef(0);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const getCurrent = useCallback(() => ({ ...current.current, supported: desktop.canAutoUpdate() && current.current.state.status !== "unsupported" }), []);

  useEffect(() => {
    // Outside Electron there is no bridge to talk to; stay inert.
    if (!desktop.canAutoUpdate()) return;

    let alive = true;
    void Promise.all([desktop.getUpdateState(), desktop.getUpdateSettings()])
      .then(([nextState, nextSettings]) => {
        if (!alive) return;
        if (stateRevision.current === 0) { current.current.state = nextState; setState(nextState); }
        // Hydration remains the rollback baseline until a write succeeds.
        // Pending optimistic edits must not hide that baseline or be replaced by it.
        if (!hasConfirmedSettingsWrite.current) {
          confirmedSettings.current = nextSettings;
          if (pendingSettingsWrites.current === 0) {
            current.current.settings = nextSettings;
            setSettings(nextSettings);
          }
        }
      })
      .catch(() => {
        // Bridge unavailable — leave the inert state in place.
      });

    const unsubscribe = desktop.onUpdateState((next) => {
      if (alive) { stateRevision.current++; current.current.state = next; setState(next); }
    });

    return () => {
      alive = false;
      unsubscribe();
    };
  }, []);

  const check = useCallback(async () => {
    if (desktop.canAutoUpdate()) await desktop.checkForUpdates();
  }, []);

  const download = useCallback(async () => {
    if (desktop.canAutoUpdate()) await desktop.downloadUpdate();
  }, []);

  const install = useCallback(async () => {
    if (desktop.canAutoUpdate()) await desktop.installUpdate();
  }, []);

  const openReleasePage = useCallback(async () => {
    if (desktop.canAutoUpdate()) await desktop.openReleasePage();
  }, []);

  const updateSettings = useCallback(async (patch: Partial<UpdateSettings>) => {
    if (!desktop.canAutoUpdate()) return;
    const revision = ++settingsRevision.current;
    pendingSettingsWrites.current++;
    const previous = current.current.settings;
    const optimistic = { ...previous, ...patch };
    current.current.settings = optimistic;
    setSettings(optimistic);
    const pending = queue.current.catch(() => {}).then(() => desktop.setUpdateSettings(patch));
    queue.current = pending;
    try {
      const next = await pending;
      hasConfirmedSettingsWrite.current = true;
      confirmedSettings.current = next;
      if (settingsRevision.current === revision) { current.current.settings = next; setSettings(next); }
    } catch (error) {
      if (settingsRevision.current === revision) { current.current.settings = confirmedSettings.current; setSettings(confirmedSettings.current); }
      throw error;
    } finally {
      pendingSettingsWrites.current--;
    }
  }, []);

  const dismiss = useCallback(() => {
    const version = state.availableVersion ?? "";
    setDismissedVersion(version);
    try {
      localStorage.setItem(DISMISSED_KEY, version);
    } catch {
      // localStorage unavailable — the notice stays dismissed for this session
    }
  }, [state.availableVersion]);

  const supported = desktop.canAutoUpdate() && state.status !== "unsupported";

  // The single place the "automatic checks fail silently" rule is enforced:
  // unavailable/error only ever surface for a check the user asked for.
  const visible = useMemo(() => {
    if (!supported) return false;
    if (state.status === "available" || state.status === "downloading" || state.status === "downloaded") {
      return state.availableVersion !== dismissedVersion;
    }
    if (state.trigger !== "manual") return false;
    return ["checking", "up-to-date", "unavailable", "error"].includes(state.status);
  }, [supported, state.status, state.availableVersion, state.trigger, dismissedVersion]);

  const value = useMemo<UpdateContextValue>(
    () => ({ getCurrent, state, settings, supported, visible, check, download, install, dismiss, updateSettings, openReleasePage }),
    [state, settings, supported, visible, check, download, install, dismiss, updateSettings, openReleasePage],
  );

  return <UpdateContext.Provider value={value}>{children}</UpdateContext.Provider>;
}

export function useUpdates(): UpdateContextValue {
  const ctx = useContext(UpdateContext);
  if (!ctx) throw new Error("useUpdates must be used within an UpdateProvider");
  return ctx;
}
