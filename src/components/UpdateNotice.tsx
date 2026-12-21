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

import { useEffect } from "react";
import { useUpdates } from "../context/UpdateContext";
import { useDiagram } from "../context/DiagramContext";
import { formatBytes } from "../utils/formatBytes";

const TRANSIENT_STATUSES = ["up-to-date", "unavailable", "error"];
const TRANSIENT_DISMISS_MS = 4000;

/**
 * Non-blocking update notice.
 *
 * Sits at z-40, below the z-50 modal backdrops, so it never covers a dialog and
 * never traps focus — that is what keeps it non-blocking.
 */
export default function UpdateNotice() {
  const { state, visible, download, install, dismiss } = useUpdates();
  const { dirty } = useDiagram();

  const isTransient = TRANSIENT_STATUSES.includes(state.status);

  useEffect(() => {
    if (!visible || !isTransient) return;
    const timer = setTimeout(dismiss, TRANSIENT_DISMISS_MS);
    return () => clearTimeout(timer);
  }, [visible, isTransient, dismiss, state.status]);

  if (!visible) return null;

  const handleInstall = () => {
    // quitAndInstall() closes windows and only then fires before-quit, so the
    // editor's own unsaved-changes guard never runs. Ask here instead.
    if (dirty && !window.confirm("You have unsaved changes. Restart and install anyway?")) return;
    void install();
  };

  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      data-testid="update-notice"
      className="safe-b safe-r fixed right-4 bottom-4 z-40 w-96 rounded-xl bg-chrome-900 p-4 shadow-float"
    >
      <button
        onClick={dismiss}
        aria-label="Dismiss update notice"
        title="Hide this notice"
        data-testid="update-dismiss-btn"
        className="absolute top-2 right-2 rounded px-1.5 text-chrome-400 hover:bg-chrome-800 hover:text-chrome-100"
      >
        ×
      </button>

      {state.status === "available" && (
        <>
          <p className="pr-6 text-sm font-medium text-chrome-100">Prelude {state.availableVersion} is available</p>
          {/*
            Release notes are plain text: the main process already stripped the
            HTML GitHub returns. Never switch this to dangerouslySetInnerHTML.
          */}
          {state.releaseNotes && (
            <pre className="mt-3 max-h-40 overflow-y-auto whitespace-pre-wrap font-mono text-xs text-chrome-300">
              {state.releaseNotes}
            </pre>
          )}
          <div className="mt-3 flex gap-2">
            <button
              onClick={() => void download()}
              title={`Download Prelude ${state.availableVersion}`}
              data-testid="update-download-btn"
              className="rounded-md bg-accent-solid px-3 py-1.5 text-sm font-medium text-accent-ink hover:bg-accent-solid-hover"
            >
              Download
            </button>
            <button
              onClick={dismiss}
              title="Hide this until the next update"
              className="rounded-md bg-chrome-800 px-3 py-1.5 text-sm text-chrome-200 hover:bg-chrome-700 hover:text-chrome-100"
            >
              Not now
            </button>
          </div>
        </>
      )}

      {state.status === "downloading" && (
        <>
          <p className="pr-6 text-sm font-medium text-chrome-100">Downloading Prelude {state.availableVersion}…</p>
          <div
            role="progressbar"
            aria-valuenow={state.percent}
            aria-valuemin={0}
            aria-valuemax={100}
            data-testid="update-progress"
            className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-chrome-800"
          >
            <div className="h-full rounded-full bg-accent-500 transition-[width]" style={{ width: `${state.percent}%` }} />
          </div>
          <p className="mt-2 font-mono text-xs text-chrome-400">
            {state.percent}% · {formatBytes(state.transferred)} of {formatBytes(state.total)}
          </p>
        </>
      )}

      {state.status === "downloaded" && (
        <>
          <p className="pr-6 text-sm font-medium text-chrome-100">Prelude {state.availableVersion} is ready to install</p>
          <div className="mt-3 flex gap-2">
            <button
              onClick={handleInstall}
              title="Restart Prelude to install the update"
              data-testid="update-restart-btn"
              className="rounded-md bg-accent-solid px-3 py-1.5 text-sm font-medium text-accent-ink hover:bg-accent-solid-hover"
            >
              Restart Now
            </button>
            <button
              onClick={dismiss}
              title="Hide this and install when you quit"
              className="rounded-md bg-chrome-800 px-3 py-1.5 text-sm text-chrome-200 hover:bg-chrome-700 hover:text-chrome-100"
            >
              Later (installs when you quit)
            </button>
          </div>
        </>
      )}

      {state.status === "checking" && <p className="pr-6 text-sm text-chrome-200">Checking for updates…</p>}

      {isTransient && <p className="pr-6 text-sm text-chrome-200">{state.message}</p>}
    </div>
  );
}
