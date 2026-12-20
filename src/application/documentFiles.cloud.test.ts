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

  // Saving never opens a sign-in: the account is connected in Settings.
  it("rejects with signedOut, without signing in, when the session has lapsed", async () => {
    const signedOut = vi.fn(async () => { throw new CloudError("signedOut", "Sign in"); });
    const s = store({ write: signedOut });
    await expect(saveDocumentSnapshot(snapshot)).rejects.toMatchObject({ code: "signedOut" });
    expect(signedOut).toHaveBeenCalledOnce();
    expect(s.signIn).not.toHaveBeenCalled();
    expect(host.addRecentFile).not.toHaveBeenCalled();
  });
});
