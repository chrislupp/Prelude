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

import { StrictMode } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router";
import { N2Data, N2Element, N2Template } from "mdo-n2";
import { DiagramProvider, useDiagram } from "./DiagramContext";
import { NavigationProvider, useNavigation } from "./NavigationContext";
import { EditorProvider, useEditor } from "./EditorContext";
import { EditorDraftProvider, useEditorDrafts } from "./EditorDraftContext";
import type { EditorDrafts } from "./EditorDraftContext";
import { version } from "../application/editorDraft";
import type { DraftController, DraftMeta } from "../application/editorDraft";
import { createElementDraft, isElementDraftCommand } from "../application/elementDraft";

import { isConnectionDraftCommand } from "../application/connectionDraft";
import { isProcessDraftCommand } from "../application/processDraft";
import ConnectionPopover from "../components/ConnectionPopover";
import { isEditorFormsCommand, nativeElementDraft } from "../platform/preludeEditorFormsContract";
import type { ElementDraftSnapshot } from "../application/elementDraft";
import { setTemplateMetadata } from "../utils/templateMetadata";
import fixtures from "../../docs/plans/fixtures/native-editor-drafts.json";

let diagram: ReturnType<typeof useDiagram>;
let drafts: EditorDrafts;
let navigation: ReturnType<typeof useNavigation>;
let editor: ReturnType<typeof useEditor>;
function Capture() { diagram = useDiagram(); drafts = useEditorDrafts(); navigation = useNavigation(); editor = useEditor(); return null; }
function Scene({ form = false }: { form?: boolean }) {
  const { connection } = useEditorDrafts();
  // Most tests keep root authority independent of form DOM/canvas registration.
  return form ? <ConnectionPopover controller={connection} onClose={() => {}} anchorX={100} anchorY={100} /> : null;
}
function Tree({ scene = true, form = false }: { scene?: boolean; form?: boolean }) {
  return <StrictMode><DiagramProvider><MemoryRouter initialEntries={["/diagram"]}><NavigationProvider><EditorProvider><EditorDraftProvider>
    <Capture />{scene && <Scene form={form} />}
  </EditorDraftProvider></EditorProvider></NavigationProvider></MemoryRouter></DiagramProvider></StrictMode>;
}
function model() {
  const data = new N2Data();
  const a = new N2Element("A", "a", "explicit"); a.outputs = ["x", "y"];
  const b = new N2Element("B", "b", "implicit"); b.inputs = ["p", "q"];
  const g = new N2Element("Group", "g", "group"); const c = new N2Element("C", "c", "explicit");
  g.children = [c]; data.disciplines = [a, b, g]; data.processes = [{ steps: ["a", "b"], arrow: true }, { steps: ["b", "a"], arrow: false }];
  return data;
}
function setup(data = model(), form = false) { const view = render(<Tree form={form} />); act(() => { diagram.setN2Data(data); }); return view; }
function send<S extends DraftMeta, C>(controller: DraftController<S, C>, command: C) {
  let result!: ReturnType<typeof controller.dispatch>;
  act(() => { result = controller.dispatch(controller.intent(command)); }); return result;
}
const element = (id: string) => { act(() => { expect(drafts.element.begin({ elementId: id })).toBe(true); }); return drafts.element; };
const connection = () => { act(() => { expect(drafts.connection.begin("a", "b")).toBe(true); }); return drafts.connection; };
const process = (index = 0) => { act(() => { expect(drafts.process.begin({ document: version(diagram)!, index })).toBe(true); }); return drafts.process; };

describe("shared editor form authority", () => {
  it("reorders process occurrences in the draft and commits as one undoable change", () => {
    setup(); const c = process(); const before = diagram.getDocumentState()!.revision;
    expect(send(c, { kind: "moveStep", occurrence: 0, to: 2 }).status).toBe("invalid");
    expect(send(c, { kind: "moveStep", occurrence: 0, to: 1 }).status).toBe("applied");
    expect(c.getSnapshot().steps).toEqual(["b", "a"]);
    expect(diagram.getCurrentModel()!.processes[0].steps).toEqual(["a", "b"]);
    send(c, { kind: "commit" });
    expect(diagram.getDocumentState()!.revision).toBe(before + 1);
    expect(diagram.getCurrentModel()!.processes[0].steps).toEqual(["b", "a"]);
    act(() => diagram.undo()); expect(diagram.getCurrentModel()!.processes[0].steps).toEqual(["a", "b"]);
  });

  it("keeps detached frozen snapshots stable and accepts same-turn field commands and a single save", () => {
    setup(); const c = element("a"); const snapshot = c.getSnapshot(); const listener = vi.fn(); c.subscribe(listener);
    expect(c.getSnapshot()).toBe(snapshot); expect(Object.isFrozen(snapshot.values.outputs)).toBe(true);
    const before = diagram.getDocumentState()!.revision;
    act(() => {
      expect(c.dispatch(c.intent({ kind: "setName", value: " Renamed " })).status).toBe("applied");
      expect(c.dispatch(c.intent({ kind: "setId", value: "renamed" })).status).toBe("applied");
      expect(c.dispatch(c.intent({ kind: "commit" })).status).toBe("applied");
    });
    expect(snapshot.values.name).toBe("A"); expect(listener).toHaveBeenCalledTimes(3);
    expect(diagram.getCurrentModel()!.findElement("renamed")?.name).toBe("Renamed");
    expect(diagram.getDocumentState()!.revision).toBe(before + 1);
    act(() => diagram.undo()); expect(diagram.getCurrentModel()!.findElement("a")?.name).toBe("A");
  });

  it("generates unique IDs until manual editing, trims and deduplicates variables, and cancels fields", () => {
    setup(); act(() => { drafts.element.begin({}); }); const c = drafts.element;
    send(c, { kind: "setName", value: "A" }); expect(c.getSnapshot().values.id).toBe("a_2");
    send(c, { kind: "setId", value: "b" }); expect(c.getSnapshot().fieldErrors.id).toBeTruthy();
    send(c, { kind: "setName", value: "Another" }); expect(c.getSnapshot().values.id).toBe("b");
    send(c, { kind: "addPort", side: "input", name: " p " }); send(c, { kind: "addPort", side: "input", name: "p" });
    expect(c.getSnapshot().values.inputs).toEqual(["p"]);
    const before = diagram.getDocumentState(); send(c, { kind: "cancel" }); expect(diagram.getDocumentState()).toEqual(before);
  });

  it("uses a single transaction for add placement, honors changed parents and all seven kinds", () => {
    setup(); const before = diagram.getDocumentState()!.revision;
    act(() => { drafts.element.begin({ index: 0, parentId: "g" }); }); const c = drafts.element;
    expect(c.getSnapshot().legalKinds).toHaveLength(7);
    send(c, { kind: "setName", value: "New" }); send(c, { kind: "setKind", value: "datablock" });
    send(c, { kind: "setParent", parentId: null }); send(c, { kind: "commit" });
    expect(diagram.getCurrentModel()!.disciplines[diagram.getCurrentModel()!.disciplines.length - 1]?.id).toBe("new");
    expect(diagram.getDocumentState()!.revision).toBe(before + 1);
  });

  it("locks linked types and I/O; live Unlink survives Cancel and accepts subsequent owned edits", () => {
    const data = model(); data.templates = [new N2Template("t", "Type", "explicit")]; data.findElement("a")!.templateId = "t";
    setup(data); const c = element("a"); const before = diagram.getDocumentState()!.revision;
    expect(send(c, { kind: "setKind", value: "driver" }).status).toBe("invalid");
    expect(send(c, { kind: "addPort", side: "output", name: "z" }).status).toBe("invalid");
    expect(send(c, { kind: "unlink" }).status).toBe("applied");
    expect(c.getSnapshot().document!.revision).toBe(before + 1);
    send(c, { kind: "setKind", value: "driver" }); send(c, { kind: "cancel" });
    expect(diagram.getCurrentModel()!.findElement("a")!.templateId).toBeUndefined();
    expect(diagram.getCurrentModel()!.findElement("a")!.type).toBe("explicit");
    expect(diagram.getDocumentState()!.revision).toBe(before + 1);
  });

  it("carries a linked element's version, sets it only while linked, and keeps it through an edit", () => {
    const data = model();
    data.templates = [new N2Template("t", "Type", "explicit")];
    setTemplateMetadata(data.templates[0], { versions: ["1.0", "2.0"] });
    const a = data.findElement("a")!; a.templateId = "t"; (a as N2Element & { version?: string }).version = "1.0";
    setup(data);
    const versionOf = () => (diagram.getCurrentModel()!.findElement("a") as N2Element & { version?: string }).version;
    // An edit that never touches the version keeps it, as the native form's does
    let c = element("a"); expect(c.getSnapshot().values.version).toBe("1.0");
    send(c, { kind: "setName", value: "Renamed" }); expect(send(c, { kind: "commit" }).status).toBe("applied");
    expect(versionOf()).toBe("1.0");
    c = element("a"); expect(send(c, { kind: "setVersion", value: "2.0" }).status).toBe("applied");
    send(c, { kind: "commit" }); expect(versionOf()).toBe("2.0");
    c = element("a"); send(c, { kind: "setVersion", value: "" }); send(c, { kind: "commit" }); expect(versionOf()).toBeUndefined();
    // Unlinked, there is no type and so no version to choose
    expect(element("b").getSnapshot().values.version).toBe("");
    expect(send(drafts.element, { kind: "setVersion", value: "1.0" }).status).toBe("invalid");
    expect(isElementDraftCommand({ kind: "setVersion", value: "1.0" })).toBe(true);
    expect(isElementDraftCommand({ kind: "setVersion", value: 1 })).toBe(false);
    // The native form has no version picker, so the wire never carries one
    expect(isEditorFormsCommand({ form: "element", intent: { draftId: "e", draftRevision: 0, document: null, command: { kind: "setVersion", value: "1.0" } } })).toBe(false);
    expect(nativeElementDraft(element("a").getSnapshot()).values).not.toHaveProperty("version");
  });

  it("enforces parent/subtree/ancestor and populated-container restrictions with immediate member transactions", () => {
    setup(); const c = element("g");
    expect(c.getSnapshot().parents).toEqual([]);
    expect(c.getSnapshot().legalKinds).toEqual(["group", "partition"]);
    expect(send(c, { kind: "setParent", parentId: "c" }).status).toBe("invalid");
    expect(send(c, { kind: "setKind", value: "explicit" }).status).toBe("invalid");
    const before = diagram.getDocumentState()!.revision;
    act(() => {
      expect(c.dispatch(c.intent({ kind: "moveMember", memberId: "a", intoContainer: true })).status).toBe("applied");
      expect(c.dispatch(c.intent({ kind: "moveMember", memberId: "c", intoContainer: false })).status).toBe("applied");
    });
    expect(c.getSnapshot().document!.revision).toBe(before + 2);
    send(c, { kind: "setName", value: "Discarded" }); send(c, { kind: "cancel" });
    expect(diagram.getCurrentModel()!.findElement("g")!.children.map(e => e.id)).toEqual(["a"]);
    expect(diagram.getCurrentModel()!.findElement("g")!.name).toBe("Group");
    expect(diagram.getCurrentModel()!.disciplines.some(e => e.id === "c")).toBe(true);
    act(() => diagram.undo()); expect(diagram.getCurrentModel()!.findElement("g")!.children.map(e => e.id)).toEqual(["c", "a"]);
    const nested = element("g"); expect(nested.getSnapshot().addableMembers.map(e => e.id)).not.toContain("c");
  });

  it("rejects external edits synchronously, offers explicit stale feedback, and allows cancel", () => {
    setup(); const c = element("a"); const save = c.intent({ kind: "commit" });
    act(() => {
      diagram.updateElementById("b", "External", "b", "implicit");
      expect(c.dispatch(save).status).toBe("stale");
    });
    expect(c.getSnapshot()).toMatchObject({ open: true, stale: true, canCommit: false });
    expect(c.getSnapshot().fieldErrors.document).toBeTruthy(); send(c, { kind: "cancel" });
    expect(diagram.getCurrentModel()!.findElement("b")!.name).toBe("External");
  });

  it("invalidates reused IDs on replacement and rejects an old session's cancel after reopening", () => {
    setup(); const c = element("a"); const oldCancel = c.intent({ kind: "cancel" }); const oldCommit = c.intent({ kind: "commit" });
    act(() => { diagram.setN2Data(model()); expect(c.dispatch(oldCommit).status).toBe("stale"); });
    expect(c.getSnapshot().open).toBe(false); element("a");
    expect(c.dispatch(oldCancel).status).toBe("stale"); expect(c.getSnapshot().open).toBe(true);
    act(() => diagram.setN2Data(null)); expect(c.getSnapshot().open).toBe(false);
  });

  it("retains root authority and navigation modality when presentation detaches, including StrictMode", async () => {
    const view = setup(); const c = element("a"); send(c, { kind: "setName", value: "Retained" });
    view.rerender(<Tree scene={false} />);
    expect(drafts.element).toBe(c); expect(c.getSnapshot().values.name).toBe("Retained");
    expect(navigation.getSnapshot().route).toBe("/diagram");
    // Editor is still mounted and forms retain a root navigation guard without DOM.
    await act(async () => { expect(await navigation.request({ kind: "route", to: "/settings" })).toBe("blocked"); });
    expect(drafts.isOpen()).toBe(true); expect(editor.getSnapshot().document!.documentId).toBe(c.getSnapshot().document!.documentId);
    expect(send(c, { kind: "commit" }).status).toBe("applied");
    expect(diagram.getCurrentModel()!.findElement("a")!.name).toBe("Retained");
  });

  it("rejects malformed commands, extra fields, negative occurrences, stale draft revisions and ambiguous IDs", () => {
    setup(); const c = element("a"); const old = c.intent({ kind: "setName", value: "Old" });
    send(c, { kind: "setName", value: "Current" }); expect(c.dispatch(old).status).toBe("stale");
    expect(c.dispatch({ ...c.intent({ kind: "commit" }), command: { kind: "commit", index: 0 } } as never).status).toBe("invalid");
    expect(c.dispatch({ ...c.intent({ kind: "setName", value: "ok" }), command: { kind: "setName", value: 3 } } as never).status).toBe("invalid");
    const p = process(); expect(p.dispatch(p.intent({ kind: "removeStep", occurrence: -1 })).status).toBe("invalid");
    const data = model(); data.disciplines.push(new N2Element("Duplicate", "a", "explicit"));
    act(() => diagram.setN2Data(data)); expect(drafts.element.begin({ elementId: "a" })).toBe(false);
  });
});

describe("live connection draft", () => {
  it.each([
    { change: "external revision", removed: null, selected: true },
    { change: "external revision", removed: null, selected: false },
    { change: "removed source", removed: "a", selected: true },
    { change: "removed source", removed: "a", selected: false },
    { change: "removed target", removed: "b", selected: true },
    { change: "removed target", removed: "b", selected: false },
  ])("React Escape releases navigation after $change (selected: $selected)", async ({ removed, selected }) => {
    setup(model(), true); const c = connection();
    // Keep a live accepted connection: dismissal must leave it and history alone.
    send(c, { kind: "selectPort", side: "out", name: "x" });
    send(c, { kind: "selectPort", side: "in", name: "p" });
    if (!selected) send(c, { kind: "escape" });
    act(() => {
      if (removed) diagram.removeElementById(removed);
      else diagram.updateElementById("a", "Externally renamed", "a", "explicit");
    });
    expect(c.getSnapshot()).toMatchObject({ open: true, stale: true });
    if (removed) expect(c.getSnapshot().fieldErrors.target).toBeTruthy();
    const before = diagram.getDocumentState(); const history = diagram.getHistoryState();
    const connections = diagram.getCurrentModel()!.findElement("a")?.conn.map(p => ({ ...p }));
    expect(send(c, { kind: "selectPort", side: "in", name: "q" }).status).toBe("stale");
    expect(send(c, { kind: "removePair", outputName: "x", inputName: "p" }).status).toBe("stale");
    await act(async () => { expect(await navigation.request({ kind: "route", to: "/settings" })).toBe("blocked"); });
    if (selected) {
      fireEvent.keyDown(screen.getByTestId("connection-popover"), { key: "Escape" });
      expect(c.getSnapshot()).toMatchObject({ open: true, stale: true, selected: null });
      expect([...c.getSnapshot().outputs, ...c.getSnapshot().inputs].every(p => !p.armed)).toBe(true);
      expect(drafts.isOpen()).toBe(true);
    }
    fireEvent.keyDown(screen.getByTestId("connection-popover"), { key: "Escape" });
    expect(screen.queryByTestId("connection-popover")).not.toBeInTheDocument();
    expect(drafts.isOpen()).toBe(false);
    expect(diagram.getDocumentState()).toEqual(before); expect(diagram.getHistoryState()).toEqual(history);
    expect(diagram.getCurrentModel()!.findElement("a")?.conn.map(p => ({ ...p }))).toEqual(connections);
    await act(async () => { expect(await navigation.request({ kind: "route", to: "/settings" })).toBe("committed"); });
  });

  it.each([false, true])("accepts same-turn local Escape before refresh (removed endpoint: %s)", removed => {
    setup(); const c = connection(); send(c, { kind: "selectPort", side: "in", name: "p" });
    const escape = c.intent({ kind: "escape" });
    act(() => {
      if (removed) diagram.removeElementById("b");
      else diagram.updateElementById("a", "Externally renamed", "a", "explicit");
      const before = diagram.getDocumentState();
      expect(c.dispatch(escape).status).toBe("applied");
      expect(c.getSnapshot()).toMatchObject({ open: true, stale: true, selected: null });
      expect(c.dispatch(escape).status).toBe("stale");
      expect(c.dispatch(c.intent({ kind: "escape" })).status).toBe("cancelled");
      expect(diagram.getDocumentState()).toEqual(before);
    });
  });

  it("rejects obsolete Escape sessions/revisions and malformed payloads without closing a replacement", () => {
    setup(); const c = connection(); const previousSession = c.intent({ kind: "escape" });
    connection(); const previousRevision = c.intent({ kind: "escape" });
    send(c, { kind: "selectPort", side: "out", name: "x" });
    expect(c.dispatch(previousSession).status).toBe("stale");
    expect(c.dispatch(previousRevision).status).toBe("stale");
    act(() => diagram.updateElementById("a", "Externally renamed", "a", "explicit"));
    const intent = c.intent({ kind: "escape" }); const snapshot = c.getSnapshot();
    for (const malformed of [
      { ...intent, extra: true },
      { ...intent, draftRevision: -1 },
      { ...intent, command: { kind: "escape", extra: true } },
      { ...intent, document: { ...intent.document, revision: "bad" } },
    ]) expect(c.dispatch(malformed as never).status).toBe("invalid");
    expect(c.dispatch({ ...intent, document: version(diagram) }).status).toBe("stale");
    expect(c.getSnapshot()).toBe(snapshot);
    expect(snapshot).toMatchObject({ open: true, selected: { side: "out", name: "x" } });
  });

  it("selects either side first, keeps fan-out armed, toggles existing pairs, and escapes before closing", () => {
    setup(); const c = connection(); const before = diagram.getDocumentState()!.revision;
    act(() => {
      c.dispatch(c.intent({ kind: "selectPort", side: "in", name: "p" }));
      c.dispatch(c.intent({ kind: "selectPort", side: "out", name: "x" }));
      c.dispatch(c.intent({ kind: "selectPort", side: "out", name: "y" }));
    });
    expect(c.getSnapshot().connections).toHaveLength(2); expect(c.getSnapshot().selected).toEqual({ side: "in", name: "p" });
    send(c, { kind: "selectPort", side: "out", name: "x" }); expect(c.getSnapshot().connections).toEqual([{ outputName: "y", inputName: "p" }]);
    expect(diagram.getDocumentState()!.revision).toBe(before + 3);
    send(c, { kind: "escape" }); expect(c.getSnapshot()).toMatchObject({ open: true, selected: null });
    send(c, { kind: "escape" }); expect(c.getSnapshot().open).toBe(false);
    expect(diagram.getCurrentModel()!.findElement("a")!.conn).toHaveLength(1);
  });

  it("publishes undeclared legacy endpoints and removes an exact wire in one transaction", () => {
    const data = model(); data.findElement("a")!.addConnection("b", "legacy", "missing"); setup(data); const c = connection();
    expect(c.getSnapshot().outputs.find(p => p.name === "legacy")).toMatchObject({ undeclared: true, wireCount: 1 });
    const before = diagram.getDocumentState()!.revision;
    send(c, { kind: "removePair", outputName: "legacy", inputName: "missing" });
    expect(c.getSnapshot().connections).toEqual([]); expect(diagram.getDocumentState()!.revision).toBe(before + 1);
    act(() => diagram.undo()); expect(diagram.getCurrentModel()!.findElement("a")!.conn).toHaveLength(1);
    expect(send(c, { kind: "selectPort", side: "out", name: "x" }).status).toBe("stale");
  });

  it.each(["driver", "solver"])("batch-removes mismatched legacy %s pairs in one undo entry then accepts its next live intent", type => {
    const data = model(); const source = data.findElement("a")!; source.type = type;
    source.addConnection("b", "old1", "p"); source.addConnection("b", "old2", "p"); setup(data); const c = connection();
    const before = diagram.getDocumentState()!.revision;
    send(c, { kind: "selectPort", side: "in", name: "p" });
    expect(diagram.getDocumentState()!.revision).toBe(before + 1); expect(c.getSnapshot().connections).toEqual([]);
    send(c, { kind: "selectPort", side: "in", name: "q" }); expect(c.getSnapshot().connections).toEqual([{ outputName: "q", inputName: "q" }]);
    send(c, { kind: "cancel" }); act(() => diagram.undo()); expect(diagram.getCurrentModel()!.findElement("a")!.conn).toHaveLength(0);
    act(() => diagram.undo()); expect(diagram.getCurrentModel()!.findElement("a")!.conn.map(p => p.outputName)).toEqual(["old1", "old2"]);
  });

  it("rejects same-turn external mutations and replaced endpoints with reused IDs", () => {
    setup(); const c = connection(); const intent = c.intent({ kind: "selectPort", side: "out", name: "x" });
    act(() => { diagram.toggleCollapsed("g"); expect(c.dispatch(intent).status).toBe("stale"); });
    expect(c.getSnapshot().stale).toBe(true);
    act(() => diagram.setN2Data(model())); expect(c.getSnapshot().open).toBe(false);
  });
});

describe("existing process draft", () => {
  it("rejects stale array-index targets before opening or saving/deleting, even in one turn", () => {
    setup(); const target = { document: version(diagram)!, index: 0 }; const c = process(1); const save = c.intent({ kind: "commit" });
    act(() => { diagram.removeProcess(0); expect(c.dispatch(save).status).toBe("stale"); });
    expect(drafts.process.begin(target)).toBe(false);
    expect(send(c, { kind: "delete" }).status).toBe("stale"); expect(diagram.getCurrentModel()!.processes).toEqual([{ steps: ["b", "a"], arrow: false }]);
  });

  it("preserves nonadjacent repeats, rejects adjacent repeats, and saves/deletes each as one transaction", () => {
    setup(); const c = process(); const before = diagram.getDocumentState()!.revision;
    send(c, { kind: "addStep" }); send(c, { kind: "setStep", occurrence: 2, elementId: "a" }); expect(c.getSnapshot().canCommit).toBe(true);
    send(c, { kind: "setStep", occurrence: 1, elementId: "a" }); expect(c.getSnapshot().rows[1].issue).toBe("adjacent-repeat"); expect(send(c, { kind: "commit" }).status).toBe("invalid");
    send(c, { kind: "setStep", occurrence: 1, elementId: "b" }); send(c, { kind: "setArrow", value: false }); send(c, { kind: "commit" });
    expect(diagram.getDocumentState()!.revision).toBe(before + 1); expect(diagram.getCurrentModel()!.processes[0]).toEqual({ steps: ["a", "b", "a"], arrow: false });
    process(); send(c, { kind: "delete" }); expect(diagram.getDocumentState()!.revision).toBe(before + 2);
    act(() => diagram.undo()); expect(diagram.getCurrentModel()!.processes[0].steps).toEqual(["a", "b", "a"]);
  });

  it("reads legacy container and missing steps without normalization; expands/removes and enforces minimum", () => {
    const data = model(); data.processes[0].steps = ["a", "g", "ghost"]; setup(data); const c = process();
    expect(c.getSnapshot().rows.map(r => r.issue)).toEqual([null, "container", "missing"]);
    expect(c.getSnapshot().choices.map(e => e.id)).not.toContain("g"); expect(c.getSnapshot().canCommit).toBe(false);
    send(c, { kind: "expandStep", occurrence: 1 }); expect(c.getSnapshot().steps).toEqual(["a", "c", "ghost"]);
    send(c, { kind: "removeStep", occurrence: 2 }); expect(c.getSnapshot().canCommit).toBe(true);
    expect(send(c, { kind: "removeStep", occurrence: 1 }).status).toBe("invalid");
    send(c, { kind: "cancel" }); expect(diagram.getCurrentModel()!.processes[0].steps).toEqual(["a", "g", "ghost"]);
  });

  it("removes an empty legacy container, permits repair below two steps, and cancels without document changes", () => {
    const data = model(); data.findElement("g")!.children = []; data.processes[0].steps = ["a", "g"]; setup(data); const c = process();
    const before = diagram.getDocumentState(); send(c, { kind: "expandStep", occurrence: 1 }); expect(c.getSnapshot().steps).toEqual(["a"]); expect(c.getSnapshot().canCommit).toBe(false);
    send(c, { kind: "addStep" }); send(c, { kind: "setStep", occurrence: 1, elementId: "b" }); expect(c.getSnapshot().canCommit).toBe(true);
    send(c, { kind: "cancel" }); expect(diagram.getDocumentState()).toEqual(before);
  });

  it("closes on replacement and cannot delete a new process occupying the same index", () => {
    setup(); const c = process(); const intent = c.intent({ kind: "delete" });
    act(() => { diagram.setN2Data(model()); expect(c.dispatch(intent).status).toBe("stale"); });
    expect(c.getSnapshot().open).toBe(false); expect(diagram.getCurrentModel()!.processes).toHaveLength(2);
  });
});

it("disposes non-React controllers without leaving accepted handlers", () => {
  setup(); const c = createElementDraft(diagram); c.begin({ elementId: "a" }); const before = diagram.getDocumentState(); c.dispose();
  expect(c.dispatch(c.intent({ kind: "commit" })).status).toBe("invalid"); expect(c.begin({})).toBe(false); expect(diagram.getDocumentState()).toEqual(before);
});


it("freezes the explicit form DTO and command fixtures for native consumers", () => {
  setup();
  act(() => {
    drafts.element.begin({});
    drafts.element.dispatch(drafts.element.intent({ kind: "setName", value: "New Element" }));
    drafts.element.dispatch(drafts.element.intent({ kind: "addPort", side: "input", name: " temperature " }));
    drafts.connection.begin("a", "b");
    drafts.connection.dispatch(drafts.connection.intent({ kind: "selectPort", side: "out", name: "x" }));
    drafts.process.begin({ document: version(diagram)!, index: 0 });
  });
  for (const [key, controller] of Object.entries({ element: drafts.element, connection: drafts.connection, process: drafts.process })) {
    // The wire form of the element draft leaves out the version (see nativeElementDraft).
    const snapshot = key === "element" ? nativeElementDraft(controller.getSnapshot() as ElementDraftSnapshot) : controller.getSnapshot();
    expect(JSON.parse(JSON.stringify({ ...snapshot, draftId: `${key}-fixture`, document: { documentId: "document-fixture", revision: 1 } }).split(snapshot.document!.documentId).join("document-fixture"))).toEqual(fixtures.snapshots[key as keyof typeof fixtures.snapshots]);
  }
  const validators = { element: isElementDraftCommand, connection: isConnectionDraftCommand, process: isProcessDraftCommand };
  for (const key of ["element", "connection", "process"] as const) {
    for (const intent of fixtures.intents[key]) expect(validators[key](intent.command)).toBe(true);
    expect(validators[key]({ kind: "unknown" })).toBe(false);
    expect(validators[key]({ kind: "commit", extra: true })).toBe(false);
  }
});
