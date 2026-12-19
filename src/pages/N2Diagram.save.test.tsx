// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { NavigationProvider, NavigationDocumentGuard } from "../context/NavigationContext";
import { MemoryRouter } from "react-router";
import { N2Data } from "mdo-n2";
import { DiagramProvider, useDiagram } from "../context/DiagramContext";
import { DiagramStyleProvider } from "../context/DiagramStyleContext";
import { ThemeProvider } from "../context/ThemeContext";
import type { DocumentSnapshot } from "../application/document";

const save = vi.hoisted(() => vi.fn<(snapshot: DocumentSnapshot, path: string | null) => Promise<string | null>>());
vi.mock("../application/documentFiles", () => ({ saveDocumentSnapshot: save }));
import N2Diagram from "./N2Diagram";

let diagram: ReturnType<typeof useDiagram>;
function Capture() {
  diagram = useDiagram();
  return null;
}
function setup(path: string | null = "/d/original.json") {
  render(<MemoryRouter><NavigationProvider><ThemeProvider><DiagramStyleProvider><DiagramProvider><NavigationDocumentGuard />
    <Capture /><N2Diagram />
  </DiagramProvider></DiagramStyleProvider></ThemeProvider></NavigationProvider></MemoryRouter>);
  act(() => {
    diagram.setN2Data(new N2Data());
    diagram.setFilePath(path);
    diagram.addElement("A", "a", "explicit");
  });
}

beforeEach(() => save.mockReset());

describe("editor document saves", () => {
  it("ignores Save and Save As for practice copies, then saves the next normal diagram", async () => {
    setup();
    act(() => diagram.openTutorial(new N2Data()));
    act(() => diagram.addElement("Wing", "wing", "explicit"));
    for (const shiftKey of [false, true]) fireEvent.keyDown(document, { key: "s", ctrlKey: true, shiftKey });
    expect(save).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    expect(screen.queryByLabelText("Unsaved changes")).toBeNull();
    act(() => diagram.setN2Data(new N2Data()));
    save.mockResolvedValueOnce("/d/normal.json");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save" })); });
    expect(save).toHaveBeenCalledOnce();
  });

  it.each([false, true])("keeps edits made during delayed Save (Save As: %s)", async (saveAs) => {
    setup();
    let finish!: (path: string) => void;
    save.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    fireEvent.keyDown(document, { key: "s", ctrlKey: true, shiftKey: saveAs });
    expect(save).toHaveBeenCalledTimes(1);
    const [snapshot, path] = save.mock.calls[0];
    expect(path).toBe(saveAs ? null : "/d/original.json");
    expect(JSON.parse(snapshot.content).disciplines.map((d: { id: string }) => d.id)).toEqual(["a"]);
    act(() => diagram.addElement("B", "b", "explicit"));
    await act(async () => finish("/d/saved.json"));
    expect(diagram.dirty).toBe(true);
    expect(diagram.savedRevision).toBe(snapshot.revision);
    expect(diagram.filePath).toBe("/d/saved.json");
    expect(JSON.parse(snapshot.content).disciplines).toHaveLength(1);
  });

  it("does not change a replacement document when Save As finishes", async () => {
    setup(null);
    let finish!: (path: string) => void;
    save.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    act(() => {
      diagram.setN2Data(new N2Data());
      diagram.setFilePath("/d/new-document.json");
      diagram.addElement("New", "new", "explicit");
    });
    const before = diagram.getDocumentState();
    await act(async () => finish("/d/old-document.json"));
    expect(diagram.getDocumentState()).toEqual(before);
  });

  it("captures same-turn edits and ignores repeated Save until the pending save resolves", async () => {
    setup();
    let finish!: (path: string) => void;
    save.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    act(() => {
      diagram.addElement("B", "b", "explicit");
      fireEvent.keyDown(document, { key: "s", ctrlKey: true });
      fireEvent.keyDown(document, { key: "s", ctrlKey: true });
    });
    expect(save).toHaveBeenCalledTimes(1);
    expect(JSON.parse(save.mock.calls[0][0].content).disciplines).toHaveLength(2);
    await act(async () => finish("/d/original.json"));
    expect(diagram.dirty).toBe(false);
  });

  it.each(["cancel", "fail"])("keeps state after %s and allows a retry", async (result) => {
    setup(null);
    const before = diagram.getDocumentState();
    const alert = vi.spyOn(window, "alert").mockImplementation(() => {});
    if (result === "cancel") save.mockResolvedValueOnce(null);
    else save.mockRejectedValueOnce(new Error("disk full"));
    await act(async () => fireEvent.keyDown(document, { key: "s", ctrlKey: true }));
    expect(diagram.getDocumentState()).toEqual(before);
    expect(alert).toHaveBeenCalledTimes(result === "fail" ? 1 : 0);
    save.mockResolvedValueOnce("/d/retry.json");
    await act(async () => fireEvent.keyDown(document, { key: "s", ctrlKey: true }));
    expect(save).toHaveBeenCalledTimes(2);
    expect(diagram.dirty).toBe(false);
    expect(diagram.filePath).toBe("/d/retry.json");
    alert.mockRestore();
  });
});
