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

import { useSettingsController, useSettingsSnapshot } from "../context/SettingsContext";
import { formatBytes } from "../utils/formatBytes";

export default function UpdatesPanel() {
  const controller = useSettingsController();
  const { state, preferences: settings, supported, version, busy, error } = useSettingsSnapshot().updates;
  const check = () => controller.dispatch({ kind: "check-updates" });
  const download = () => controller.dispatch({ kind: "download-update" });
  const install = () => controller.dispatch({ kind: "install-update" });
  const openReleasePage = () => controller.dispatch({ kind: "open-releases" });
  return (
    <div className="max-w-2xl">
      <p className="mb-3 label-section text-chrome-400">Updates</p>

      <p className="text-sm text-chrome-200" data-testid="update-current-version">
        Prelude {version || "—"}
      </p>

      <div className="mt-5 flex flex-col gap-2.5">
        <label className="flex cursor-pointer items-center gap-2 text-sm text-chrome-200">
          <input
            type="checkbox"
            checked={settings.autoCheck}
            disabled={!supported || busy}
            onChange={(e) => void controller.dispatch({ kind: "set-update-preference", preference: "autoCheck", value: e.target.checked })}
            data-testid="update-auto-check"
            className="h-3.5 w-3.5 shrink-0 accent-accent-solid"
          />
          Automatically check for updates
        </label>

        <label className="flex cursor-pointer items-center gap-2 text-sm text-chrome-200">
          <input
            type="checkbox"
            checked={settings.allowPrerelease}
            disabled={!supported || busy}
            onChange={(e) => void controller.dispatch({ kind: "set-update-preference", preference: "allowPrerelease", value: e.target.checked })}
            data-testid="update-allow-prerelease"
            className="h-3.5 w-3.5 shrink-0 accent-accent-solid"
          />
          Include prerelease versions (may be unstable)
        </label>
      </div>

      {error && <p role="alert" className="mt-3 text-xs text-error-400">{error.message}</p>}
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
