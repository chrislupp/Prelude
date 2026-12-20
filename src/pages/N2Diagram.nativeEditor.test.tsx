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

import { act, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router";
import { N2Data, N2Element } from "mdo-n2";
import { DiagramProvider, useDiagram } from "../context/DiagramContext";
import { DiagramStyleProvider } from "../context/DiagramStyleContext";
import { EditorProvider, useEditor } from "../context/EditorContext";
import { NavigationProvider } from "../context/NavigationContext";
import { ThemeProvider } from "../context/ThemeContext";
import { EditorDraftProvider, useEditorDrafts } from "../context/EditorDraftContext";
import type { EditorSurfaceAction, EditorSurfaceCommand, EditorSurfaceResult, NativeEditorState } from "../platform/preludeEditorContract";
import N2Diagram from "./N2Diagram";

// A native editor that is always acknowledged, so the page hands its
// controls to it and its commands arrive the way UIKit's would.
const native = vi.hoisted(() => ({
  state: null as NativeEditorState | null,
  onCommand: null as ((command: EditorSurfaceCommand) => Promise<EditorSurfaceResult>) | null,
  insets: { top: 0, right: 0, bottom: 0, left: 0 },
  /** How far up a presented form sheet reaches; 0 for none. */
  sheet: 0,
  /** How long the next update takes to answer, as a slow round trip to UIKit does. */
  latency: 0,
}));
vi.mock("../hooks/useNativeEditorForms", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../hooks/useNativeEditorForms")>()),
  useNativeFormSheet: () => native.sheet,
}));
vi.mock("../utils/desktop", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../utils/desktop")>()),
  canMountEditor: () => true,
  mountEditor: async (state: NativeEditorState, callbacks: { onCommand(command: EditorSurfaceCommand): Promise<EditorSurfaceResult> }) => {
    native.state = state; native.onCommand = callbacks.onCommand;
    const presentation = { ownerId: "owner", revision: 1, surfaceId: state.surfaceId, active: true, insets: native.insets };
    // Each update answers with what the controls cover by then, as a bar that has come up does
    return { presentation, update: async (next: NativeEditorState) => {
      native.state = next;
      const latency = native.latency;
      native.latency = 0;
      if (latency) await new Promise((r) => setTimeout(r, latency));
      return { ...presentation, insets: native.insets };
    }, dispose: async () => {} };
  },
}));

const model = () => {
  const data = new N2Data();
  data.disciplines = [new N2Element("A", "a", "explicit"), new N2Element("B", "b", "explicit"), new N2Element("C", "c", "explicit")];
  return data;
};

describe("native selection bar", () => {
  it("deletes the whole selection when its Delete names one selected element", async () => {
    let diagram!: ReturnType<typeof useDiagram>;
    let editor!: ReturnType<typeof useEditor>;
    function Capture() { diagram = useDiagram(); editor = useEditor(); return null; }
    // The editor route is entered with its document already open, as Home opens one.
    const tree = (page: boolean) => <MemoryRouter initialEntries={["/diagram"]}><DiagramProvider>
      <NavigationProvider><EditorProvider><ThemeProvider><DiagramStyleProvider>
        <Capture />{page && <N2Diagram />}
      </DiagramStyleProvider></ThemeProvider></EditorProvider></NavigationProvider>
    </DiagramProvider></MemoryRouter>;
    const { rerender } = render(tree(false));
    act(() => { diagram.setN2Data(model()); });
    await act(async () => { rerender(tree(true)); });
    await act(async () => { await editor.dispatch(editor.intent({ kind: "setMode", mode: "select" })); });
    await act(async () => { await editor.dispatch(editor.intent({ kind: "toggleSelection", elementId: "a" })); });
    await act(async () => { await editor.dispatch(editor.intent({ kind: "toggleSelection", elementId: "c" })); });
    expect(editor.getSnapshot().selection.map(s => s.id)).toEqual(["a", "c"]);
    const send = async (action: EditorSurfaceAction) => {
      const state = native.state!;
      let result!: EditorSurfaceResult;
      await act(async () => { result = await native.onCommand!({ surfaceId: state.surfaceId, revision: state.revision, document: { documentId: state.editor.document!.documentId, revision: state.editor.document!.revision }, action }); });
      return result;
    };
    expect((await send({ kind: "element", id: "a", action: "delete" })).status).toBe("applied");
    const ids = diagram.getCurrentModel()!.disciplines.map(el => el.id);
    expect(ids).toEqual(["b"]);
    expect(editor.getSnapshot().selection).toEqual([]);
    // One undo step brings both back.
    await act(async () => { await editor.dispatch(editor.intent({ kind: "undo" })); });
    expect(diagram.getCurrentModel()!.disciplines.map(el => el.id)).toEqual(["a", "b", "c"]);
    // An element outside the selection is still deleted on its own.
    await act(async () => { await editor.dispatch(editor.intent({ kind: "toggleSelection", elementId: "a" })); });
    expect((await send({ kind: "element", id: "b", action: "delete" })).status).toBe("applied");
    expect(diagram.getCurrentModel()!.disciplines.map(el => el.id)).toEqual(["a", "c"]);
  });
});

describe("the phone's opening camera", () => {
  afterEach(() => { native.insets = { top: 0, right: 0, bottom: 0, left: 0 }; vi.restoreAllMocks(); });

  it("opens on the first element, top-left in what the native controls leave, at 100% when the diagram fits", async () => {
    // The Duo's outer display: its strip's 82 on the right, the home indicator's 34 at the foot
    native.insets = { top: 0, right: 82, bottom: 34, left: 0 };
    vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(466);
    vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(678);
    let diagram!: ReturnType<typeof useDiagram>;
    function Capture() { diagram = useDiagram(); return null; }
    const tree = (page: boolean) => <MemoryRouter initialEntries={["/diagram"]}><DiagramProvider>
      <NavigationProvider><EditorProvider><ThemeProvider><DiagramStyleProvider>
        <Capture />{page && <N2Diagram />}
      </DiagramStyleProvider></ThemeProvider></EditorProvider></NavigationProvider>
    </DiagramProvider></MemoryRouter>;
    const { rerender, container } = render(tree(false));
    act(() => { diagram.setN2Data(model()); });
    await act(async () => { rerender(tree(true)); });
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    const svg = container.querySelector("svg") as SVGSVGElement & { __zoom: { k: number; x: number; y: number } };
    const first = container.querySelector("rect#a")!;
    const x = Number(first.getAttribute("x")), y = Number(first.getAttribute("y"));
    expect(svg.__zoom.k).toBe(1);
    expect(svg.__zoom.x).toBeCloseTo(24 - x);
    expect(svg.__zoom.y).toBeCloseTo(24 - y);
  });
});

describe("a form sheet over the phone's canvas", () => {
  afterEach(() => { native.insets = { top: 0, right: 0, bottom: 0, left: 0 }; native.sheet = 0; vi.restoreAllMocks(); });

  const glide = () => act(async () => { await new Promise((r) => setTimeout(r, 900)); });
  // A long diagonal, so its last elements open under where a medium sheet stands
  const long = () => {
    const data = new N2Data();
    data.disciplines = "abcdefghij".split("").map((id) => new N2Element(id.toUpperCase(), id, "explicit"));
    return data;
  };
  const mount = async () => {
    // The Duo's outer display: its strip on the right, a medium sheet covering 396 at the foot
    native.insets = { top: 0, right: 82, bottom: 34, left: 0 };
    vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(466);
    vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(678);
    vi.spyOn(window, "innerHeight", "get").mockReturnValue(678);
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({ x: 0, y: 0, left: 0, top: 0, right: 466, bottom: 678, width: 466, height: 678, toJSON: () => ({}) } as DOMRect);
    let diagram!: ReturnType<typeof useDiagram>;
    let editor!: ReturnType<typeof useEditor>;
    let drafts!: ReturnType<typeof useEditorDrafts>;
    function Capture() { diagram = useDiagram(); editor = useEditor(); drafts = useEditorDrafts(); return null; }
    const tree = (page: boolean) => <MemoryRouter initialEntries={["/diagram"]}><DiagramProvider>
      <NavigationProvider><EditorProvider><EditorDraftProvider><ThemeProvider><DiagramStyleProvider>
        <Capture />{page && <N2Diagram />}
      </DiagramStyleProvider></ThemeProvider></EditorDraftProvider></EditorProvider></NavigationProvider>
    </DiagramProvider></MemoryRouter>;
    const view = render(tree(false));
    act(() => { diagram.setN2Data(long()); });
    await act(async () => { view.rerender(tree(true)); });
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    const svg = view.container.querySelector("svg") as SVGSVGElement & { __zoom: { k: number; x: number; y: number } };
    const send = async (action: EditorSurfaceAction) => {
      const state = native.state!;
      await act(async () => { await native.onCommand!({ surfaceId: state.surfaceId, revision: state.revision, document: { documentId: state.editor.document!.documentId, revision: state.editor.document!.revision }, action }); });
    };
    const rect = (id: string) => { const r = view.container.querySelector(`rect#${id}`)!; return { y: Number(r.getAttribute("y")), height: Number(r.getAttribute("height")) }; };
    return { svg, send, rect, editor: () => editor, drafts: () => drafts };
  };

  it("glides the element being edited above the sheet at the same zoom, and back when the form closes", async () => {
    const { svg, send, rect, drafts } = await mount();
    const before = { ...svg.__zoom };
    const last = rect("j");
    // The last element opens under the sheet's top edge
    expect(before.y + (last.y + last.height) * before.k).toBeGreaterThan(678 - 396);
    native.sheet = 396;
    await send({ kind: "element", id: "j", action: "edit" });
    await glide();
    expect(svg.__zoom.k).toBe(before.k);
    expect(svg.__zoom.y + (last.y + last.height) * svg.__zoom.k).toBeLessThanOrEqual(678 - 396 - 24 + 0.5);
    expect(svg.__zoom.y + last.y * svg.__zoom.k).toBeGreaterThanOrEqual(0);
    // Closing the form puts the camera back where it was
    native.sheet = 0;
    await act(async () => { drafts().element.dispatch(drafts().element.intent({ kind: "cancel" })); });
    await glide();
    expect(svg.__zoom.x).toBeCloseTo(before.x);
    expect(svg.__zoom.y).toBeCloseTo(before.y);
  });

  it("keeps the camera still while the sheet is pulled up to fill the window", async () => {
    const { svg, send } = await mount();
    const before = { ...svg.__zoom };
    native.sheet = 640;
    await send({ kind: "element", id: "j", action: "edit" });
    await glide();
    expect(svg.__zoom).toEqual(before);
  });

  it("does not move for an element already above the sheet", async () => {
    const { svg, send } = await mount();
    const before = { ...svg.__zoom };
    native.sheet = 396;
    await send({ kind: "element", id: "a", action: "edit" });
    await glide();
    expect(svg.__zoom).toEqual(before);
  });
});

describe("a selection bar coming up over the phone's canvas", () => {
  afterEach(() => { native.insets = { top: 0, right: 0, bottom: 0, left: 0 }; native.latency = 0; vi.restoreAllMocks(); });

  const mount = async () => {
    // An iPhone upright: the rail's 70 on the left, the zoom bar's 106 at the foot
    native.insets = { top: 62, right: 0, bottom: 106, left: 70 };
    vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(402);
    vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(874);
    let diagram!: ReturnType<typeof useDiagram>;
    let editor!: ReturnType<typeof useEditor>;
    function Capture() { diagram = useDiagram(); editor = useEditor(); return null; }
    const tree = (page: boolean) => <MemoryRouter initialEntries={["/diagram"]}><DiagramProvider>
      <NavigationProvider><EditorProvider><ThemeProvider><DiagramStyleProvider>
        <Capture />{page && <N2Diagram />}
      </DiagramStyleProvider></ThemeProvider></EditorProvider></NavigationProvider>
    </DiagramProvider></MemoryRouter>;
    const view = render(tree(false));
    // A long diagonal, so some element stands low on the screen, where the bar comes up
    const data = new N2Data();
    data.disciplines = "abcdefghij".split("").map((id) => new N2Element(id.toUpperCase(), id, "explicit"));
    act(() => { diagram.setN2Data(data); });
    await act(async () => { view.rerender(tree(true)); });
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    await act(async () => { await editor.dispatch(editor.intent({ kind: "setMode", mode: "select" })); });
    const svg = view.container.querySelector("svg") as SVGSVGElement & { __zoom: { k: number; x: number; y: number } };
    const rect = (id: string) => { const r = view.container.querySelector(`rect#${id}`)!; return { y: Number(r.getAttribute("y")), height: Number(r.getAttribute("height")) }; };
    const select = async (id: string) => {
      await act(async () => { await editor.dispatch(editor.intent({ kind: "toggleSelection", elementId: id })); });
      await act(async () => { await new Promise((r) => setTimeout(r, 600)); });
    };
    return { svg, rect, select, editor: () => editor };
  };

  it("moves the element it would cover clear of it, at the same zoom", async () => {
    const { svg, rect, select } = await mount();
    const before = { ...svg.__zoom };
    const foot = (id: string) => { const r = rect(id); return before.y + (r.y + r.height) * before.k; };
    // The bar comes up 40 into the last element, which was just tapped
    const bottom = 874 - foot("j") + 40;
    native.insets = { top: 62, right: 0, bottom, left: 70 };
    await select("j");
    expect(svg.__zoom.k).toBe(before.k);
    expect(foot("j") + svg.__zoom.y - before.y).toBeCloseTo(874 - bottom - 16);
  });

  it("keeps the zoom when what the bar covers arrives with the glide already moving", async () => {
    const { svg, rect, editor } = await mount();
    const before = { ...svg.__zoom };
    const r = rect("j");
    const foot = before.y + (r.y + r.height) * before.k;
    // The bar's report reaches the page 100ms into the glide its arrival started,
    // when a zoom transition between equal scales has pulled back for its pan
    native.latency = 50;
    native.insets = { top: 62, right: 0, bottom: 874 - foot + 40, left: 70 };
    await act(async () => { await editor().dispatch(editor().intent({ kind: "toggleSelection", elementId: "j" })); });
    await act(async () => { await new Promise((r) => setTimeout(r, 100)); });
    await act(async () => { await new Promise((r) => setTimeout(r, 700)); });
    expect(svg.__zoom.k).toBe(before.k);
    expect(foot + svg.__zoom.y - before.y).toBeCloseTo(874 - (874 - foot + 40) - 16);
  });

  it("leaves the camera alone for an element the bar does not reach", async () => {
    const { svg, select } = await mount();
    const before = { ...svg.__zoom };
    native.insets = { top: 62, right: 0, bottom: 168, left: 70 };
    await select("a");
    expect(svg.__zoom).toEqual(before);
  });
});
