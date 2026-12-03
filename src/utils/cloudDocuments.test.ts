// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, it, expect, vi, beforeEach } from "vitest";
import { CloudError } from "../platform/types";

const fake = vi.hoisted(() => ({
  accountManagement: "app" as "app" | "system",
  account: vi.fn(),
  signIn: vi.fn(),
  signOut: vi.fn(),
  list: vi.fn(),
  read: vi.fn(),
  write: vi.fn(),
  remove: vi.fn(),
  label: "iCloud",
}));

vi.mock("./desktop", async () => {
  const { CloudError } = await import("../platform/types");
  return { CloudError, cloudStore: () => fake };
});

import {
  createCloudDiagram,
  decodeCloudPath,
  deleteCloudDiagram,
  documentIdentity,
  encodeCloudPath,
  isCloudPath,
  listCloudDiagrams,
  readCloudDiagram,
  saveCloudDiagram,
} from "./cloudDocuments";

const info = (overrides = {}) => ({ id: "rec-1", name: "Wing: v2", modified: 1, changeTag: "tag-1", ...overrides });

beforeEach(() => {
  vi.clearAllMocks();
  fake.accountManagement = "app";
});

describe("cloud paths", () => {
  it("round-trip a name with colons and spaces", () => {
    const path = encodeCloudPath("icloud", "rec-1", "Wing: v2");
    expect(isCloudPath(path)).toBe(true);
    expect(decodeCloudPath(path)).toEqual({ provider: "icloud", id: "rec-1", name: "Wing: v2" });
  });

  it("refuse an unknown provider or a missing id", () => {
    expect(decodeCloudPath("cloud:dropbox:a:b")).toBeNull();
    expect(decodeCloudPath("cloud:icloud:a")).toBeNull();
    expect(decodeCloudPath("/Users/me/diagram.json")).toBeNull();
  });

  it("identify a document by id alone, so a rename is the same document", () => {
    expect(documentIdentity(encodeCloudPath("icloud", "rec-1", "Old"))).toBe(
      documentIdentity(encodeCloudPath("icloud", "rec-1", "New")),
    );
    expect(documentIdentity("/a/b.json")).toBe("/a/b.json");
  });
});

describe("reading and saving", () => {
  it("saves against the version it read, under the name it now has", async () => {
    fake.read.mockResolvedValue({ ...info({ name: "Renamed" }), content: "{}" });
    fake.write.mockResolvedValue(info({ name: "Renamed", changeTag: "tag-2" }));

    const opened = await readCloudDiagram(encodeCloudPath("icloud", "rec-1", "Old"));
    expect(opened).toEqual({ path: encodeCloudPath("icloud", "rec-1", "Renamed"), content: "{}" });

    await saveCloudDiagram(opened!.path, "{\"a\":1}");
    expect(fake.write).toHaveBeenCalledWith({ id: "rec-1", name: "Renamed", content: "{\"a\":1}", changeTag: "tag-1" });

    // The save's own version is the one the next save must match.
    await saveCloudDiagram(opened!.path, "{}");
    expect(fake.write).toHaveBeenLastCalledWith(expect.objectContaining({ changeTag: "tag-2" }));
  });

  it("answers null for a document that is gone", async () => {
    fake.read.mockResolvedValue(null);
    await expect(readCloudDiagram(encodeCloudPath("icloud", "x", "X"))).resolves.toBeNull();
  });

  it("signs in once and retries when the app's session has lapsed", async () => {
    fake.write.mockRejectedValueOnce(new CloudError("signedOut", "Signed out")).mockResolvedValueOnce(info());
    fake.signIn.mockResolvedValue({ status: "signedIn" });
    await expect(createCloudDiagram("icloud", "Wing", "{}")).resolves.toBe(encodeCloudPath("icloud", "rec-1", "Wing: v2"));
    expect(fake.signIn).toHaveBeenCalledTimes(1);
    expect(fake.write).toHaveBeenCalledTimes(2);
  });

  it("gives up when sign-in is cancelled", async () => {
    fake.write.mockRejectedValue(new CloudError("signedOut", "Signed out"));
    fake.signIn.mockResolvedValue({ status: "signedOut" });
    await expect(createCloudDiagram("icloud", "Wing", "{}")).rejects.toMatchObject({ code: "signedOut" });
    expect(fake.write).toHaveBeenCalledTimes(1);
  });

  it("does not try to sign in to an account the system owns", async () => {
    fake.accountManagement = "system";
    fake.write.mockRejectedValue(new CloudError("signedOut", "Signed out"));
    await expect(createCloudDiagram("icloud", "Wing", "{}")).rejects.toMatchObject({ code: "signedOut" });
    expect(fake.signIn).not.toHaveBeenCalled();
  });

  it("passes a conflict through rather than overwriting", async () => {
    fake.write.mockRejectedValue(new CloudError("conflict", "Changed elsewhere"));
    await expect(saveCloudDiagram(encodeCloudPath("icloud", "rec-1", "Wing"), "{}")).rejects.toMatchObject({
      code: "conflict",
    });
    expect(fake.write).toHaveBeenCalledTimes(1);
  });
});

describe("listing", () => {
  it("lists documents as paths, in the order the store gave", async () => {
    fake.list.mockResolvedValue([info({ id: "b", name: "B" }), info({ id: "a", name: "A" })]);
    await expect(listCloudDiagrams("icloud")).resolves.toEqual([
      encodeCloudPath("icloud", "b", "B"),
      encodeCloudPath("icloud", "a", "A"),
    ]);
  });
});

describe("deleting", () => {
  it("deletes as of the version it listed, when the document was never opened", async () => {
    fake.list.mockResolvedValue([info({ id: "listed", changeTag: "seen" })]);
    await listCloudDiagrams("icloud");
    await deleteCloudDiagram(encodeCloudPath("icloud", "listed", "Wing"));
    expect(fake.remove).toHaveBeenCalledWith("listed", "seen");
  });

  it("prefers the version last read over a later listing", async () => {
    fake.read.mockResolvedValue({ ...info({ id: "open", changeTag: "read" }), content: "{}" });
    await readCloudDiagram(encodeCloudPath("icloud", "open", "Wing"));
    fake.list.mockResolvedValue([info({ id: "open", changeTag: "listed" })]);
    await listCloudDiagrams("icloud");
    await deleteCloudDiagram(encodeCloudPath("icloud", "open", "Wing"));
    expect(fake.remove).toHaveBeenCalledWith("open", "read");
  });

  it("deletes unconditionally a document it has no version of", async () => {
    await deleteCloudDiagram(encodeCloudPath("icloud", "unseen", "Wing"));
    expect(fake.remove).toHaveBeenCalledWith("unseen", undefined);
  });

  it("names the diagram when a change elsewhere stops the delete", async () => {
    fake.remove.mockRejectedValue(new CloudError("conflict", "Changed elsewhere"));
    await expect(deleteCloudDiagram(encodeCloudPath("icloud", "rec-1", "Wing"))).rejects.toMatchObject({
      code: "conflict",
      message: expect.stringContaining("“Wing”"),
    });
  });

  it("signs in once and retries when the app's session has lapsed", async () => {
    fake.remove.mockRejectedValueOnce(new CloudError("signedOut", "Signed out")).mockResolvedValueOnce(undefined);
    fake.signIn.mockResolvedValue({ status: "signedIn" });
    await deleteCloudDiagram(encodeCloudPath("icloud", "rec-9", "Wing"));
    expect(fake.remove).toHaveBeenCalledTimes(2);
  });

  it("refuses a path that is not a cloud document", async () => {
    await expect(deleteCloudDiagram("/a/b.json")).rejects.toMatchObject({ code: "failed" });
    expect(fake.remove).not.toHaveBeenCalled();
  });
});
