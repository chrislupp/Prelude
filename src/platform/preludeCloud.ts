// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { registerPlugin } from "@capacitor/core";
import { CLOUD_PROVIDER_LABELS, isCloudErrorCode } from "../../electron/cloudTypes";
import type { CloudAccount, CloudDocument, CloudDocumentInfo, CloudWriteRequest } from "../../electron/cloudTypes";
import { CloudError } from "./types";
import type { CloudStore } from "./types";

/**
 * iCloud through the CloudKit framework, using the account the device is
 * signed in to. Same container, zone, and record type as the desktop app's
 * CloudKit Web Services client, so the two see the same diagrams.
 *
 * Failures reject with the `CloudErrorCode` as the call's `code`.
 */
export interface PreludeCloudPlugin {
  account(): Promise<CloudAccount>;
  list(): Promise<{ documents: CloudDocumentInfo[] }>;
  read(options: { id: string }): Promise<{ document?: CloudDocument }>;
  write(options: CloudWriteRequest): Promise<CloudDocumentInfo>;
  remove(options: { id: string; changeTag?: string }): Promise<void>;
}

export const PreludeCloud = registerPlugin<PreludeCloudPlugin>("PreludeCloud");

/** Restores the code a rejected plugin call carries, so callers can branch on it. */
async function typed<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (error) {
    const { code, message } = error as { code?: unknown; message?: string };
    throw new CloudError(isCloudErrorCode(code) ? code : "failed", message ?? String(error));
  }
}

export function createCapacitorCloudStore(): CloudStore {
  return {
    label: CLOUD_PROVIDER_LABELS.icloud,
    // The device's Apple Account: there is nothing to sign in to here.
    accountManagement: "system",
    account: () => typed(() => PreludeCloud.account()),
    signIn: () => typed(() => PreludeCloud.account()),
    signOut: () => Promise.reject(new CloudError("failed", "Sign out of iCloud in Settings.")),
    list: () => typed(async () => (await PreludeCloud.list()).documents),
    read: (id) => typed(async () => (await PreludeCloud.read({ id })).document ?? null),
    write: (request) => typed(() => PreludeCloud.write(request)),
    remove: (id, changeTag) => typed(() => PreludeCloud.remove(changeTag ? { id, changeTag } : { id })),
  };
}
