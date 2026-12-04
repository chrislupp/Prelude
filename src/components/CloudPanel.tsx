// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useEffect, useState } from "react";
import { cloudProviders, cloudStore, unconfiguredCloudProviders } from "../utils/desktop";
import { CLOUD_PROVIDER_LABELS } from "../../electron/cloudTypes";
import type { CloudAccount, CloudProviderId } from "../utils/desktop";

/** One provider's account: where it stands, and the way in or out where the app owns it. */
function CloudAccountRow({ provider }: { provider: CloudProviderId }) {
  const store = cloudStore(provider);
  const [account, setAccount] = useState<CloudAccount | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    store
      .account()
      .then((value) => alive && setAccount(value))
      .catch((err: Error) => alive && setError(err.message));
    return () => {
      alive = false;
    };
  }, [store]);

  const act = async (work: () => Promise<CloudAccount>) => {
    setBusy(true);
    setError(null);
    try {
      setAccount(await work());
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const status =
    account === null
      ? "…"
      : account.status === "signedIn"
        ? "Signed in"
        : account.status === "signedOut"
          ? store.accountManagement === "app"
            ? "Signed out"
            : "Signed out — sign in to iCloud in the Settings app"
          : (account.detail ?? "Unavailable");

  return (
    <div className="flex items-center gap-4 rounded-lg border border-chrome-700 px-4 py-3" data-testid={`cloud-account-${provider}`}>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-chrome-100">{store.label}</p>
        <p className="text-xs text-chrome-400" data-testid={`cloud-account-status-${provider}`}>
          {status}
        </p>
        {error && <p className="mt-1 text-xs text-error-400">{error}</p>}
      </div>
      {store.accountManagement === "app" && account?.status === "signedIn" && (
        <button
          onClick={() => void act(async () => (await store.signOut(), { status: "signedOut" }))}
          disabled={busy}
          title={`Sign out of ${store.label} on this computer`}
          className="rounded-md bg-chrome-800 px-3 py-1.5 text-sm text-chrome-200 hover:bg-chrome-700 hover:text-chrome-100 disabled:opacity-50"
          data-testid={`cloud-sign-out-${provider}`}
        >
          Sign Out
        </button>
      )}
      {store.accountManagement === "app" && account?.status === "signedOut" && (
        <button
          onClick={() => void act(() => store.signIn())}
          disabled={busy}
          title={`Sign in to ${store.label}`}
          className="rounded-md bg-accent-solid px-3 py-1.5 text-sm font-medium text-accent-ink hover:bg-accent-solid-hover disabled:opacity-50"
          data-testid={`cloud-sign-in-${provider}`}
        >
          {busy ? "Signing In…" : "Sign In"}
        </button>
      )}
    </div>
  );
}

/**
 * A cloud this build cannot reach. Said plainly, so a build made without
 * credentials reads as unconfigured rather than as missing the feature.
 */
function UnconfiguredCloudRow({ provider }: { provider: CloudProviderId }) {
  return (
    <div className="rounded-lg border border-chrome-700 px-4 py-3" data-testid={`cloud-unconfigured-${provider}`}>
      <p className="text-sm font-medium text-chrome-100">{CLOUD_PROVIDER_LABELS[provider]}</p>
      <p className="text-xs text-chrome-400">
        Not available in this build of Prelude, which was made without a CloudKit API token.
      </p>
    </div>
  );
}

/** The cloud accounts diagrams can be saved to. Only listed where there is one. */
export default function CloudPanel() {
  return (
    <div className="max-w-2xl">
      <p className="mb-3 font-mono text-[10px] uppercase tracking-[0.2em] text-chrome-400">Cloud</p>
      <div className="flex flex-col gap-2.5">
        {cloudProviders().map((provider) => (
          <CloudAccountRow key={provider} provider={provider} />
        ))}
        {unconfiguredCloudProviders().map((provider) => (
          <UnconfiguredCloudRow key={provider} provider={provider} />
        ))}
      </div>
    </div>
  );
}
