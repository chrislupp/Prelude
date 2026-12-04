// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useEffect, useState } from "react";
import { useUpdates } from "../context/UpdateContext";
import { formatBytes } from "../utils/formatBytes";
import * as desktop from "../utils/desktop";

export default function UpdatesPanel() {
  const { state, settings, supported, check, download, install, updateSettings, openReleasePage } = useUpdates();
  const [version, setVersion] = useState<string>(state.currentVersion);

  useEffect(() => {
    // Version reporting is not an update capability; every host answers, even
    // if only with "". Fall back to whatever the update state carried.
    let alive = true;
    void desktop
      .getAppVersion()
      .then((value) => {
        if (alive) setVersion(value);
      })
      .catch(() => {
        // Fall back to whatever the update state reported.
      });
    return () => {
      alive = false;
    };
  }, []);

  const busy = state.status === "checking" || state.status === "downloading";

  return (
    <div className="max-w-2xl">
      <p className="mb-3 font-mono text-[10px] uppercase tracking-[0.2em] text-chrome-400">Updates</p>

      <p className="text-sm text-chrome-200" data-testid="update-current-version">
        Prelude {version || "—"}
      </p>

      <div className="mt-5 flex flex-col gap-2.5">
        <label className="flex cursor-pointer items-center gap-2 text-sm text-chrome-200">
          <input
            type="checkbox"
            checked={settings.autoCheck}
            disabled={!supported}
            onChange={(e) => void updateSettings({ autoCheck: e.target.checked })}
            data-testid="update-auto-check"
            className="h-3.5 w-3.5 shrink-0 accent-accent-500"
          />
          Automatically check for updates
        </label>

        <label className="flex cursor-pointer items-center gap-2 text-sm text-chrome-200">
          <input
            type="checkbox"
            checked={settings.allowPrerelease}
            disabled={!supported}
            onChange={(e) => void updateSettings({ allowPrerelease: e.target.checked })}
            data-testid="update-allow-prerelease"
            className="h-3.5 w-3.5 shrink-0 accent-accent-500"
          />
          Include prerelease versions
        </label>
        <p className="ml-5.5 text-xs text-chrome-400">Prereleases are early builds and may be unstable.</p>
      </div>

      {supported ? (
        <>
          <div className="mt-5 flex gap-2">
            <button
              onClick={() => void check()}
              disabled={busy}
              title="Look for a newer version of Prelude"
              data-testid="update-check-btn"
              className="rounded-md bg-chrome-800 px-3 py-1.5 text-sm text-chrome-200 hover:bg-chrome-700 hover:text-chrome-100 disabled:opacity-50"
            >
              Check now
            </button>
            {state.status === "available" && (
              <button
                onClick={() => void download()}
                title={`Download Prelude ${state.availableVersion}`}
                data-testid="update-panel-download-btn"
                className="rounded-md bg-accent-solid px-3 py-1.5 text-sm font-medium text-accent-ink hover:bg-accent-solid-hover"
              >
                Download {state.availableVersion}
              </button>
            )}
            {state.status === "downloaded" && (
              <button
                onClick={() => void install()}
                title="Restart Prelude to install the update"
                data-testid="update-panel-restart-btn"
                className="rounded-md bg-accent-solid px-3 py-1.5 text-sm font-medium text-accent-ink hover:bg-accent-solid-hover"
              >
                Restart Now
              </button>
            )}
          </div>

          {state.status === "downloading" && (
            <p className="mt-3 font-mono text-xs text-chrome-400">
              {state.percent}% · {formatBytes(state.transferred)} of {formatBytes(state.total)}
            </p>
          )}

          <p role="status" aria-live="polite" className="mt-3 text-xs text-chrome-400" data-testid="update-status">
            {state.status === "checking" && "Checking for updates…"}
            {state.status === "available" && `Prelude ${state.availableVersion} is available.`}
            {state.status === "downloaded" && `Prelude ${state.availableVersion} is ready to install.`}
            {(state.status === "up-to-date" || state.status === "unavailable" || state.status === "error") &&
              state.message}
          </p>
        </>
      ) : (
        <div className="mt-4">
          <p className="text-xs text-chrome-400" data-testid="update-unsupported">
            {state.message ?? "Automatic updates aren't available for this installation."}
          </p>
          <button
            onClick={() => void openReleasePage()}
            title="Open the Prelude releases page"
            data-testid="update-releases-btn"
            className="mt-3 rounded-md bg-chrome-800 px-3 py-1.5 text-sm text-chrome-200 hover:bg-chrome-700 hover:text-chrome-100"
          >
            View releases
          </button>
        </div>
      )}
    </div>
  );
}
