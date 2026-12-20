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

import { useCallback, useEffect, useState } from "react";
import RecentFiles from "./RecentFiles";
import { decodeCloudPath, deleteCloudDiagram, listCloudDiagrams } from "../utils/cloudDocuments";
import { CloudError, cloudStore } from "../utils/desktop";
import type { CloudProviderId } from "../utils/desktop";

type ShelfState =
  | { status: "loading" }
  | { status: "ready"; paths: string[] }
  | { status: "signedOut" }
  | { status: "error"; message: string };

interface CloudShelfProps {
  provider: CloudProviderId;
  onOpen: (path: string) => void;
  /** Told once a diagram is gone, so other lists can drop it too. */
  onDeleted?: (path: string) => void;
}

/**
 * The diagrams saved in one cloud, drawn as the same tiles as Recent so a
 * diagram looks the same wherever it is listed.
 *
 * Home draws a shelf only for a cloud that is connected, so there is no face
 * here for an account that is signed out: connecting happens in Settings. A
 * session that turns out to have lapsed while listing draws nothing, and by
 * then the account is recorded as signed out and Home takes the shelf away.
 */
export default function CloudShelf({ provider, onOpen, onDeleted }: CloudShelfProps) {
  const store = cloudStore(provider);
  const [state, setState] = useState<ShelfState>({ status: "loading" });
  const [deleting, setDeleting] = useState<string | null>(null);

  const load = useCallback(async () => {
    setState({ status: "loading" });
    try {
      setState({ status: "ready", paths: await listCloudDiagrams(provider) });
    } catch (error) {
      if (error instanceof CloudError && error.code === "signedOut") return setState({ status: "signedOut" });
      setState({ status: "error", message: (error as Error).message });
    }
  }, [provider]);

  useEffect(() => {
    void load();
  }, [load]);

  /**
   * Deleting from a cloud reaches every device signed in to it, and there is
   * no undo, so it is asked first, naming the diagram. A refusal — changed
   * elsewhere, or the network — reloads the shelf behind the message, since
   * the list it was chosen from is the thing that is out of date.
   */
  const remove = async (path: string) => {
    const name = decodeCloudPath(path)?.name ?? path;
    if (!window.confirm(`Delete “${name}” from ${store.label}? It will be removed from every device signed in to ${store.label}. This can’t be undone.`)) return;
    setDeleting(path);
    try {
      await deleteCloudDiagram(path);
      setState((current) =>
        current.status === "ready" ? { status: "ready", paths: current.paths.filter((p) => p !== path) } : current,
      );
      onDeleted?.(path);
    } catch (error) {
      window.alert((error as Error).message);
      await load();
    } finally {
      setDeleting(null);
    }
  };

  const note = (children: React.ReactNode) => (
    <div className="flex max-w-lg items-center gap-4 rounded-xl border border-dashed border-chrome-700 px-5 py-4 text-sm text-chrome-300">
      {children}
    </div>
  );

  if (state.status === "signedOut") return null;

  return (
    <section className="rise-in mt-10" data-testid={`cloud-shelf-${provider}`}>
      <h2 className="mb-4 title-display text-xl text-chrome-100">{store.label}</h2>

      {state.status === "loading" && (
        <div className="h-16 max-w-lg animate-pulse rounded-xl bg-chrome-800/40" data-testid="cloud-shelf-loading" />
      )}

      {state.status === "ready" &&
        (state.paths.length > 0 ? (
          <RecentFiles
            paths={state.paths}
            onOpen={onOpen}
            onDelete={(path) => void remove(path)}
            deleteTitle={(name) => `Delete “${name}” from ${store.label}`}
            deleting={deleting}
          />
        ) : (
          note(<p data-testid="cloud-shelf-empty">No diagrams in {store.label} yet.</p>)
        ))}

      {state.status === "error" &&
        note(
          <>
            <p className="flex-1" data-testid="cloud-shelf-error">
              {state.message}
            </p>
            <button
              onClick={() => void load()}
              title={`Try reaching ${store.label} again`}
              className="shrink-0 rounded-md border border-chrome-700 px-3 py-1.5 text-sm text-chrome-200 hover:bg-chrome-800"
              data-testid="cloud-shelf-retry"
            >
              Retry
            </button>
          </>,
        )}
    </section>
  );
}
