// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { Fragment, StrictMode } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router";
import { N2Data, N2Element } from "mdo-n2";
import { DiagramProvider, useDiagram } from "../context/DiagramContext";
import { DiagramStyleProvider } from "../context/DiagramStyleContext";
import { EditorProvider, useEditor } from "../context/EditorContext";
import { NavigationProvider } from "../context/NavigationContext";
import { ThemeProvider } from "../context/ThemeContext";
import N2Diagram from "./N2Diagram";

const save = vi.hoisted(() => vi.fn());
vi.mock("../application/documentFiles", () => ({ saveDocumentSnapshot: save }));
beforeEach(() => save.mockReset());

const model = (name: string) => {
  const data = new N2Data();
  data.disciplines = [new N2Element(name, "a", "explicit")];
  return data;
};

describe.each([false, true])("editor scene replacement (StrictMode: %s)", strict => {
  it.each(["cancelled", "failed"])("reenables the toolbar after an external %s save settles following an edit", async outcome => {
    let diagram!: ReturnType<typeof useDiagram>;
    let editor!: ReturnType<typeof useEditor>;
    function Capture() { diagram = useDiagram(); editor = useEditor(); return null; }
    const Wrapper = strict ? StrictMode : Fragment;
    render(<Wrapper><MemoryRouter initialEntries={["/diagram"]}><DiagramProvider>
      <NavigationProvider><EditorProvider><ThemeProvider><DiagramStyleProvider>
        <Capture /><N2Diagram />
      </DiagramStyleProvider></ThemeProvider></EditorProvider></NavigationProvider>
    </DiagramProvider></MemoryRouter></Wrapper>);
    act(() => { diagram.setN2Data(model("Original")); });
    const select = screen.getByRole("button", { name: "Select" });
    const saveButton = screen.getByRole("button", { name: "Save" });
    const undo = screen.getByRole("button", { name: "Undo" });
    expect(select).toBeEnabled();
    expect(saveButton).toBeEnabled();
    let finish!: (value: null) => void;
    let fail!: (error: Error) => void;
    save.mockImplementationOnce(() => new Promise((resolve, reject) => { finish = resolve; fail = reject; }));
    let pending!: Promise<unknown>;
    act(() => { pending = diagram.saveDocument().catch(() => null); });
    expect(select).toBeDisabled();
    act(() => { diagram.addElement("New edit", "b", "explicit"); });
    expect(editor.getSnapshot()).toMatchObject({ busy: true, canvasAttached: true });
    expect(saveButton).toBeDisabled();
    expect(undo).toBeDisabled();
    await act(async () => {
      if (outcome === "failed") fail(new Error("disk full"));
      else finish(null);
      await pending;
    });
    // No command, navigation request, or unrelated refresh after settlement.
    expect(editor.getSnapshot()).toMatchObject({ busy: false, enabled: true, canUndo: true });
    expect(select).toBeEnabled();
    expect(saveButton).toBeEnabled();
    expect(undo).toBeEnabled();
    expect(diagram.getCurrentModel()?.findElement("b")?.name).toBe("New edit");
    expect(diagram.dirty).toBe(true);
  });

  it("closes the element form before reused IDs can inherit the previous document's draft", () => {
    let diagram!: ReturnType<typeof useDiagram>;
    let editor!: ReturnType<typeof useEditor>;
    function Capture() { diagram = useDiagram(); editor = useEditor(); return null; }
    const Wrapper = strict ? StrictMode : Fragment;
    const { container } = render(<Wrapper><MemoryRouter initialEntries={["/diagram"]}><DiagramProvider>
      <NavigationProvider><EditorProvider><ThemeProvider><DiagramStyleProvider>
        <Capture /><N2Diagram />
      </DiagramStyleProvider></ThemeProvider></EditorProvider></NavigationProvider>
    </DiagramProvider></MemoryRouter></Wrapper>);
    act(() => { diagram.setN2Data(model("Original")); });
    act(() => { void editor.dispatch(editor.intent({ kind: "setMode", mode: "select" })); });
    fireEvent.click(container.querySelector(".edit-click-handle")!);
    expect(screen.getByTestId("add-element-backdrop")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Original")).toBeInTheDocument();
    expect(editor.getSnapshot().modal).toBe(true);
    // Let the real document-keyed React registration cleanup discover replacement.
    act(() => { diagram.setN2Data(model("Replacement")); });
    expect(screen.queryByTestId("add-element-backdrop")).toBeNull();
    expect(editor.getSnapshot()).toMatchObject({ modal: false, enabled: true, mode: "pan", canvasAttached: true });
    expect(diagram.getCurrentModel()?.findElement("a")?.name).toBe("Replacement");
    act(() => { void editor.dispatch(editor.intent({ kind: "setMode", mode: "select" })); });
    fireEvent.click(container.querySelector(".edit-click-handle")!);
    expect(screen.getByDisplayValue("Replacement")).toBeInTheDocument();
    expect(screen.queryByDisplayValue("Original")).toBeNull();
  });
});
