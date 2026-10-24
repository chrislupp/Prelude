// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { Fragment, StrictMode } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MemoryRouter } from "react-router";
import { N2Data, N2Element } from "mdo-n2";
import { DiagramProvider, useDiagram } from "../context/DiagramContext";
import { DiagramStyleProvider } from "../context/DiagramStyleContext";
import { EditorProvider, useEditor } from "../context/EditorContext";
import { NavigationProvider } from "../context/NavigationContext";
import { ThemeProvider } from "../context/ThemeContext";
import N2Diagram from "./N2Diagram";

const model = (name: string) => {
  const data = new N2Data();
  data.disciplines = [new N2Element(name, "a", "explicit")];
  return data;
};

describe.each([false, true])("editor scene replacement (StrictMode: %s)", strict => {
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
