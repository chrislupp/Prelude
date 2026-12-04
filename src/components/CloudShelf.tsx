// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useCallback, useEffect, useState } from "react";
import RecentFiles from "./RecentFiles";
import { decodeCloudPath, deleteCloudDiagram, listCloudDiagrams } from "../utils/cloudDocuments";
import { CloudError, cloudStore } from "../utils/desktop";
import type { CloudProviderId } from "../utils/desktop";

type ShelfState =
  | { status: "loading" }
  | { status: "ready"; paths: string[] }
  | { status: "signedOut" }
  | { status: "unavailable"; detail?: string }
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
 * Every state the account can be in has its own face here, because each one
 * asks something different of the user: nothing (loading), a sign-in, a trip
 * to Settings, or a retry.
 */
export default function CloudShelf({ provider, onOpen, onDeleted }: CloudShelfProps) {
  const store = cloudStore(provider);
  const [state, setState] = useState<ShelfState>({ status: "loading" });
  const [signingIn, setSigningIn] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);

  const load = useCallback(async () => {
    setState({ status: "loading" });
    try {
      const account = await store.account();
      if (account.status === "signedOut") return setState({ status: "signedOut" });
      if (account.status === "unavailable") return setState({ status: "unavailable", detail: account.detail });
      setState({ status: "ready", paths: await listCloudDiagrams(provider) });
    } catch (error) {
      if (error instanceof CloudError && error.code === "signedOut") return setState({ status: "signedOut" });
      setState({ status: "error", message: (error as Error).message });
    }
  }, [provider, store]);

  useEffect(() => {
    void load();
  }, [load]);

  const signIn = async () => {
    setSigningIn(true);
    try {
      const account = await store.signIn();
      if (account.status === "signedIn") await load();
    } catch (error) {
      setState({ status: "error", message: (error as Error).message });
    } finally {
      setSigningIn(false);
    }
  };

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

  return (
    <section className="rise-in mt-10" style={{ animationDelay: "200ms" }} data-testid={`cloud-shelf-${provider}`}>
      <p className="mb-4 font-mono text-[10px] uppercase tracking-[0.2em] text-chrome-400">{store.label}</p>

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

      {state.status === "signedOut" &&
        (store.accountManagement === "app"
          ? note(
              <>
                <p className="flex-1">Sign in to see the diagrams you keep in {store.label}.</p>
                <button
                  onClick={() => void signIn()}
                  disabled={signingIn}
                  title={`Sign in to ${store.label}`}
                  className="shrink-0 rounded-md bg-accent-solid px-3 py-1.5 text-sm font-medium text-accent-ink hover:bg-accent-solid-hover disabled:opacity-50"
                  data-testid="cloud-shelf-sign-in"
                >
                  {signingIn ? "Signing In…" : "Sign In"}
                </button>
              </>,
            )
          : note(<p data-testid="cloud-shelf-system-signed-out">Sign in to {store.label} in Settings to keep diagrams there.</p>))}

      {state.status === "unavailable" &&
        note(<p data-testid="cloud-shelf-unavailable">{state.detail ?? `${store.label} is not available right now.`}</p>)}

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
