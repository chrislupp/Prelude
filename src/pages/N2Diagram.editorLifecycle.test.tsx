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
import { EditorDraftProvider, useEditorDrafts } from "../context/EditorDraftContext";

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

describe("canvas shared form adapters", () => {
  it("opens the root element controller from D3 and guards same-turn toolbar commands", () => {
    let diagram!: ReturnType<typeof useDiagram>;
    let editor!: ReturnType<typeof useEditor>;
    let forms!: ReturnType<typeof useEditorDrafts>;
    function Capture() { diagram = useDiagram(); editor = useEditor(); forms = useEditorDrafts(); return null; }
    const { container } = render(<MemoryRouter initialEntries={["/diagram"]}><DiagramProvider><NavigationProvider><EditorProvider><EditorDraftProvider><ThemeProvider><DiagramStyleProvider>
      <Capture /><N2Diagram />
    </DiagramStyleProvider></ThemeProvider></EditorDraftProvider></EditorProvider></NavigationProvider></DiagramProvider></MemoryRouter>);
    act(() => { diagram.setN2Data(model("Original")); });
    act(() => { void editor.dispatch(editor.intent({ kind: "setMode", mode: "select" })); });
    act(() => {
      fireEvent.click(container.querySelector(".edit-click-handle")!);
      expect(forms.element.getSnapshot()).toMatchObject({ open: true, elementId: "a", values: { name: "Original" } });
      expect(editor.getSnapshot().modal).toBe(true);
      void editor.dispatch(editor.intent({ kind: "setMode", mode: "pan" }));
      expect(editor.getSnapshot().mode).toBe("select");
    });
    // A native presenter uses the identical controller without form callbacks.
    act(() => {
      forms.element.dispatch(forms.element.intent({ kind: "setName", value: "From shared controller" }));
    });
    expect(screen.getByTestId("element-name-input")).toHaveValue("From shared controller");
    act(() => {
      forms.element.dispatch(forms.element.intent({ kind: "commit" }));
      expect(editor.getSnapshot().modal).toBe(false);
    });
    expect(screen.queryByTestId("add-element-backdrop")).toBeNull();
    expect(diagram.getCurrentModel()!.findElement("a")!.name).toBe("From shared controller");
  });

  it("opens an existing process from D3 and refuses save/delete after an external index shift", () => {
    let diagram!: ReturnType<typeof useDiagram>;
    let editor!: ReturnType<typeof useEditor>;
    let forms!: ReturnType<typeof useEditorDrafts>;
    function Capture() { diagram = useDiagram(); editor = useEditor(); forms = useEditorDrafts(); return null; }
    const { container } = render(<MemoryRouter initialEntries={["/diagram"]}><DiagramProvider><NavigationProvider><EditorProvider><EditorDraftProvider><ThemeProvider><DiagramStyleProvider>
      <Capture /><N2Diagram />
    </DiagramStyleProvider></ThemeProvider></EditorDraftProvider></EditorProvider></NavigationProvider></DiagramProvider></MemoryRouter>);
    const data = model("A"); data.disciplines.push(new N2Element("B", "b", "explicit"));
    data.processes = [{ steps: ["a", "b"], arrow: true }, { steps: ["b", "a"], arrow: false }];
    act(() => { diagram.setN2Data(data); });
    act(() => { void editor.dispatch(editor.intent({ kind: "setMode", mode: "processes" })); });
    fireEvent.click(container.querySelectorAll(".process-hit-area")[1]);
    expect(screen.getByTestId("process-modal-backdrop")).toBeInTheDocument();
    expect(forms.process.getSnapshot().steps).toEqual(["b", "a"]);
    act(() => { diagram.removeProcess(0); });
    expect(screen.getByRole("alert")).toHaveTextContent("The document changed");
    expect(screen.getAllByRole("button", { name: "Save" }).find(button => button.closest('[data-testid="process-modal-backdrop"]'))).toBeDisabled();
    fireEvent.click(screen.getByTestId("delete-process-btn"));
    expect(diagram.getCurrentModel()!.processes).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByTestId("process-modal-backdrop")).toBeNull();
  });
});
