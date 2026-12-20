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

import { Fragment, StrictMode, useLayoutEffect } from "react";
import { act, render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router";
import { convert, N2Data, N2Element, N2Template } from "mdo-n2";
import { DiagramProvider, useDiagram } from "./DiagramContext";
import { NavigationProvider, useNavigation } from "./NavigationContext";
import type { NavigationService } from "../application/navigation";
import { EditorProvider, useEditor, useEditorSceneState, useEditorSnapshot } from "./EditorContext";
import type { EditorCommand, EditorService } from "../application/editor";

const save = vi.hoisted(() => vi.fn());
vi.mock("../application/documentFiles", () => ({ saveDocumentSnapshot: save }));
beforeEach(() => save.mockReset());

let renders = 0;
let diagram: ReturnType<typeof useDiagram>;
let editor: EditorService;
let navigation: NavigationService;
let setModal: (value: boolean) => void;
let changeZoom: (zoom: number) => void;
function Capture() {
  renders++;
  diagram = useDiagram(); editor = useEditor(); navigation = useNavigation();
  useEditorSnapshot();
  return null;
}
function Scene() {
  const service = useEditor();
  const { documentId } = useDiagram();
  const [, updateModal, modal] = useEditorSceneState(false);
  setModal = updateModal;
  useLayoutEffect(() => {
    let zoom = 1;
    changeZoom = next => { zoom = next; service.refresh(); };
    return service.registerCanvas({ documentId, blocked: () => modal.current, summary: () => ({ zoom, activeViewId: null }), reset: () => updateModal(false) });
  }, [service, documentId]);
  return null;
}
function Tree({ scene = true, strict = true }: { scene?: boolean; strict?: boolean }) {
  const Wrapper = strict ? StrictMode : Fragment;
  return <Wrapper><DiagramProvider><MemoryRouter initialEntries={["/diagram"]}><NavigationProvider><EditorProvider>
    <Capture />{scene && <Scene />}
  </EditorProvider></NavigationProvider></MemoryRouter></DiagramProvider></Wrapper>;
}
const data = () => convert({ disciplines: [
  { id: "a", name: "A", type: "explicit" },
  { id: "g", name: "G", type: "group", disciplines: [
    { id: "b", name: "B", type: "explicit" }, { id: "c", name: "C", type: "explicit" },
  ] },
] }).data;
const send = (command: EditorCommand) => editor.dispatch(editor.intent(command));

describe("root editor adapter", () => {
  it("retains its own Save lock through the queue's settlement notification until dispatch completes", async () => {
    render(<Tree />);
    act(() => { diagram.setN2Data(data()); });
    let finish!: (value: null) => void;
    save.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const settledBusy: boolean[] = [];
    const unsubscribe = diagram.subscribeDocumentSaves(() => {
      if (!diagram.hasPendingDocumentSaves()) settledBusy.push(editor.getSnapshot().busy);
    });
    let pending!: ReturnType<typeof send>;
    act(() => { pending = send({ kind: "save" }); });
    expect(editor.getSnapshot().busy).toBe(true);
    await act(async () => { finish(null); expect((await pending).status).toBe("cancelled"); });
    expect(settledBusy).toEqual([true]);
    expect(editor.getSnapshot()).toMatchObject({ busy: false, enabled: true });
    unsubscribe();
  });

  describe.each([false, true])("registration lifecycle (StrictMode: %s)", strict => {
    it("resets the previous scene during React replacement even when IDs overlap", () => {
      render(<Tree strict={strict} />);
      act(() => { diagram.setN2Data(data()); });
      act(() => { setModal(true); });
      expect(editor.getSnapshot().modal).toBe(true);
      // No refresh/dispatch before React runs the document-keyed effect cleanup.
      act(() => { diagram.setN2Data(data()); });
      expect(editor.getSnapshot()).toMatchObject({ modal: false, canvasAttached: true, enabled: true });
      act(() => { void send({ kind: "setMode", mode: "select" }); });
      expect(editor.getSnapshot().mode).toBe("select");
      act(() => { setModal(true); });
      act(() => { diagram.setN2Data(null); });
      expect(editor.getSnapshot()).toMatchObject({ document: null, modal: false, canvasAttached: true });
    });

    it.each(["cancelled", "failed"])("refreshes detached controls and unblocks navigation after an external %s save", async outcome => {
      const root = render(<Tree strict={strict} />);
      act(() => { diagram.setN2Data(data()); });
      await act(async () => { expect(await navigation.request({ kind: "route", to: "/settings" })).toBe("committed"); });
      root.rerender(<Tree strict={strict} scene={false} />);
      let finish!: (value: null) => void;
      let fail!: (error: Error) => void;
      save.mockImplementationOnce(() => new Promise((resolve, reject) => { finish = resolve; fail = reject; }));
      // DocumentGuard calls the same save foundation, outside the editor service.
      let pending!: Promise<unknown>;
      act(() => { pending = diagram.saveDocument().catch(() => null); });
      expect(editor.getSnapshot().busy).toBe(true);
      act(() => { diagram.addElement("D", "d", "explicit"); });
      const cached = editor.getSnapshot();
      expect(cached).toMatchObject({ busy: true, canvasAttached: false });
      await act(async () => { expect(await navigation.request({ kind: "route", to: "/" })).toBe("blocked"); });
      const before = renders;
      await act(async () => {
        if (outcome === "failed") fail(new Error("disk full"));
        else finish(null);
        await pending;
      });
      expect(renders).toBeGreaterThan(before);
      expect(diagram.hasPendingDocumentSaves()).toBe(false);
      expect(editor.getSnapshot()).not.toBe(cached);
      expect(editor.getSnapshot()).toMatchObject({ busy: false, canvasAttached: false });
      const settled = editor.getSnapshot();
      const published = vi.fn();
      const unsubscribe = editor.subscribe(published);
      expect(editor.isNavigationBlocked()).toBe(false);
      expect(editor.isNavigationBlocked()).toBe(false);
      expect(editor.getSnapshot()).toBe(settled);
      expect(published).not.toHaveBeenCalled();
      unsubscribe();
      await act(async () => { expect(await navigation.request({ kind: "route", to: "/" })).toBe("committed"); });
      expect(navigation.getSnapshot()).toMatchObject({ route: "/", busy: false });
    });

    it.each(["/settings", "/types"] as const)("retains domain drafts across a %s detour and clears them on replacement", async to => {
      const root = render(<Tree strict={strict} />);
      act(() => { diagram.setN2Data(data()); });
      act(() => {
        void send({ kind: "setMode", mode: "processes" });
        void send({ kind: "addProcessStep", elementId: "a" });
        void send({ kind: "addProcessStep", elementId: "g" });
        void send({ kind: "setProcessArrowheads", value: false });
        void send({ kind: "toggleProblems" });
      });
      const draft = editor.getSnapshot().processDraft.steps;
      await act(async () => { expect(await navigation.request({ kind: "route", to })).toBe("committed"); });
      root.rerender(<Tree strict={strict} scene={false} />);
      expect(editor.getSnapshot()).toMatchObject({ mode: "processes", canvasAttached: false, enabled: false, problems: { open: true }, processDraft: { arrowheads: false } });
      expect(editor.getSnapshot().processDraft.steps).toBe(draft);
      await act(async () => { expect(await navigation.request({ kind: "route", to: "/diagram" })).toBe("committed"); });
      root.rerender(<Tree strict={strict} />);
      expect(editor.getSnapshot()).toMatchObject({ mode: "processes", canvasAttached: true, problems: { open: true }, processDraft: { arrowheads: false, canCommit: true } });
      expect(editor.getSnapshot().processDraft.steps).toBe(draft);
      act(() => { diagram.setN2Data(data()); });
      expect(editor.getSnapshot()).toMatchObject({ mode: "pan", problems: { open: false }, processDraft: { steps: [], arrowheads: true } });
    });

    it("reads new same-turn elements through the exact current model before React renders", () => {
      render(<Tree strict={strict} />);
      act(() => { diagram.setN2Data(data()); });
      act(() => {
        void send({ kind: "setMode", mode: "processes" });
        diagram.addElement("Latest", "latest", "explicit");
        void send({ kind: "addProcessStep", elementId: "latest" });
        expect(editor.getSnapshot().processDraft.steps.map(s => s.name)).toEqual(["Latest"]);
      });
      expect(editor.getSnapshot().processDraft.steps.map(s => s.id)).toEqual(["latest"]);
    });

    it("preserves exact irregular model steps through a same-turn revision and later render", () => {
      render(<Tree strict={strict} />);
      const model = new N2Data();
      const a = new N2Element("A", "a", "explicit");
      a.templateId = "container";
      model.disciplines = [a, new N2Element("B", "b", "explicit")];
      model.templates = [new N2Template("container", "Container", "group")];
      act(() => { diagram.setN2Data(model); });
      act(() => {
        void send({ kind: "setMode", mode: "processes" });
        void send({ kind: "addProcessStep", elementId: "a" });
        void send({ kind: "addProcessStep", elementId: "b" });
      });
      expect(editor.getSnapshot().processDraft.steps.map(s => s.id)).toEqual(["a", "b"]);
      act(() => {
        diagram.markUnsaved();
        editor.refresh();
        expect(editor.getSnapshot().processDraft.steps.map(s => s.id)).toEqual(["a", "b"]);
        expect(editor.getSnapshot().processDraft.canCommit).toBe(true);
      });
      expect(editor.getSnapshot().processDraft.steps.map(s => s.id)).toEqual(["a", "b"]);
      expect(diagram.n2Data).toBe(model);
      expect(model.findElement("a")?.type).toBe("explicit");
    });
  });

  it("wraps mixed depths in one real undo transaction and exposes history in the same turn", () => {
    render(<Tree />);
    act(() => { diagram.setN2Data(data()); });
    const initial = JSON.parse(diagram.captureDocumentSnapshot()!.content);
    act(() => {
      void send({ kind: "setMode", mode: "select" });
      void send({ kind: "toggleSelection", elementId: "a" });
      void send({ kind: "toggleSelection", elementId: "b" });
      void send({ kind: "wrap", type: "partition" });
      expect(editor.getSnapshot().canUndo).toBe(true);
      const wrapped = JSON.parse(diagram.captureDocumentSnapshot()!.content);
      expect(wrapped.disciplines.some((el: { id: string }) => el.id === "partition_1")).toBe(true);
      void send({ kind: "undo" });
      expect(JSON.parse(diagram.captureDocumentSnapshot()!.content)).toEqual(initial);
      expect(editor.getSnapshot()).toMatchObject({ canUndo: false, canRedo: true });
      void send({ kind: "redo" });
      expect(editor.getSnapshot()).toMatchObject({ canUndo: true, canRedo: false });
    });
  });

  it("keeps domain drafts when the scene disappears and resets them on synchronous replacement", async () => {
    const root = render(<Tree />);
    act(() => { diagram.setN2Data(data()); });
    const service = editor;
    act(() => {
      void send({ kind: "setMode", mode: "processes" });
      void send({ kind: "addProcessStep", elementId: "a" });
      void send({ kind: "addProcessStep", elementId: "g" });
    });
    root.rerender(<Tree scene={false} />);
    expect(editor).toBe(service);
    expect(editor.getSnapshot().canvasAttached).toBe(false);
    expect(editor.getSnapshot().processDraft.steps.map(s => s.id)).toEqual(["a", "b", "c"]);
    root.rerender(<Tree />);
    expect(editor.getSnapshot().mode).toBe("processes");
    const stale = editor.intent({ kind: "commitProcess" });
    await act(async () => {
      diagram.setN2Data(data());
      expect((await editor.dispatch(stale)).status).toBe("stale");
    });
    expect(editor.getSnapshot()).toMatchObject({ mode: "pan", selection: [], processDraft: { steps: [] } });
    const held = editor;
    root.unmount();
    await act(async () => { await Promise.resolve(); });
    expect((await held.dispatch(stale)).status).toBe("blocked");
  });

  it("guards external navigation and invalidates delayed answers on newer modality without self-invalidating", async () => {
    render(<Tree />);
    act(() => { diagram.setN2Data(data()); });
    act(() => {
      void send({ kind: "setMode", mode: "processes" });
      void send({ kind: "addProcessStep", elementId: "g" });
    });
    let approve!: (allow: boolean) => void;
    const answer = new Promise<boolean>(resolve => { approve = resolve; });
    const detach = navigation.registerGuard("delayed", { revision: () => 1, decide: () => answer });
    let request!: ReturnType<typeof send>;
    act(() => { request = send({ kind: "navigate", to: "settings" }); });
    expect(navigation.getSnapshot().busy).toBe(true);
    expect(editor.getSnapshot().processDraft.canCommit).toBe(false);
    await act(async () => {
      setModal(true); approve(true);
      expect((await request).status).toBe("stale");
    });
    expect(navigation.getSnapshot().route).toBe("/diagram");
    await act(async () => {
      expect(await navigation.request({ kind: "route", to: "/settings" })).toBe("blocked");
      setModal(false); detach();
      expect((await send({ kind: "navigate", to: "settings" })).status).toBe("applied");
    });
  });

  it("publishes modal state synchronously and keeps model/selection references off zoom updates", async () => {
    render(<Tree />);
    act(() => { diagram.setN2Data(data()); });
    act(() => {
      void send({ kind: "setMode", mode: "select" });
      void send({ kind: "toggleSelection", elementId: "a" });
    });
    const selection = editor.getSnapshot().selection;
    const original = diagram.captureDocumentSnapshot()!.content;
    act(() => { changeZoom(2); });
    expect(editor.getSnapshot().canvas.zoom).toBe(2);
    expect(editor.getSnapshot().selection).toBe(selection);
    expect(diagram.captureDocumentSnapshot()!.content).toBe(original);
    await act(async () => {
      setModal(true);
      expect(editor.getSnapshot().modal).toBe(true);
      expect((await send({ kind: "undo" })).status).toBe("blocked");
      expect((await send({ kind: "navigate", to: "settings" })).status).toBe("blocked");
      setModal(false);
      expect(editor.getSnapshot().enabled).toBe(true);
    });
  });
});
