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

import { CLOUD_PROVIDERS } from "../../electron/cloudTypes";
import { CloudError, cloudProviders, cloudStore } from "./desktop";
import type { CloudAccount, CloudProviderId } from "./desktop";

/**
 * Whether each cloud is connected, known in one place.
 *
 * A cloud is connected in Settings and nowhere else. Every other screen only
 * reads the answer from here: Home lists a cloud's diagrams, Recent shows the
 * ones kept there, and the save sheet offers it, while it is connected and not
 * otherwise. None of them asks the user to sign in.
 *
 * A provider with no entry has not answered yet, and is treated as not
 * connected: nothing is drawn for a cloud until it is known to be there.
 */
export type CloudAccounts = Readonly<Partial<Record<CloudProviderId, CloudAccount>>>;

let accounts: CloudAccounts = {};
const listeners = new Set<() => void>();

function publish(provider: CloudProviderId, account: CloudAccount): CloudAccount {
  const current = accounts[provider];
  if (current?.status !== account.status || current.detail !== account.detail) {
    accounts = { ...accounts, [provider]: account };
    for (const listener of [...listeners]) listener();
  }
  return account;
}

export function cloudAccounts(): CloudAccounts {
  return accounts;
}

export function subscribeCloudAccounts(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function isCloudConnected(provider: CloudProviderId): boolean {
  return accounts[provider]?.status === "signedIn";
}

/**
 * The clouds that can be read and written right now, in the order to offer
 * them. Read off the answers alone: only a cloud this host reaches is ever
 * asked, so only such a cloud has one.
 */
export function connectedCloudProviders(from: CloudAccounts = accounts): CloudProviderId[] {
  return CLOUD_PROVIDERS.filter((provider) => from[provider]?.status === "signedIn");
}

/**
 * Asks the host where the account stands. An account that cannot even be
 * asked about is unavailable, with the reason as its detail.
 */
export async function refreshCloudAccount(provider: CloudProviderId): Promise<CloudAccount> {
  try {
    return publish(provider, await cloudStore(provider).account());
  } catch (error) {
    return publish(provider, { status: "unavailable", detail: (error as Error).message });
  }
}

export async function refreshCloudAccounts(): Promise<void> {
  await Promise.all(cloudProviders().map(refreshCloudAccount));
}

/**
 * Signs in, which only Settings does. Resolves to where the account stands
 * afterwards: still signed out when the sign-in window was closed. Rejects
 * when signing in itself failed.
 */
export async function signInToCloud(provider: CloudProviderId): Promise<CloudAccount> {
  return publish(provider, await cloudStore(provider).signIn());
}

export async function signOutOfCloud(provider: CloudProviderId): Promise<void> {
  await cloudStore(provider).signOut();
  publish(provider, { status: "signedOut" });
}

/**
 * Runs a cloud operation, and records the account as signed out when the
 * operation finds that it is — a session that lapsed, or an account signed out
 * of the device. The error still reaches the caller, saying where to sign in
 * again, since nothing outside Settings offers to.
 */
export async function withCloudAccount<T>(provider: CloudProviderId, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (!(error instanceof CloudError) || error.code !== "signedOut") throw error;
    publish(provider, { status: "signedOut" });
    const store = cloudStore(provider);
    // A system account's own message already names the Settings app.
    if (store.accountManagement !== "app") throw error;
    throw new CloudError("signedOut", `You’re signed out of ${store.label}. Sign in again under Settings › Cloud.`);
  }
}

/** For tests: forget every answer. */
export function resetCloudAccounts(): void {
  accounts = {};
}
