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
