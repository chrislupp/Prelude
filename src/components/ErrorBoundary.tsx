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

import { useNativeHomeShelf } from "../hooks/useNativeHomeShelf";
import { createIdentity } from "../utils/identity";
import { Component, useState } from "react";
import type { ErrorInfo, ReactNode } from "react";
import { useLocation, useNavigate } from "react-router";
import { useDiagram } from "../context/DiagramContext";
import { hasFileStorage } from "../utils/desktop";
import { saveDiagramFile } from "../utils/diagramFile";

interface FallbackProps {
  error: Error;
}

/**
 * What stands in for a page that threw while drawing. The diagram lives in
 * context above this, so it survives the crash, and the first thing offered
 * is a way to get it out — a copy, so a diagram the page cannot draw never
 * overwrites the file it came from.
 */
function CrashFallback({ error }: FallbackProps) {
  const navigate = useNavigate();
  const { n2Data, dirty, isTutorial } = useDiagram();
  const canSave = !!n2Data && !isTutorial;
  const [surfaceId] = useState(createIdentity);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const saveCopy = async () => {
    if (!canSave || busy) return;
    setBusy(true); setSaveError(null);
    try {
      const path = await saveDiagramFile(n2Data, null);
      if (path) setSaved(path);
    } catch (err) {
      setSaveError((err as Error).message ?? String(err));
    } finally { setBusy(false); }
  };

  const native = useNativeHomeShelf(true, { surfaceId, appearance: "system", recent: [], recovery: [], loading: false, busy, error: null,
    crash: { message: error.message || String(error), canSave, saved, saveError },
  }, async ({ action }) => {
    if (busy) return { status: "blocked", error: null };
    if (action.kind === "saveCopy") await saveCopy();
    else if (action.kind === "home") navigate("/");
    else if (action.kind === "reload") window.location.reload();
    else return { status: "invalid", error: null };
    return { status: "applied", error: null };
  });
  if (native.active) return null;

  return (
    <div role="alert" className="safe-pt safe-pb flex h-full w-full items-center justify-center bg-chrome-950 p-6">
      <div className="w-full max-w-md rounded-xl bg-chrome-900 p-6 shadow-float">
        <p className="text-sm font-semibold text-chrome-100">Something went wrong</p>
        <p className="mt-1.5 text-xs leading-relaxed text-chrome-400">
          This screen stopped working, but your diagram is still open.
          {dirty && hasFileStorage() && " Its unsaved changes are also kept on disk, and offered back if Prelude closes."}
        </p>
        <pre className="mt-3 max-h-32 overflow-auto rounded-md bg-chrome-950 p-2.5 font-mono text-[11px] leading-snug whitespace-pre-wrap text-error-400">
          {error.message || String(error)}
        </pre>
        {saved && <p className="mt-3 text-xs text-chrome-300">Saved a copy as {saved.split("/").pop()}.</p>}
        {saveError && <p className="mt-3 text-xs text-error-400">The copy could not be saved: {saveError}</p>}
        <div className="touch-roomy mt-5 flex flex-wrap justify-end gap-2">
          <button
            onClick={() => window.location.reload()}
            title="Reload the app; unsaved changes are offered back on the home screen"
            className="rounded-md px-3 py-1.5 text-xs text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100"
          >
            Reload
          </button>
          <button
            onClick={() => navigate("/")}
            title="Go to the home screen, keeping the diagram open"
            className="rounded-md px-3 py-1.5 text-xs text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100"
          >
            Home
          </button>
          {canSave && (
            <button
              onClick={saveCopy}
              title="Save the diagram to a new file"
              className="rounded-md bg-accent-solid px-3 py-1.5 text-xs font-medium text-accent-ink hover:bg-accent-solid-hover"
            >
              Save a Copy…
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

interface ErrorBoundaryProps {
  children: ReactNode;
  /** A change clears the error: leaving the page that threw. */
  resetKey: string;
}

interface ErrorBoundaryState {
  error: Error | null;
}

/**
 * Catches a render error in the routes below so it doesn't blank the window.
 * The error clears when the route changes rather than when a button is
 * pressed: navigation lands in a transition, so clearing it first would draw
 * the page that threw once more on the way out.
 */
class Boundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error("Prelude caught a render error:", error, info.componentStack);
  }

  componentDidUpdate(previous: ErrorBoundaryProps): void {
    if (this.state.error && previous.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  render() {
    if (this.state.error) return <CrashFallback error={this.state.error} />;
    return this.props.children;
  }
}

export default function ErrorBoundary({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  return <Boundary resetKey={pathname}>{children}</Boundary>;
}
