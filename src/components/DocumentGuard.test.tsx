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

import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, render, waitFor } from "@testing-library/react";
import { N2Data } from "mdo-n2";
import { MemoryRouter } from "react-router";
import { NavigationProvider } from "../context/NavigationContext";
import { EditorDraftProvider, useEditorDrafts } from "../context/EditorDraftContext";
import { DiagramProvider, useDiagram } from "../context/DiagramContext";

const host = vi.hoisted(() => ({
  setDocumentState: vi.fn(),
  closeHandler: null as null | ((choice: "save" | "discard") => Promise<boolean>),
  writeRecovery: vi.fn(async () => {}),
  clearRecovery: vi.fn(async () => {}),
  saveDocumentSnapshot: vi.fn(async (snapshot: { filePath: string | null }) => snapshot.filePath ?? "/d/new.json"),
}));

vi.mock("../utils/desktop", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../utils/desktop")>()),
  setDocumentState: host.setDocumentState,
  onCloseRequested: (handler: (choice: "save" | "discard") => Promise<boolean>) => {
    host.closeHandler = handler;
    return () => {
      host.closeHandler = null;
    };
  },
}));
vi.mock("../utils/recovery", () => ({
  writeRecovery: host.writeRecovery,
  clearRecovery: host.clearRecovery,
}));
vi.mock("../application/documentFiles", () => ({ saveDocumentSnapshot: host.saveDocumentSnapshot }));

import DocumentGuard, { RECOVERY_DELAY_MS } from "./DocumentGuard";

type Diagram = ReturnType<typeof useDiagram>;
let diagram: Diagram;
function Capture() {
  diagram = useDiagram();
  return null;
}

function renderGuard() {
  render(
    <DiagramProvider>
      <Capture />
      <DocumentGuard />
    </DiagramProvider>,
  );
}

/** Opens a diagram from a file and makes one unsaved edit. */
function openAndEdit(path: string | null = "/d/wing.json") {
  act(() => {
    diagram.setN2Data(new N2Data());
    diagram.setFilePath(path);
  });
  act(() => diagram.addElement("Aero", "aero", "explicit"));
}

beforeEach(() => {
  vi.clearAllMocks();
  host.closeHandler = null;
});

describe("DocumentGuard", () => {
  it("keeps practice edits and unfinished drafts out of close prompts and recovery", async () => {
    let element!: ReturnType<typeof useEditorDrafts>["element"];
    function Draft() { element = useEditorDrafts().element; return null; }
    render(<MemoryRouter><DiagramProvider><NavigationProvider><EditorDraftProvider>
      <Capture /><Draft /><DocumentGuard />
    </EditorDraftProvider></NavigationProvider></DiagramProvider></MemoryRouter>);
    act(() => diagram.openTutorial(new N2Data()));
    act(() => diagram.addElement("Wing", "wing", "explicit"));
    act(() => diagram.undo());
    act(() => diagram.redo());
    act(() => {
      element.begin({ elementId: "wing" });
      element.dispatch(element.intent({ kind: "setName", value: "Practice" }));
    });
    expect(element.hasChanges()).toBe(true);
    expect(diagram.getDocumentState()?.dirty).toBe(false);
    expect(host.setDocumentState).not.toHaveBeenCalledWith(true, expect.anything());
    await act(async () => { window.dispatchEvent(new Event("pagehide")); });
    expect(host.writeRecovery).not.toHaveBeenCalled();
    expect(host.clearRecovery).not.toHaveBeenCalled();
    await expect(diagram.saveDocument(true)).resolves.toBeNull();
    expect(host.saveDocumentSnapshot).not.toHaveBeenCalled();
    act(() => diagram.setN2Data(new N2Data()));
    act(() => diagram.addElement("Real", "real", "explicit"));
    expect(diagram.dirty).toBe(true);
    expect(host.setDocumentState).toHaveBeenLastCalledWith(true, "Untitled");
  });

  it("guards an unfinished inspector edit and includes it in Save on close", async () => {
    let element!: ReturnType<typeof useEditorDrafts>["element"];
    function Draft() {
      element = useEditorDrafts().element;
      return null;
    }
    render(<MemoryRouter><DiagramProvider><NavigationProvider><EditorDraftProvider>
      <Capture /><Draft /><DocumentGuard />
    </EditorDraftProvider></NavigationProvider></DiagramProvider></MemoryRouter>);
    act(() => diagram.setN2Data(new N2Data()));
    act(() => {
      element.begin({});
      element.dispatch(element.intent({ kind: "setName", value: "Wing" }));
      element.dispatch(element.intent({ kind: "setOutputText", value: "lift" }));
    });
    expect(host.setDocumentState).toHaveBeenLastCalledWith(true, "Untitled");
    await act(async () => { expect(await host.closeHandler!("save")).toBe(true); });
    const saved = host.saveDocumentSnapshot.mock.calls[0][0] as unknown as { content: string };
    expect(JSON.parse(saved.content).disciplines[0]).toMatchObject({ name: "Wing", outputs: ["lift"] });
  });

  it("tells the host when there are unsaved changes, by the file's name", () => {
    renderGuard();
    expect(host.setDocumentState).toHaveBeenLastCalledWith(false, "Untitled");
    openAndEdit();
    expect(host.setDocumentState).toHaveBeenLastCalledWith(true, "wing.json");
    act(() => diagram.markSaved(diagram.captureDocumentSnapshot()!, "/d/wing.json"));
    expect(host.setDocumentState).toHaveBeenLastCalledWith(false, "wing.json");
  });

  it("writes a recovery snapshot once editing pauses, and removes it once saved", async () => {
    renderGuard();
    openAndEdit();
    expect(host.writeRecovery).not.toHaveBeenCalled();
    await waitFor(() => expect(host.writeRecovery).toHaveBeenCalledTimes(1), { timeout: RECOVERY_DELAY_MS * 3 });
    const [snapshot, path] = host.writeRecovery.mock.calls[0] as unknown as [{ disciplines: { id: string }[] }, string];
    expect(snapshot.disciplines.map((d) => d.id)).toEqual(["aero"]);
    expect(path).toBe("/d/wing.json");

    act(() => diagram.markSaved(diagram.captureDocumentSnapshot()!, "/d/wing.json"));
    await waitFor(() => expect(host.clearRecovery).toHaveBeenCalledTimes(1));
  });

  it("writes the snapshot at once when the app is hidden", async () => {
    renderGuard();
    openAndEdit();
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    await waitFor(() => expect(host.writeRecovery).toHaveBeenCalledTimes(1));
  });

  it("saves in place when the user chooses Save at the close prompt", async () => {
    renderGuard();
    openAndEdit();
    let proceed: boolean | undefined;
    await act(async () => {
      proceed = await host.closeHandler!("save");
    });
    expect(proceed).toBe(true);
    expect(host.saveDocumentSnapshot).toHaveBeenCalledWith(expect.objectContaining({ filePath: "/d/wing.json", content: expect.any(String) }), "/d/wing.json");
    expect(diagram.dirty).toBe(false);
    expect(host.clearRecovery).toHaveBeenCalled();
  });

  it("keeps the window open when the save is cancelled", async () => {
    renderGuard();
    openAndEdit(null);
    host.saveDocumentSnapshot.mockResolvedValueOnce(null as unknown as string);
    let proceed: boolean | undefined;
    await act(async () => {
      proceed = await host.closeHandler!("save");
    });
    expect(proceed).toBe(false);
    expect(diagram.dirty).toBe(true);
    expect(host.clearRecovery).not.toHaveBeenCalled();
  });

  it("keeps the window open when the save fails", async () => {
    renderGuard();
    openAndEdit();
    host.saveDocumentSnapshot.mockRejectedValueOnce(new Error("disk full"));
    const alert = vi.spyOn(window, "alert").mockImplementation(() => {});
    let proceed: boolean | undefined;
    await act(async () => {
      proceed = await host.closeHandler!("save");
    });
    expect(proceed).toBe(false);
    expect(alert).toHaveBeenCalledWith(expect.stringContaining("disk full"));
    alert.mockRestore();
  });

  it("removes the snapshot without saving on Don't Save", async () => {
    renderGuard();
    openAndEdit();
    let proceed: boolean | undefined;
    await act(async () => {
      proceed = await host.closeHandler!("discard");
    });
    expect(proceed).toBe(true);
    expect(host.saveDocumentSnapshot).not.toHaveBeenCalled();
    expect(host.clearRecovery).toHaveBeenCalled();
  });
});

describe("late close saves", () => {
  it("keeps newer edits dirty, writes their recovery and refuses close after a delayed save", async () => {
    renderGuard();
    openAndEdit(null);
    let finish!: (path: string) => void;
    host.saveDocumentSnapshot.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    let closing!: Promise<boolean>;
    act(() => { closing = host.closeHandler!("save"); });
    const captured = host.saveDocumentSnapshot.mock.calls[0][0] as unknown as { content: string };
    expect(JSON.parse(captured.content).disciplines).toHaveLength(1);
    act(() => diagram.addElement("Later", "later", "explicit"));
    let proceed: boolean | undefined;
    await act(async () => {
      finish("/d/new.json");
      proceed = await closing;
    });
    expect(proceed).toBe(false);
    expect(diagram.dirty).toBe(true);
    expect(diagram.filePath).toBe("/d/new.json");
    expect(host.clearRecovery).not.toHaveBeenCalled();
    expect(host.writeRecovery).toHaveBeenLastCalledWith(expect.objectContaining({ disciplines: expect.arrayContaining([expect.objectContaining({ id: "later" })]) }), "/d/new.json", undefined);
  });

  it("does not attach a late Save As or permit close on a replacement document", async () => {
    renderGuard();
    openAndEdit(null);
    let finish!: (path: string) => void;
    host.saveDocumentSnapshot.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    let closing!: Promise<boolean>;
    act(() => { closing = host.closeHandler!("save"); });
    act(() => {
      diagram.setN2Data(new N2Data());
      diagram.setFilePath("/d/replacement.json");
      diagram.addElement("Replacement", "replacement", "explicit");
    });
    let proceed: boolean | undefined;
    await act(async () => {
      finish("/d/old-copy.json");
      proceed = await closing;
    });
    expect(proceed).toBe(false);
    expect(diagram.filePath).toBe("/d/replacement.json");
    expect(diagram.dirty).toBe(true);
    expect(host.clearRecovery).not.toHaveBeenCalled();
  });

  it("captures same-turn edits and prevents overlapping close-save requests", async () => {
    renderGuard();
    openAndEdit();
    let finish!: (path: string) => void;
    host.saveDocumentSnapshot.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    let closing!: Promise<boolean>;
    await act(async () => {
      diagram.addElement("Same turn", "same", "explicit");
      closing = host.closeHandler!("save");
      expect(await host.closeHandler!("save")).toBe(false);
    });
    expect(host.saveDocumentSnapshot).toHaveBeenCalledTimes(1);
    const snapshot = host.saveDocumentSnapshot.mock.calls[0][0] as unknown as { content: string };
    expect(JSON.parse(snapshot.content).disciplines.map((d: { id: string }) => d.id)).toEqual(["aero", "same"]);
    await act(async () => { finish("/d/wing.json"); expect(await closing).toBe(true); });
  });

  it("rechecks edits made while recovery removal is already in flight", async () => {
    renderGuard();
    openAndEdit();
    // Establish recovery first so its cleanup is a real pending operation.
    act(() => window.dispatchEvent(new Event("pagehide")));
    await waitFor(() => expect(host.writeRecovery).toHaveBeenCalled());
    let finish!: () => void;
    host.clearRecovery.mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve; }));
    let closing!: Promise<boolean>;
    act(() => { closing = host.closeHandler!("save"); });
    await waitFor(() => expect(host.clearRecovery).toHaveBeenCalled());
    act(() => diagram.addElement("Late", "late", "explicit"));
    await act(async () => { finish(); expect(await closing).toBe(false); });
    expect(diagram.dirty).toBe(true);
    expect(host.writeRecovery).toHaveBeenLastCalledWith(expect.objectContaining({ disciplines: expect.arrayContaining([expect.objectContaining({ id: "late" })]) }), "/d/wing.json", undefined);
  });
});

it("does not run queued recovery removals after newer edits arrive", async () => {
  renderGuard();
  openAndEdit();
  let finishWrite!: () => void;
  host.writeRecovery.mockImplementationOnce(() => new Promise<void>((resolve) => { finishWrite = resolve; }));
  act(() => window.dispatchEvent(new Event("pagehide")));
  await waitFor(() => expect(host.writeRecovery).toHaveBeenCalled());
  let closing!: Promise<boolean>;
  act(() => { closing = host.closeHandler!("save"); });
  await waitFor(() => expect(diagram.dirty).toBe(false));
  act(() => diagram.addElement("Later", "later", "explicit"));
  await act(async () => { finishWrite(); expect(await closing).toBe(false); });
  expect(host.clearRecovery).not.toHaveBeenCalled();
  expect(diagram.dirty).toBe(true);
  expect(host.writeRecovery).toHaveBeenLastCalledWith(expect.objectContaining({ disciplines: expect.arrayContaining([expect.objectContaining({ id: "later" })]) }), "/d/wing.json", undefined);
});
