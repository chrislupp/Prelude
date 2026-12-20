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

const host = vi.hoisted(() => ({
  hasFileStorage: vi.fn(() => true),
  canExportDocuments: vi.fn(() => false),
  exportDocument: vi.fn<(name: string, content: string) => Promise<string | null>>(),
  saveDialog: vi.fn<() => Promise<string | null>>(),
  writeTextFile: vi.fn<(...args: string[]) => Promise<void>>(),
  addRecentFile: vi.fn<() => Promise<void>>(),
}));
vi.mock("../utils/desktop", () => host);
vi.mock("../utils/diagramFile", () => ({ addRecentFile: host.addRecentFile }));
import { saveDocumentSnapshot } from "./documentFiles";

const snapshot: DocumentSnapshot = Object.freeze({ documentId: "document", revision: 3, filePath: "/d/original.json", content: '{"disciplines":[]}' });

beforeEach(() => {
  vi.resetAllMocks();
  host.hasFileStorage.mockReturnValue(true);
  host.canExportDocuments.mockReturnValue(false);
  host.writeTextFile.mockResolvedValue();
  host.addRecentFile.mockResolvedValue();
});

describe("snapshot file boundary", () => {
  it("writes the exact captured bytes in place, preserving opaque bookmark identifiers", async () => {
    const bookmark = "bookmark:opaque-file-access-token";
    expect(await saveDocumentSnapshot(snapshot, bookmark)).toBe(bookmark);
    expect(host.writeTextFile).toHaveBeenCalledWith(bookmark, snapshot.content);
    expect(host.addRecentFile).toHaveBeenCalledWith(bookmark);
    expect(host.saveDialog).not.toHaveBeenCalled();
  });

  it("asks where to save a recovered copy and never writes on cancellation", async () => {
    host.saveDialog.mockResolvedValueOnce(null);
    const recovered = { ...snapshot, filePath: null, suggestedName: "Wing (recovered)" };
    expect(await saveDocumentSnapshot(recovered)).toBeNull();
    expect(host.saveDialog).toHaveBeenCalledWith(expect.objectContaining({ defaultPath: "Wing (recovered).json" }));
    expect(host.writeTextFile).not.toHaveBeenCalled();
    host.saveDialog.mockResolvedValueOnce("/d/copy.JSON");
    expect(await saveDocumentSnapshot(recovered)).toBe("/d/copy.JSON");
    expect(host.writeTextFile).toHaveBeenCalledWith("/d/copy.JSON", snapshot.content);
  });

  it("waits for Save As and adds the extension only to a selected desktop path", async () => {
    let choose!: (path: string) => void;
    host.saveDialog.mockImplementationOnce(() => new Promise((resolve) => { choose = resolve; }));
    const saving = saveDocumentSnapshot(snapshot, null);
    expect(host.writeTextFile).not.toHaveBeenCalled();
    choose("/d/copy");
    expect(await saving).toBe("/d/copy.json");
    expect(host.writeTextFile).toHaveBeenCalledWith("/d/copy.json", snapshot.content);
  });

  it("uses the existing export picker capability without interpreting its returned identifier", async () => {
    host.canExportDocuments.mockReturnValue(true);
    host.exportDocument.mockResolvedValueOnce("bookmark:exported-file");
    expect(await saveDocumentSnapshot(snapshot, null)).toBe("bookmark:exported-file");
    expect(host.exportDocument).toHaveBeenCalledWith("diagram.json", snapshot.content);
    expect(host.writeTextFile).not.toHaveBeenCalled();
    expect(host.saveDialog).not.toHaveBeenCalled();
    expect(host.addRecentFile).toHaveBeenCalledWith("bookmark:exported-file");
  });

  it.each([false, true])("returns cancellation without writing or updating recents (export: %s)", async (exporting) => {
    host.canExportDocuments.mockReturnValue(exporting);
    host.saveDialog.mockResolvedValueOnce(null);
    host.exportDocument.mockResolvedValueOnce(null);
    expect(await saveDocumentSnapshot(snapshot, null)).toBeNull();
    expect(host.writeTextFile).not.toHaveBeenCalled();
    expect(host.addRecentFile).not.toHaveBeenCalled();
  });

  it("propagates a failed write without updating recents", async () => {
    host.writeTextFile.mockRejectedValueOnce(new Error("denied"));
    await expect(saveDocumentSnapshot(snapshot)).rejects.toThrow("denied");
    expect(host.addRecentFile).not.toHaveBeenCalled();
  });

  it("retains the browser download path when file storage is unavailable", async () => {
    host.hasFileStorage.mockReturnValue(false);
    const create = vi.fn(() => "blob:download");
    const revoke = vi.fn();
    vi.stubGlobal("URL", Object.assign(class {}, { createObjectURL: create, revokeObjectURL: revoke }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    try {
      expect(await saveDocumentSnapshot(snapshot, null)).toBe("diagram.json");
      expect(create).toHaveBeenCalledWith(expect.any(Blob));
      expect(click).toHaveBeenCalledOnce();
      expect(revoke).toHaveBeenCalledWith("blob:download");
      expect(host.writeTextFile).not.toHaveBeenCalled();
    } finally {
      click.mockRestore();
      vi.unstubAllGlobals();
    }
  });
});
