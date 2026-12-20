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

import { MAX_CLOUD_DOCUMENT_BYTES } from "./cloudTypes";
import type { CloudAccount, CloudDocument, CloudDocumentInfo, CloudErrorCode, CloudWriteRequest } from "./cloudTypes";

/**
 * A client for CloudKit Web Services, the REST face of the same container the
 * iPadOS app reaches through the CloudKit framework. Diagrams saved from either
 * side are the same records.
 *
 * This module holds every decision and no Electron: the fetch and the session
 * store are handed in, so it runs under test exactly as it runs in the app.
 *
 * Diagrams are `Diagram` records in a custom `Diagrams` zone of the user's
 * private database. A custom zone rather than the default one because it can be
 * listed whole through `records/changes`, which needs no queryable index — so
 * there is no index to forget to deploy before the list comes back empty.
 */

export interface CloudKitConfig {
  containerId: string;
  apiToken: string;
  environment: "development" | "production";
}

/**
 * Where the web auth token lives between requests. The token is single-use:
 * every response carries its replacement, and the one just sent stops working.
 */
export interface SessionStore {
  get(): Promise<string | null>;
  set(token: string | null): Promise<void>;
}

export type FetchLike = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => Promise<{
  ok: boolean;
  status: number;
  headers: { get(name: string): string | null };
  json(): Promise<unknown>;
}>;

export class CloudKitError extends Error {
  constructor(
    readonly code: CloudErrorCode,
    message: string,
    /** Where to send the user to sign in, when the service supplied one. */
    readonly signInURL?: string,
    /** The service's own code, for the few cases decided here rather than shown. */
    readonly serverErrorCode?: string,
  ) {
    super(message);
    this.name = "CloudKitError";
  }
}

const SERVICE = "https://api.apple-cloudkit.com";
export const RECORD_TYPE = "Diagram";
export const ZONE_NAME = "Diagrams";

/** CloudJS reads the rotated token from the first of these, then the second. */
const SESSION_HEADERS = ["x-apple-cloudkit-web-auth-token", "x-apple-cloudkit-session"];

/** Each listing page asks for this many; the service caps it at 200. */
const PAGE_SIZE = 200;

interface ServerError {
  serverErrorCode?: string;
  reason?: string;
  redirectURL?: string;
}

interface ServerRecord extends ServerError {
  recordName?: string;
  recordChangeTag?: string;
  deleted?: boolean;
  fields?: Record<string, { value?: unknown }>;
  modified?: { timestamp?: number };
}

/**
 * `AUTHENTICATION_REQUIRED` always means the user must sign in.
 * `AUTHENTICATION_FAILED` is ambiguous: with a session sent, the session is
 * what failed; without one, it is the API token — a broken build, which no
 * amount of signing in will fix, so it is reported as it is.
 */
function errorCodeFor(serverErrorCode: string | undefined, sentSession: boolean): CloudErrorCode {
  switch (serverErrorCode) {
    case "AUTHENTICATION_REQUIRED":
      return "signedOut";
    case "AUTHENTICATION_FAILED":
      return sentSession ? "signedOut" : "failed";
    case "CONFLICT":
      return "conflict";
    case "LIMIT_EXCEEDED":
      return "tooLarge";
    default:
      return "failed";
  }
}

function toError(error: ServerError, fallback: string, sentSession = true): CloudKitError {
  const code = errorCodeFor(error.serverErrorCode, sentSession);
  const message =
    code === "conflict"
      ? "This diagram was changed on another device since it was opened."
      : code === "signedOut"
        ? "You are signed out of iCloud."
        : error.reason || error.serverErrorCode || fallback;
  return new CloudKitError(code, message, error.redirectURL, error.serverErrorCode);
}

function stringField(record: ServerRecord, key: string): string | null {
  const value = record.fields?.[key]?.value;
  return typeof value === "string" ? value : null;
}

/** Null for a record that is not a usable diagram: deleted, or missing a field. */
function toInfo(record: ServerRecord): CloudDocumentInfo | null {
  if (record.deleted || typeof record.recordName !== "string" || typeof record.recordChangeTag !== "string") return null;
  const name = stringField(record, "name");
  if (name === null) return null;
  return {
    id: record.recordName,
    name,
    modified: typeof record.modified?.timestamp === "number" ? record.modified.timestamp : 0,
    changeTag: record.recordChangeTag,
  };
}

/** Record names are generated here, so anything else arriving as one is refused. */
export function isRecordName(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9-]{1,64}$/.test(value);
}

export function createCloudKitClient(
  config: CloudKitConfig,
  session: SessionStore,
  fetchImpl: FetchLike,
  newRecordName: () => string = () => crypto.randomUUID(),
) {
  const base = `${SERVICE}/database/1/${encodeURIComponent(config.containerId)}/${config.environment}`;

  // A token is good for one round trip, so two requests in flight would both
  // send it and the second would fail. Every request waits for the last.
  let queue: Promise<unknown> = Promise.resolve();
  const serialized = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => {});
    return next;
  };

  /** One request, with the token sent, its replacement kept, and errors typed. */
  const send = async (path: string, body?: unknown): Promise<Record<string, unknown>> => {
    const token = await session.get();
    let url = `${base}/${path}?ckAPIToken=${encodeURIComponent(config.apiToken)}`;
    // encodeURIComponent escapes +, / and = exactly as the service asks.
    if (token) url += `&ckWebAuthToken=${encodeURIComponent(token)}`;

    let response: Awaited<ReturnType<FetchLike>>;
    try {
      response = await fetchImpl(
        url,
        body === undefined
          ? { method: "GET" }
          : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) },
      );
    } catch (error) {
      throw new CloudKitError("failed", `iCloud could not be reached: ${(error as Error).message}`);
    }

    const rotated = SESSION_HEADERS.map((name) => response.headers.get(name)).find((value) => value);
    if (token && rotated) await session.set(rotated);

    let payload: Record<string, unknown> = {};
    try {
      const parsed = await response.json();
      if (parsed && typeof parsed === "object") payload = parsed as Record<string, unknown>;
    } catch {
      // A body that is not JSON is judged on the status alone.
    }

    if (!response.ok || typeof payload["serverErrorCode"] === "string") {
      const error = toError(payload as ServerError, `iCloud returned HTTP ${response.status}`, token !== null);
      // The service has forgotten this session; keeping it would only fail again.
      if (error.code === "signedOut") await session.set(null);
      throw error;
    }
    return payload;
  };

  const records = (payload: Record<string, unknown>): ServerRecord[] =>
    Array.isArray(payload["records"]) ? (payload["records"] as ServerRecord[]) : [];

  const createZone = () =>
    send("private/zones/modify", {
      operations: [{ operationType: "create", zone: { zoneID: { zoneName: ZONE_NAME } } }],
    });

  /**
   * Runs an operation against the diagrams zone, creating the zone on first
   * use. A zone that does not exist yet is the normal state of a new account,
   * not an error to show.
   */
  const inZone = async <T>(work: () => Promise<T>): Promise<T> => {
    try {
      return await work();
    } catch (error) {
      if (!(error instanceof CloudKitError) || error.serverErrorCode !== "ZONE_NOT_FOUND") throw error;
      await createZone();
      return work();
    }
  };

  const zoneID = { zoneName: ZONE_NAME };

  return {
    /**
     * Whether a session is held. Answered locally rather than by asking the
     * service: a stale session is found out by the next real request, which
     * reports `signedOut` and clears it.
     */
    account: async (): Promise<CloudAccount> =>
      (await session.get()) ? { status: "signedIn" } : { status: "signedOut" },

    /**
     * The page Apple serves to sign in on. The service hands it out in answer
     * to a request made without a session, which is the only way to get it.
     */
    signInURL: () =>
      serialized(async () => {
        await session.set(null);
        try {
          await send("public/users/current");
        } catch (error) {
          if (error instanceof CloudKitError && error.signInURL) return error.signInURL;
          throw error;
        }
        throw new CloudKitError("failed", "iCloud did not offer a way to sign in.");
      }),

    /** Adopts the token sign-in produced, and proves it with one request. */
    completeSignIn: (token: string) =>
      serialized(async (): Promise<CloudAccount> => {
        await session.set(token);
        await send("public/users/current");
        return { status: "signedIn" };
      }),

    signOut: () => serialized(() => session.set(null)),

    list: () =>
      serialized(() =>
        inZone(async () => {
          const found: CloudDocumentInfo[] = [];
          let syncToken: string | undefined;
          for (;;) {
            const payload = await send("private/records/changes", {
              zoneID,
              resultsLimit: PAGE_SIZE,
              desiredKeys: ["name"],
              ...(syncToken ? { syncToken } : {}),
            });
            for (const record of records(payload)) {
              const info = toInfo(record);
              if (info) found.push(info);
            }
            syncToken = typeof payload["syncToken"] === "string" ? payload["syncToken"] : undefined;
            if (payload["moreComing"] !== true || !syncToken) break;
          }
          return found.sort((a, b) => b.modified - a.modified);
        }),
      ),

    /** Null when no such diagram exists — deleted elsewhere, most likely. */
    read: (id: string) =>
      serialized(() =>
        inZone(async (): Promise<CloudDocument | null> => {
          const [record] = records(await send("private/records/lookup", { zoneID, records: [{ recordName: id }] }));
          if (!record || record.serverErrorCode === "NOT_FOUND") return null;
          if (record.serverErrorCode) throw toError(record, "The diagram could not be read.");
          const info = toInfo(record);
          const content = stringField(record, "content");
          if (!info || content === null) return null;
          return { ...info, content };
        }),
      ),

    write: (request: CloudWriteRequest) =>
      serialized(() =>
        inZone(async (): Promise<CloudDocumentInfo> => {
          if (new TextEncoder().encode(request.content).byteLength > MAX_CLOUD_DOCUMENT_BYTES) {
            throw new CloudKitError("tooLarge", "This diagram is too large to save to iCloud.");
          }
          const recordName = request.id ?? newRecordName();
          const operationType = !request.id ? "create" : request.changeTag ? "update" : "forceUpdate";
          const payload = await send("private/records/modify", {
            zoneID,
            operations: [
              {
                operationType,
                record: {
                  recordName,
                  recordType: RECORD_TYPE,
                  ...(operationType === "update" ? { recordChangeTag: request.changeTag } : {}),
                  fields: { name: { value: request.name }, content: { value: request.content } },
                },
              },
            ],
          });
          const [record] = records(payload);
          if (record?.serverErrorCode) throw toError(record, "The diagram could not be saved.");
          const info = record && toInfo(record);
          if (!info) throw new CloudKitError("failed", "iCloud did not confirm the save.");
          return info;
        }),
      ),

    /**
     * Deletes a diagram. With `changeTag`, a diagram changed elsewhere since
     * that version was seen is refused as a conflict, not deleted. One that is
     * already gone counts as deleted.
     */
    remove: (id: string, changeTag?: string) =>
      serialized(() =>
        inZone(async (): Promise<void> => {
          const payload = await send("private/records/modify", {
            zoneID,
            operations: [
              {
                operationType: changeTag ? "delete" : "forceDelete",
                record: { recordName: id, ...(changeTag ? { recordChangeTag: changeTag } : {}) },
              },
            ],
          });
          const [record] = records(payload);
          if (record?.serverErrorCode && record.serverErrorCode !== "NOT_FOUND") {
            throw toError(record, "The diagram could not be deleted.");
          }
        }),
      ),
  };
}

export type CloudKitClient = ReturnType<typeof createCloudKitClient>;
