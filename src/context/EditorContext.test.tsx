// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { StrictMode, useLayoutEffect } from "react";
import { act, render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MemoryRouter } from "react-router";
import { convert } from "mdo-n2";
import { DiagramProvider, useDiagram } from "./DiagramContext";
import { NavigationProvider, useNavigation } from "./NavigationContext";
import type { NavigationService } from "../application/navigation";
import { EditorProvider, useEditor, useEditorSceneState, useEditorSnapshot } from "./EditorContext";
import type { EditorCommand, EditorService } from "../application/editor";

let diagram: ReturnType<typeof useDiagram>;
let editor: EditorService;
let navigation: NavigationService;
let setModal: (value: boolean) => void;
let changeZoom: (zoom: number) => void;
function Capture() {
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
function Tree({ scene = true }: { scene?: boolean }) {
  return <StrictMode><DiagramProvider><MemoryRouter initialEntries={["/diagram"]}><NavigationProvider><EditorProvider>
    <Capture />{scene && <Scene />}
  </EditorProvider></NavigationProvider></MemoryRouter></DiagramProvider></StrictMode>;
}
const data = () => convert({ disciplines: [
  { id: "a", name: "A", type: "explicit" },
  { id: "g", name: "G", type: "group", disciplines: [
    { id: "b", name: "B", type: "explicit" }, { id: "c", name: "C", type: "explicit" },
  ] },
] }).data;
const send = (command: EditorCommand) => editor.dispatch(editor.intent(command));

describe("root editor adapter", () => {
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
