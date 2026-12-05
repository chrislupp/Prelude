// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DocumentSnapshot } from "./document";
import { CloudError } from "../platform/types";
import type { CloudStore } from "../platform/types";

const host = vi.hoisted(() => ({
  hasFileStorage: vi.fn(() => true),
  canExportDocuments: vi.fn(() => false),
  exportDocument: vi.fn(),
  saveDialog: vi.fn(),
  writeTextFile: vi.fn(),
  cloudStore: vi.fn(),
  addRecentFile: vi.fn<(path: string) => Promise<void>>(),
}));
vi.mock("../utils/desktop", async () => ({ ...host, CloudError: (await import("../platform/types")).CloudError }));
vi.mock("../utils/diagramFile", () => ({ addRecentFile: host.addRecentFile }));
import { saveDocumentSnapshot } from "./documentFiles";
import { encodeCloudPath } from "../utils/cloudDocuments";

const path = encodeCloudPath("icloud", "rec-1", "Wing sizing");
const snapshot: DocumentSnapshot = Object.freeze({ documentId: "document", revision: 3, filePath: path, content: '{"disciplines":[]}' });

function store(overrides: Partial<CloudStore> = {}) {
  const s = {
    label: "iCloud",
    accountManagement: "app" as const,
    account: vi.fn(),
    signIn: vi.fn(async () => ({ status: "signedOut" as const })),
    signOut: vi.fn(),
    list: vi.fn(),
    read: vi.fn(),
    write: vi.fn(async (doc: { id?: string; name: string }) => ({ id: doc.id ?? "new", name: doc.name, changeTag: "t2", modified: 0 })),
    remove: vi.fn(),
    ...overrides,
  };
  host.cloudStore.mockReturnValue(s);
  return s;
}

beforeEach(() => {
  vi.clearAllMocks();
  host.addRecentFile.mockResolvedValue();
});

describe("saving a cloud document", () => {
  it("writes through its cloud store, never as a file, and records it in Recent", async () => {
    const s = store();
    expect(await saveDocumentSnapshot(snapshot)).toBe(path);
    expect(host.cloudStore).toHaveBeenCalledWith("icloud");
    expect(s.write).toHaveBeenCalledWith(expect.objectContaining({ id: "rec-1", name: "Wing sizing", content: snapshot.content }));
    expect(host.writeTextFile).not.toHaveBeenCalled();
    expect(host.saveDialog).not.toHaveBeenCalled();
    expect(host.addRecentFile).toHaveBeenCalledWith(path);
  });

  it("rejects with the conflict and leaves Recent alone when it changed elsewhere", async () => {
    store({ write: vi.fn(async () => { throw new CloudError("conflict", "changed on another device"); }) });
    await expect(saveDocumentSnapshot(snapshot)).rejects.toMatchObject({ code: "conflict" });
    expect(host.writeTextFile).not.toHaveBeenCalled();
    expect(host.addRecentFile).not.toHaveBeenCalled();
  });

  it("signs in once when signed out, and rejects with signedOut when that does not help", async () => {
    const signedOut = vi.fn(async () => { throw new CloudError("signedOut", "Sign in"); });
    const s = store({ write: signedOut });
    await expect(saveDocumentSnapshot(snapshot)).rejects.toMatchObject({ code: "signedOut" });
    expect(s.signIn).toHaveBeenCalledOnce();
    expect(host.addRecentFile).not.toHaveBeenCalled();
  });

  it("retries the write after a successful sign-in", async () => {
    const write = vi.fn()
      .mockRejectedValueOnce(new CloudError("signedOut", "Sign in"))
      .mockResolvedValueOnce({ id: "rec-1", name: "Wing sizing", changeTag: "t3", modified: 0 });
    const s = store({ write, signIn: vi.fn(async () => ({ status: "signedIn" as const })) });
    expect(await saveDocumentSnapshot(snapshot)).toBe(path);
    expect(s.signIn).toHaveBeenCalledOnce();
    expect(write).toHaveBeenCalledTimes(2);
    expect(host.addRecentFile).toHaveBeenCalledWith(path);
  });
});
