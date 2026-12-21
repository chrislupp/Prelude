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

import { describe, it, expect, vi } from "vitest";
import { CloudKitError, createCloudKitClient, isRecordName } from "./cloudkit";
import type { FetchLike, SessionStore } from "./cloudkit";
import { MAX_CLOUD_DOCUMENT_BYTES } from "./cloudTypes";

const config = { containerId: "iCloud.com.clupp.prelude", apiToken: "api+token", environment: "development" as const };

function memorySession(initial: string | null = null): SessionStore & { token: string | null } {
  const store = {
    token: initial,
    get: async () => store.token,
    set: async (token: string | null) => {
      store.token = token;
    },
  };
  return store;
}

interface Reply {
  status?: number;
  body?: unknown;
  session?: string;
}

/** A fetch that answers from a script, one reply per call, and records what it was asked. */
function scriptedFetch(...replies: Reply[]) {
  const calls: { url: string; body: unknown }[] = [];
  const fetch: FetchLike = vi.fn(async (url, init) => {
    calls.push({ url, body: init?.body ? JSON.parse(init.body) : undefined });
    const reply = replies.shift() ?? { body: {} };
    const status = reply.status ?? 200;
    return {
      ok: status >= 200 && status < 300,
      status,
      headers: { get: (name: string) => (name === "x-apple-cloudkit-web-auth-token" ? (reply.session ?? null) : null) },
      json: async () => reply.body ?? {},
    };
  });
  return { fetch, calls };
}

const record = (overrides: Record<string, unknown> = {}) => ({
  recordName: "rec-1",
  recordChangeTag: "tag-1",
  modified: { timestamp: 1000 },
  fields: { name: { value: "Wing" }, content: { value: "{}" } },
  ...overrides,
});

describe("requests", () => {
  it("sends both tokens URL-encoded and keeps the token each response hands back", async () => {
    const session = memorySession("old+/=");
    const { fetch, calls } = scriptedFetch({ body: { records: [] }, session: "new" });
    await createCloudKitClient(config, session, fetch).list();

    expect(calls[0].url).toBe(
      "https://api.apple-cloudkit.com/database/1/iCloud.com.clupp.prelude/development/private/records/changes" +
        "?ckAPIToken=api%2Btoken&ckWebAuthToken=old%2B%2F%3D",
    );
    expect(session.token).toBe("new");
  });

  // A token is single-use. Two requests sharing one would see the second fail.
  it("never has two requests in flight, so each sends the token the last one returned", async () => {
    const session = memorySession("t0");
    let n = 0;
    const seen: string[] = [];
    const fetch: FetchLike = async (url) => {
      seen.push(new URL(url).searchParams.get("ckWebAuthToken")!);
      await new Promise((r) => setTimeout(r, 5));
      const next = `t${++n}`;
      return { ok: true, status: 200, headers: { get: () => next }, json: async () => ({ records: [] }) };
    };
    const client = createCloudKitClient(config, session, fetch);
    await Promise.all([client.list(), client.list(), client.list()]);
    expect(seen).toEqual(["t0", "t1", "t2"]);
  });

  it("forgets the session when the service no longer accepts it", async () => {
    const session = memorySession("stale");
    const { fetch } = scriptedFetch({ status: 421, body: { serverErrorCode: "AUTHENTICATION_REQUIRED" } });
    await expect(createCloudKitClient(config, session, fetch).list()).rejects.toMatchObject({ code: "signedOut" });
    expect(session.token).toBeNull();
  });

  // What the service actually answers for a wrong API token (checked against
  // api.apple-cloudkit.com). Without a session sent, it is the build that is
  // wrong, and offering sign-in would only fail the same way.
  it("reports a rejected API token as a failure, with the service's reason", async () => {
    const reason = "Authentication failed, please check you have the correct API Token for this container";
    const { fetch } = scriptedFetch({ status: 401, body: { serverErrorCode: "AUTHENTICATION_FAILED", reason } });
    await expect(createCloudKitClient(config, memorySession(), fetch).signInURL()).rejects.toMatchObject({
      code: "failed",
      message: reason,
    });
  });

  it("treats a rejected session as a sign-out", async () => {
    const session = memorySession("bad");
    const { fetch } = scriptedFetch({ status: 401, body: { serverErrorCode: "AUTHENTICATION_FAILED" } });
    await expect(createCloudKitClient(config, session, fetch).list()).rejects.toMatchObject({ code: "signedOut" });
    expect(session.token).toBeNull();
  });

  it("reports an unreachable service as a failure, not a sign-out", async () => {
    const session = memorySession("t");
    const fetch: FetchLike = async () => {
      throw new Error("offline");
    };
    await expect(createCloudKitClient(config, session, fetch).list()).rejects.toMatchObject({ code: "failed" });
    expect(session.token).toBe("t");
  });
});

describe("account and sign-in", () => {
  it("answers from the stored session without a request", async () => {
    const { fetch } = scriptedFetch();
    await expect(createCloudKitClient(config, memorySession(), fetch).account()).resolves.toEqual({ status: "signedOut" });
    await expect(createCloudKitClient(config, memorySession("t"), fetch).account()).resolves.toEqual({ status: "signedIn" });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("gets the sign-in page from the service's refusal of an anonymous request", async () => {
    const session = memorySession("left over");
    const { fetch, calls } = scriptedFetch({
      status: 421,
      body: { serverErrorCode: "AUTHENTICATION_REQUIRED", redirectURL: "https://idmsa.apple.com/signin" },
    });
    await expect(createCloudKitClient(config, session, fetch).signInURL()).resolves.toBe("https://idmsa.apple.com/signin");
    expect(calls[0].url).toContain("/public/users/current?");
    expect(calls[0].url).not.toContain("ckWebAuthToken");
  });

  it("proves the new token with one request and keeps its replacement", async () => {
    const session = memorySession();
    const { fetch } = scriptedFetch({ body: { userRecordName: "_u" }, session: "rotated" });
    await expect(createCloudKitClient(config, session, fetch).completeSignIn("fresh")).resolves.toEqual({
      status: "signedIn",
    });
    expect(session.token).toBe("rotated");
  });
});

describe("documents", () => {
  it("lists every page, newest first, without contents, skipping deleted records", async () => {
    const { fetch, calls } = scriptedFetch(
      { body: { records: [record({ modified: { timestamp: 1 } })], moreComing: true, syncToken: "s1" } },
      {
        body: {
          records: [record({ recordName: "rec-2", modified: { timestamp: 5 } }), { recordName: "gone", deleted: true }],
          moreComing: false,
          syncToken: "s2",
        },
      },
    );
    const list = await createCloudKitClient(config, memorySession("t"), fetch).list();
    expect(list.map((d) => d.id)).toEqual(["rec-2", "rec-1"]);
    expect(calls[0].body).toMatchObject({ zoneID: { zoneName: "Diagrams" }, desiredKeys: ["name"] });
    expect(calls[1].body).toMatchObject({ syncToken: "s1" });
  });

  it("creates the zone the first time it is missing, then carries on", async () => {
    const { fetch, calls } = scriptedFetch(
      { status: 404, body: { serverErrorCode: "ZONE_NOT_FOUND" } },
      { body: { zones: [] } },
      { body: { records: [] } },
    );
    await expect(createCloudKitClient(config, memorySession("t"), fetch).list()).resolves.toEqual([]);
    expect(calls[1].url).toContain("/private/zones/modify?");
  });

  it("reads one document, and answers null for one that is gone", async () => {
    const { fetch } = scriptedFetch(
      { body: { records: [record()] } },
      { body: { records: [{ recordName: "rec-9", serverErrorCode: "NOT_FOUND" }] } },
    );
    const client = createCloudKitClient(config, memorySession("t"), fetch);
    await expect(client.read("rec-1")).resolves.toEqual({
      id: "rec-1",
      name: "Wing",
      modified: 1000,
      changeTag: "tag-1",
      content: "{}",
    });
    await expect(client.read("rec-9")).resolves.toBeNull();
  });

  it("creates a new record under a fresh name", async () => {
    const { fetch, calls } = scriptedFetch({ body: { records: [record({ recordName: "new-id" })] } });
    const info = await createCloudKitClient(config, memorySession("t"), fetch, () => "new-id").write({
      name: "Wing",
      content: "{}",
    });
    expect(info.id).toBe("new-id");
    expect(calls[0].body).toMatchObject({
      operations: [{ operationType: "create", record: { recordName: "new-id", recordType: "Diagram" } }],
    });
  });

  it("updates against the version it read, and reports a conflict when that version is stale", async () => {
    const { fetch, calls } = scriptedFetch({ body: { records: [{ recordName: "rec-1", serverErrorCode: "CONFLICT" }] } });
    await expect(
      createCloudKitClient(config, memorySession("t"), fetch).write({ id: "rec-1", name: "Wing", content: "{}", changeTag: "tag-1" }),
    ).rejects.toMatchObject({ code: "conflict" });
    expect(calls[0].body).toMatchObject({
      operations: [{ operationType: "update", record: { recordChangeTag: "tag-1" } }],
    });
  });

  it("overwrites unconditionally when no version is known", async () => {
    const { fetch, calls } = scriptedFetch({ body: { records: [record()] } });
    await createCloudKitClient(config, memorySession("t"), fetch).write({ id: "rec-1", name: "Wing", content: "{}" });
    expect(calls[0].body).toMatchObject({ operations: [{ operationType: "forceUpdate" }] });
  });

  it("refuses a diagram too large for one record before sending it", async () => {
    const { fetch } = scriptedFetch();
    const content = "x".repeat(MAX_CLOUD_DOCUMENT_BYTES + 1);
    await expect(
      createCloudKitClient(config, memorySession("t"), fetch).write({ name: "Big", content }),
    ).rejects.toBeInstanceOf(CloudKitError);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("deletes against the version it was shown, and reports a conflict when that version is stale", async () => {
    const { fetch, calls } = scriptedFetch(
      { body: { records: [{ recordName: "rec-1", deleted: true }] } },
      { body: { records: [{ recordName: "rec-1", serverErrorCode: "CONFLICT" }] } },
    );
    const client = createCloudKitClient(config, memorySession("t"), fetch);
    await expect(client.remove("rec-1", "tag-1")).resolves.toBeUndefined();
    expect(calls[0].url).toContain("/private/records/modify");
    expect(calls[0].body).toMatchObject({
      zoneID: { zoneName: "Diagrams" },
      operations: [{ operationType: "delete", record: { recordName: "rec-1", recordChangeTag: "tag-1" } }],
    });
    await expect(client.remove("rec-1", "tag-1")).rejects.toMatchObject({ code: "conflict" });
  });

  it("deletes unconditionally without a version, and counts a record already gone as deleted", async () => {
    const { fetch, calls } = scriptedFetch({ body: { records: [{ recordName: "rec-1", serverErrorCode: "NOT_FOUND" }] } });
    await expect(createCloudKitClient(config, memorySession("t"), fetch).remove("rec-1")).resolves.toBeUndefined();
    expect(calls[0].body).toMatchObject({ operations: [{ operationType: "forceDelete", record: { recordName: "rec-1" } }] });
    expect((calls[0].body as { operations: { record: object }[] }).operations[0].record).not.toHaveProperty("recordChangeTag");
  });
});

describe("isRecordName", () => {
  it("accepts generated names and refuses anything that could reshape a request", () => {
    expect(isRecordName("3F2504E0-4F89-11D3-9A0C-0305E82C3301")).toBe(true);
    expect(isRecordName("../zones")).toBe(false);
    expect(isRecordName("")).toBe(false);
    expect(isRecordName(42)).toBe(false);
  });
});
