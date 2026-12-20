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
    const select = screen.getByRole("button", { name: "Edit" });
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
    expect(screen.getByTestId("element-inspector")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Original")).toBeInTheDocument();
    // The docked inspector does not hold the editor.
    expect(editor.getSnapshot().modal).toBe(false);
    // Let the real document-keyed React registration cleanup discover replacement.
    act(() => { diagram.setN2Data(model("Replacement")); });
    expect(screen.queryByTestId("element-inspector")).toBeNull();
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
      // The docked inspector does not hold the editor.
      expect(editor.getSnapshot().modal).toBe(false);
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
    expect(screen.queryByTestId("element-inspector")).toBeNull();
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
