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
import { act, fireEvent, render, waitFor } from "@testing-library/react";
import { NavigationProvider, NavigationDocumentGuard } from "../context/NavigationContext";
import { MemoryRouter } from "react-router";
import { N2Data } from "mdo-n2";
import { DiagramProvider, useDiagram } from "../context/DiagramContext";
import { DiagramStyleProvider } from "../context/DiagramStyleContext";
import { ThemeProvider } from "../context/ThemeContext";

const host = vi.hoisted(() => ({
  closeHandler: null as null | ((choice: "save" | "discard") => Promise<boolean>),
  writeTextFile: vi.fn<(path: string, content: string) => Promise<void>>(),
  addRecentFile: vi.fn<(path: string) => Promise<void>>(),
  saveDialog: vi.fn<() => Promise<string | null>>(),
  writeRecovery: vi.fn(async () => {}),
  clearRecovery: vi.fn(async () => {}),
}));
vi.mock("../utils/desktop", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../utils/desktop")>()),
  hasFileStorage: () => true,
  canExportDocuments: () => false,
  writeTextFile: host.writeTextFile,
  saveDialog: host.saveDialog,
  setDocumentState: vi.fn(),
  onCloseRequested: (handler: NonNullable<typeof host.closeHandler>) => {
    host.closeHandler = handler;
    return () => { host.closeHandler = null; };
  },
}));
vi.mock("../utils/diagramFile", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../utils/diagramFile")>()),
  addRecentFile: host.addRecentFile,
}));
vi.mock("../utils/recovery", () => ({ writeRecovery: host.writeRecovery, clearRecovery: host.clearRecovery }));

import DocumentGuard from "../components/DocumentGuard";
import N2Diagram from "./N2Diagram";

let diagram: ReturnType<typeof useDiagram>;
let disk: string;
function Capture() {
  diagram = useDiagram();
  return null;
}
function deferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function setup(path: string | null = "/d/diagram.json") {
  render(<MemoryRouter><NavigationProvider><ThemeProvider><DiagramStyleProvider><DiagramProvider><NavigationDocumentGuard />
    <Capture /><DocumentGuard /><N2Diagram />
  </DiagramProvider></DiagramStyleProvider></ThemeProvider></NavigationProvider></MemoryRouter>);
  act(() => {
    diagram.setN2Data(new N2Data());
    diagram.setFilePath(path);
    diagram.addElement("A", "a", "explicit");
  });
}
const editorSave = () => fireEvent.keyDown(document, { key: "s", ctrlKey: true });
const ids = (content: string) => JSON.parse(content).disciplines.map((d: { id: string }) => d.id);

beforeEach(() => {
  vi.resetAllMocks();
  disk = "";
  host.writeTextFile.mockImplementation(async (_path, content) => { disk = content; });
  host.addRecentFile.mockResolvedValue();
  host.saveDialog.mockResolvedValue("/d/diagram.json");
});

describe("shared editor and close-save ordering", () => {
  it("blocks the R+1 close write behind R's write, recents and acknowledgment (review r1 repro)", async () => {
    setup();
    const revisionR = diagram.revision;
    const writeR = deferred();
    const writeNext = deferred();
    const recentsR = deferred();
    const recentsNext = deferred();
    host.writeTextFile.mockImplementationOnce(async (_path, content) => {
      await writeR.promise;
      disk = content;
    }).mockImplementationOnce(async (_path, content) => {
      // Acknowledgment is inside the queue, before the next file write.
      expect(diagram.getDocumentState()!.savedRevision).toBe(revisionR);
      expect(diagram.getDocumentState()!.dirty).toBe(true);
      await writeNext.promise;
      disk = content;
    });
    host.addRecentFile.mockImplementationOnce(() => recentsR.promise).mockImplementationOnce(() => recentsNext.promise);
    act(editorSave);
    let closing!: Promise<boolean>;
    let closed = false;
    act(() => {
      diagram.addElement("B", "b", "explicit");
      closing = host.closeHandler!("save").then((result) => { closed = true; return result; });
    });
    // Attempt the review's adversarial completion order: R+1 is ready first.
    await act(async () => writeNext.resolve());
    expect(host.writeTextFile).toHaveBeenCalledTimes(1);
    expect(host.addRecentFile).not.toHaveBeenCalled();
    expect(closed).toBe(false);
    await act(async () => writeR.resolve());
    expect(ids(disk)).toEqual(["a"]);
    expect(host.writeTextFile).toHaveBeenCalledTimes(1);
    expect(diagram.savedRevision).toBeLessThan(revisionR);
    await act(async () => recentsR.resolve());
    expect(host.writeTextFile).toHaveBeenCalledTimes(2);
    expect(ids(disk)).toEqual(["a", "b"]);
    expect(host.addRecentFile).toHaveBeenCalledTimes(2);
    expect(diagram.dirty).toBe(true);
    expect(closed).toBe(false);
    expect(host.clearRecovery).not.toHaveBeenCalled();
    await act(async () => { recentsNext.resolve(); expect(await closing).toBe(true); });
    expect(ids(disk)).toEqual(["a", "b"]);
    expect(diagram.savedRevision).toBe(revisionR + 1);
    expect(diagram.dirty).toBe(false);
    expect(diagram.hasPendingDocumentSaves()).toBe(false);
    expect(host.clearRecovery).toHaveBeenCalled();
  });

  it.each(["edit", "replacement", "clean replacement"])("refuses close after %s while its snapshot is queued", async (change) => {
    setup();
    const firstWrite = deferred();
    host.writeTextFile.mockImplementationOnce(async (_path, content) => {
      await firstWrite.promise;
      disk = content;
    });
    act(editorSave);
    let closing!: Promise<boolean>;
    act(() => {
      diagram.addElement("B", "b", "explicit");
      closing = host.closeHandler!("save");
    });
    expect(host.writeTextFile).toHaveBeenCalledTimes(1);
    act(() => {
      if (change !== "edit") {
        diagram.setN2Data(new N2Data());
        diagram.setFilePath("/d/replacement.json");
      }
      if (change !== "clean replacement") diagram.addElement("Later", "later", "explicit");
    });
    await act(async () => { firstWrite.resolve(); expect(await closing).toBe(false); });
    expect(ids(disk)).toEqual(["a", "b"]);
    expect(diagram.filePath).toBe(change === "edit" ? "/d/diagram.json" : "/d/replacement.json");
    expect(diagram.dirty).toBe(change !== "clean replacement");
    expect(diagram.hasPendingDocumentSaves()).toBe(false);
    expect(host.clearRecovery).not.toHaveBeenCalled();
    if (change !== "clean replacement") expect(host.writeRecovery).toHaveBeenLastCalledWith(
      expect.objectContaining({ disciplines: expect.arrayContaining([expect.objectContaining({ id: "later" })]) }), diagram.filePath, undefined,
    );
  });

  it.each(["cancel", "write failure", "recents failure"])("continues with a successful queued close-save after editor %s", async (failure) => {
    setup(null);
    const failed = deferred();
    const picker = deferred<string | null>();
    const alert = vi.spyOn(window, "alert").mockImplementation(() => {});
    if (failure === "cancel") host.saveDialog.mockImplementationOnce(() => picker.promise);
    if (failure === "write failure") host.writeTextFile.mockImplementationOnce(() => failed.promise);
    if (failure === "recents failure") host.addRecentFile.mockImplementationOnce(() => failed.promise);
    await act(async () => editorSave());
    let closing!: Promise<boolean>;
    act(() => {
      diagram.addElement("B", "b", "explicit");
      closing = host.closeHandler!("save");
    });
    expect(diagram.hasPendingDocumentSaves()).toBe(true);
    await act(async () => {
      if (failure === "cancel") picker.resolve(null);
      else failed.reject(new Error(failure));
      expect(await closing).toBe(true);
    });
    expect(ids(disk)).toEqual(["a", "b"]);
    expect(diagram.dirty).toBe(false);
    expect(diagram.hasPendingDocumentSaves()).toBe(false);
    expect(alert).toHaveBeenCalledTimes(failure === "cancel" ? 0 : 1);
    alert.mockRestore();
  });

  it.each(["save", "discard"] as const)("drains editor saves started during %s recovery cleanup before approving close", async (choice) => {
    setup();
    const cleanup = deferred();
    const writing = deferred();
    host.clearRecovery.mockImplementationOnce(() => cleanup.promise);
    let closing!: Promise<boolean>;
    let settled = false;
    act(() => { closing = host.closeHandler!(choice).then((result) => { settled = true; return result; }); });
    await waitFor(() => expect(host.clearRecovery).toHaveBeenCalled());
    host.writeTextFile.mockImplementationOnce(async (_path, content) => { await writing.promise; disk = content; });
    act(editorSave);
    await act(async () => cleanup.resolve());
    expect(settled).toBe(false);
    expect(diagram.hasPendingDocumentSaves()).toBe(true);
    await act(async () => { writing.resolve(); expect(await closing).toBe(true); });
    expect(diagram.hasPendingDocumentSaves()).toBe(false);
  });

  it.each(["save", "discard"] as const)("rechecks revision after %s cleanup even for a collapse-only commit", async (choice) => {
    setup();
    act(() => diagram.addElement("Group", "g", "group"));
    const cleanup = deferred();
    host.clearRecovery.mockImplementationOnce(() => cleanup.promise);
    let closing!: Promise<boolean>;
    act(() => { closing = host.closeHandler!(choice); });
    await waitFor(() => expect(host.clearRecovery).toHaveBeenCalled());
    act(() => diagram.toggleCollapsed("g"));
    await act(async () => { cleanup.resolve(); expect(await closing).toBe(false); });
    expect(diagram.n2Data!.disciplines.find((d) => d.id === "g")!.collapsed).toBe(true);
    expect(diagram.dirty).toBe(choice === "discard");
  });
});
