// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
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

  useEffect(() => {
    // Outside Electron there is no bridge to talk to; stay inert.
    if (!desktop.canAutoUpdate()) return;

    let alive = true;
    void Promise.all([desktop.getUpdateState(), desktop.getUpdateSettings()])
      .then(([nextState, nextSettings]) => {
        if (!alive) return;
        setState(nextState);
        setSettings(nextSettings);
      })
      .catch(() => {
        // Bridge unavailable — leave the inert state in place.
      });

    const unsubscribe = desktop.onUpdateState((next) => {
      if (alive) setState(next);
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
    const next = await desktop.setUpdateSettings(patch);
    setSettings(next);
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
    () => ({ state, settings, supported, visible, check, download, install, dismiss, updateSettings, openReleasePage }),
    [state, settings, supported, visible, check, download, install, dismiss, updateSettings, openReleasePage],
  );

  return <UpdateContext.Provider value={value}>{children}</UpdateContext.Provider>;
}

export function useUpdates(): UpdateContextValue {
  const ctx = useContext(UpdateContext);
  if (!ctx) throw new Error("useUpdates must be used within an UpdateProvider");
  return ctx;
}
