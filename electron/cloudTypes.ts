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

// Shared main <-> preload <-> renderer contract for cloud storage.
// Preload bundles this module, so it must have no runtime imports.

/** A cloud a host can save diagrams to. OneDrive joins this list later. */
export type CloudProviderId = "icloud";

export const CLOUD_PROVIDERS: readonly CloudProviderId[] = ["icloud"];

/** What each provider is called in the UI. */
export const CLOUD_PROVIDER_LABELS: Record<CloudProviderId, string> = { icloud: "iCloud" };

export function isCloudProviderId(value: unknown): value is CloudProviderId {
  return CLOUD_PROVIDERS.includes(value as CloudProviderId);
}

/**
 * Whether the provider can be used right now.
 *
 * - `signedIn` — reads and writes will reach the user's own storage.
 * - `signedOut` — they won't until the user signs in. Where the app manages
 *   the account, `signIn` asks; where the system does, only Settings can.
 * - `unavailable` — signing in would not help either: iCloud is restricted on
 *   this device, or its status could not be determined. `detail` says which.
 */
export interface CloudAccount {
  status: "signedIn" | "signedOut" | "unavailable";
  detail?: string;
}

/** A diagram stored in the cloud, without its contents. */
export interface CloudDocumentInfo {
  /** The provider's identifier for it. Stable across renames. */
  id: string;
  name: string;
  /** Milliseconds since the epoch. */
  modified: number;
  /**
   * The server's version of the record. Handed back on write so a save that
   * would overwrite a change made on another device is refused, not applied.
   */
  changeTag: string;
}

export interface CloudDocument extends CloudDocumentInfo {
  content: string;
}

export interface CloudWriteRequest {
  /** Absent to create a new document. */
  id?: string;
  name: string;
  content: string;
  /** The version this write replaces. Absent to overwrite unconditionally. */
  changeTag?: string;
}

/**
 * Why a cloud operation failed, in terms the UI can act on.
 *
 * - `signedOut` — the session ended or never existed; offer sign-in.
 * - `conflict` — the document changed elsewhere since it was read.
 * - `tooLarge` — the diagram exceeds what a single record can hold.
 * - `notConfigured` — this build was made without cloud credentials.
 * - `failed` — anything else: the network, the service, a malformed reply.
 */
export type CloudErrorCode = "signedOut" | "conflict" | "tooLarge" | "notConfigured" | "failed";

const CLOUD_ERROR_CODES: readonly CloudErrorCode[] = ["signedOut", "conflict", "tooLarge", "notConfigured", "failed"];

export function isCloudErrorCode(value: unknown): value is CloudErrorCode {
  return CLOUD_ERROR_CODES.includes(value as CloudErrorCode);
}

/**
 * What crosses IPC. Electron flattens a thrown error into a message string,
 * which would lose the code the renderer branches on, so failures travel as
 * values and the renderer bridge turns them back into errors.
 */
export type CloudResult<T> = { ok: true; value: T } | { ok: false; code: CloudErrorCode; message: string };

/**
 * A single CloudKit record holds at most 1 MB, and the diagram shares it with
 * its name and the record's own metadata.
 */
export const MAX_CLOUD_DOCUMENT_BYTES = 900 * 1024;

/** The launch argument through which the main process names the clouds it can reach. */
export const CLOUD_PROVIDERS_ARG = "--prelude-cloud-providers=";

/**
 * The launch argument naming the clouds this host could reach but this build
 * has no credentials for, so Settings can say why they are missing.
 */
export const CLOUD_UNCONFIGURED_ARG = "--prelude-cloud-unconfigured=";

/** Reads providers back out of the renderer's argv; unknown names are dropped. */
export function parseCloudProviders(argv: readonly string[], prefix = CLOUD_PROVIDERS_ARG): CloudProviderId[] {
  const value = argv.find((arg) => arg.startsWith(prefix))?.slice(prefix.length);
  if (!value) return [];
  return value.split(",").filter(isCloudProviderId);
}
