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

import { useState } from "react";
import type { ReactNode } from "react";
import { useCloudAccounts } from "../hooks/useCloudAccounts";
import { signInToCloud, signOutOfCloud } from "../utils/cloudAccounts";
import { cloudProviders, cloudStore, unconfiguredCloudProviders } from "../utils/desktop";
import { forgetCloudRecents } from "../utils/diagramFile";
import { CLOUD_PROVIDER_LABELS } from "../../electron/cloudTypes";
import type { CloudAccount, CloudProviderId } from "../utils/desktop";

function CloudGlyph() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="h-5 w-5 shrink-0 text-chrome-300"
    >
      <path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z" />
    </svg>
  );
}

function AccountRow({
  provider,
  name,
  status,
  action,
  note,
  error,
}: {
  provider: CloudProviderId;
  name: string;
  status: string;
  action?: ReactNode;
  note?: string;
  error?: string | null;
}) {
  return (
    <div data-testid={`cloud-account-${provider}`}>
      <div className="flex min-h-14 items-center gap-3.5 border-y border-chrome-700 py-3">
        <CloudGlyph />
        <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 gap-y-1">
          <p className="text-sm font-semibold text-chrome-100">{name}</p>
          <p role="status" className="text-xs text-chrome-400" data-testid={`cloud-account-status-${provider}`}>
            {status}
          </p>
        </div>
        {action}
      </div>
      {error && (
        <p role="alert" className="mt-3 text-xs text-error-400" data-testid={`cloud-account-error-${provider}`}>
          {error}
        </p>
      )}
      {note && (
        <p className="mt-3 max-w-xl text-xs leading-relaxed text-chrome-400" data-testid={`cloud-account-note-${provider}`}>
          {note}
        </p>
      )}
    </div>
  );
}

/**
 * An account Prelude signs in to itself: the desktop app, through Apple's
 * sign-in page in a window of its own. This row is the only place in the app
 * that offers to.
 *
 * The button is an ordinary one that says Sign In, the app's primary button.
 * A sign-in under way is left in Apple's window, by closing it; the row only
 * says that it is waiting.
 */
function AppAccountRow({ provider, account }: { provider: CloudProviderId; account: CloudAccount | undefined }) {
  const store = cloudStore(provider);
  const [busy, setBusy] = useState<"signIn" | "signOut" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const act = async (kind: "signIn" | "signOut", work: () => Promise<unknown>) => {
    setBusy(kind);
    setError(null);
    try {
      await work();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const signOut = () =>
    act("signOut", async () => {
      await signOutOfCloud(provider);
      await forgetCloudRecents(provider);
    });

  const signedIn = account?.status === "signedIn";
  const status =
    busy === "signIn"
      ? "Waiting for you to sign in…"
      : account === undefined
        ? "Checking…"
        : signedIn
          ? "Signed in"
          : account.status === "signedOut"
            ? "Not signed in"
            : (account.detail ?? "Not available right now");

  return (
    <AccountRow
      provider={provider}
      name={store.label}
      status={status}
      error={error}
      action={
        signedIn ? (
          <button
            onClick={() => void signOut()}
            disabled={busy !== null}
            title={`Sign out on this computer and keep your diagrams in ${store.label}`}
            className="shrink-0 rounded-md bg-chrome-800 px-3 py-1.5 text-sm text-chrome-200 hover:bg-chrome-700 hover:text-chrome-100 disabled:opacity-50"
            data-testid={`cloud-sign-out-${provider}`}
          >
            Sign Out
          </button>
        ) : account?.status === "signedOut" ? (
          <button
            onClick={() => void act("signIn", () => signInToCloud(provider))}
            disabled={busy !== null}
            title={`Sign in to ${store.label} with your Apple Account, on Apple’s sign-in page`}
            className="shrink-0 rounded-md bg-accent-solid px-3 py-1.5 text-sm font-medium text-accent-ink hover:bg-accent-solid-hover disabled:opacity-50"
            data-testid={`cloud-sign-in-${provider}`}
          >
            Sign In
          </button>
        ) : undefined
      }
    />
  );
}

/**
 * The device's own account: iPadOS, where iCloud is signed in to and out of
 * in the Settings app. There is nothing to press here, and no sign-out to
 * offer for an account the system holds — only where it stands, and where to
 * go to change it.
 */
function SystemAccountRow({ provider, account }: { provider: CloudProviderId; account: CloudAccount | undefined }) {
  const { label } = cloudStore(provider);
  const signedIn = account?.status === "signedIn";
  return (
    <AccountRow
      provider={provider}
      name={label}
      status={
        account === undefined
          ? "Checking…"
          : signedIn
            ? "On"
            : account.status === "signedOut"
              ? "Not signed in"
              : (account.detail ?? "Not available right now")
      }
      note={
        signedIn
          ? `Prelude uses the Apple Account this device is signed in to. Diagrams you save to ${label} open on every device signed in to the same account.`
          : `To keep diagrams in ${label} and open them on your other devices, sign in to your Apple Account in the Settings app.`
      }
    />
  );
}

/**
 * A cloud this build cannot reach. Said plainly, so a build made without
 * credentials reads as unconfigured rather than as missing the feature.
 */
function UnconfiguredCloudRow({ provider }: { provider: CloudProviderId }) {
  return (
    <div data-testid={`cloud-unconfigured-${provider}`}>
      <AccountRow
        provider={provider}
        name={CLOUD_PROVIDER_LABELS[provider]}
        status="Not set up"
      />
    </div>
  );
}

/**
 * The cloud accounts diagrams can be saved to, and the one place an account
 * is connected. Home, Recent, and the save sheet follow what is decided here.
 */
export default function CloudPanel() {
  const accounts = useCloudAccounts();
  return (
    <div className="max-w-2xl">
      <p className="mb-3 label-section text-chrome-400">Cloud</p>
      <div className="flex flex-col gap-8">
        {cloudProviders().map((provider) =>
          cloudStore(provider).accountManagement === "app" ? (
            <AppAccountRow key={provider} provider={provider} account={accounts[provider]} />
          ) : (
            <SystemAccountRow key={provider} provider={provider} account={accounts[provider]} />
          ),
        )}
        {unconfiguredCloudProviders().map((provider) => (
          <UnconfiguredCloudRow key={provider} provider={provider} />
        ))}
      </div>
    </div>
  );
}
