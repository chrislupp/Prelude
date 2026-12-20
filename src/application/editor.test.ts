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

import { describe, expect, it, vi } from "vitest";
import { convert } from "mdo-n2";
import { createEditorService, isEditorIntent } from "./editor";
import type { EditorCanvasAdapter, EditorCommand, EditorDependencies } from "./editor";
import type { DocumentState } from "./document";
import { createNavigationService } from "./navigation";
import contract from "../../docs/plans/fixtures/native-editor.json";

function setup() {
  let model = convert({ disciplines: [
    { id: "a", name: "Alpha", type: "explicit" },
    { id: "g", name: "Group", type: "group", disciplines: [
      { id: "b", name: "Beta", type: "explicit" },
      { id: "c", name: "Gamma", type: "explicit" },
    ] },
  ] }).data;
  let state: DocumentState = { documentId: "doc-1", revision: 1, filePath: "/documents/Example.json", dirty: false, savedRevision: 1 };
  let blocked = false;
  let past = 0;
  let future = 0;
  const change = (dirty = true) => { state = { ...state, revision: state.revision + 1, dirty: state.dirty || dirty }; };
  const navigation = createNavigationService({ route: "/diagram", key: "start", settingsOrigin: null }, vi.fn());
  const deps: EditorDependencies = {
    getDocumentState: () => ({ ...state }),
    isDocumentCurrent: version => version.documentId === state.documentId && version.revision === state.revision,
    readModel: () => model,
    history: () => ({ canUndo: past > 0, canRedo: future > 0 }),
    saveDocument: vi.fn(async () => null),
    hasPendingDocumentSaves: () => false,
    undo: vi.fn(() => { if (past > 0) { past--; future++; change(); } }),
    redo: vi.fn(() => { if (future > 0) { future--; past++; change(); } }),
    addProcess: vi.fn(() => { past++; future = 0; change(); }),
    wrapInContainer: vi.fn(() => { past++; future = 0; change(); }),
    canSaveGroup: () => true,
    problemCounts: () => ({ error: 1, warning: 2, note: 3 }),
    navigation,
  };
  const service = createEditorService(deps);
  const reset = vi.fn();
  const adapter: EditorCanvasAdapter = { documentId: state.documentId, blocked: () => blocked, summary: () => ({ zoom: 1, activeViewId: null }), reset, requestSaveGroup: vi.fn() };
  const detach = service.registerCanvas(adapter);
  const send = (command: EditorCommand) => service.dispatch(service.intent(command));
  return {
    service, send, deps, adapter, detach, reset, navigation,
    setBlocked: (value: boolean) => { blocked = value; service.refresh(); },
    replace: () => { state = { ...state, documentId: "doc-2", revision: 1 }; },
    change, get model() { return model; },
    deleteB: () => { model.findElement("g")!.children.splice(0, 1); change(); },
    collapse: () => { model.findElement("g")!.collapsed = true; change(false); },
    empty: () => { model = convert({ disciplines: [] }).data; change(); },
  };
}
function deferred() {
  let resolve!: (value: null) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<null>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

describe("editor controller", () => {
  it("blocks both document save commands for a tutorial", async () => {
    const { service, deps, send } = setup();
    const practice = { ...deps.getDocumentState()!, isTutorial: true };
    vi.spyOn(deps, "getDocumentState").mockReturnValue(practice);
    service.refresh();
    expect(service.getSnapshot()).toMatchObject({ canSave: false, canSaveAs: false, canNavigate: true });
    expect((await send({ kind: "save" })).status).toBe("blocked");
    expect((await send({ kind: "saveAs" })).status).toBe("blocked");
    expect(deps.saveDocument).not.toHaveBeenCalled();
  });

  it("publishes camera readouts without invalidating otherwise current commands", async () => {
    const { service, adapter } = setup();
    const intent = service.intent({ kind: "setMode", mode: "select" });
    const before = service.getSnapshot();
    vi.spyOn(adapter, "summary").mockReturnValue({ zoom: 1.25, activeViewId: null }); service.refresh();
    expect(service.getSnapshot()).not.toBe(before);
    expect(service.getSnapshot().canvas.zoom).toBe(1.25);
    expect(service.getSnapshot().stateRevision).toBe(before.stateRevision);
    expect((await service.dispatch(intent)).status).toBe("applied");
    expect((await service.dispatch(intent)).status).toBe("stale");
  });
  it("refreshes a route acknowledgment missed before the first subscriber attaches", async () => {
    const { service, navigation } = setup();
    await navigation.request({ kind: "route", to: "/types" });
    service.refresh();
    expect(service.getSnapshot().enabled).toBe(false);
    navigation.observe({ route: "/types", key: "types", settingsOrigin: null });
    const unsubscribe = service.subscribe(vi.fn());
    expect(service.getSnapshot().enabled).toBe(true);
    const intent = service.intent({ kind: "navigate", to: "settings" });
    expect((await service.dispatch(intent)).status).toBe("applied");
    unsubscribe();
  });

  it("freezes representative wire fixtures against the exported snapshot and intent contract", () => {
    const { service } = setup();
    expect(service.getSnapshot()).toEqual(contract.snapshots.ready);
    expect(contract.intents.every(isEditorIntent)).toBe(true);
    expect(contract.snapshots.processDraft.processDraft.steps.map(step => step.id)).toEqual(["a", "b", "c", "a"]);
    expect(contract.snapshots.detached).toMatchObject({ canvasAttached: false, canSetMode: false, canSaveGroup: false });
  });

  it("publishes stable frozen detached JSON and rejects malformed/extra wire fields", async () => {
    const { service, model } = setup();
    const first = service.getSnapshot();
    service.refresh();
    expect(service.getSnapshot()).toBe(first);
    expect(JSON.parse(JSON.stringify(first))).toEqual(first);
    expect(Object.isFrozen(first.problems.counts)).toBe(true);
    const intent = service.intent({ kind: "save" });
    expect(isEditorIntent(intent)).toBe(true);
    expect(isEditorIntent({ ...intent, command: { kind: "save", model } })).toBe(false);
    expect(isEditorIntent({ ...intent, command: { kind: "setMode", mode: "arbitrary" } })).toBe(false);
    expect(isEditorIntent({ ...intent, command: { kind: "removeProcessStep", occurrence: -1 } })).toBe(false);
    expect(isEditorIntent({ ...intent, document: { ...intent.document, path: "secret" } })).toBe(false);
    expect((await service.dispatch({ ...intent, command: { kind: "eval" } } as never)).status).toBe("invalid");
  });

  it("sequences modes, repeated process visits and occurrence removal synchronously", async () => {
    const { service, send, deps } = setup();
    // Deliberately do not await between these commands, as with a native event burst.
    void send({ kind: "setMode", mode: "processes" });
    void send({ kind: "addProcessStep", elementId: "a" });
    void send({ kind: "addProcessStep", elementId: "a" });
    void send({ kind: "addProcessStep", elementId: "g" });
    void send({ kind: "addProcessStep", elementId: "a" });
    expect(service.getSnapshot().processDraft.steps.map(s => s.id)).toEqual(["a", "b", "c", "a"]);
    expect(service.getSnapshot().processDraft.steps.map(s => s.occurrence)).toEqual([0, 1, 2, 3]);
    const staleOccurrence = service.intent({ kind: "removeProcessStep", occurrence: 3 });
    void send({ kind: "removeProcessStep", occurrence: 1 });
    expect((await service.dispatch(staleOccurrence)).status).toBe("stale");
    expect(service.getSnapshot().processDraft.steps.map(s => s.id)).toEqual(["a", "c", "a"]);
    void send({ kind: "setProcessArrowheads", value: false });
    void send({ kind: "undo" });
    expect(deps.undo).not.toHaveBeenCalled();
    expect(service.getSnapshot().processDraft.steps.map(s => s.id)).toEqual(["a", "c"]);
    void send({ kind: "redo" });
    expect(deps.redo).toHaveBeenCalledOnce();
    expect((await send({ kind: "commitProcess" })).status).toBe("applied");
    expect(deps.addProcess).toHaveBeenCalledExactlyOnceWith(["a", "c"], false);
    expect(service.getSnapshot().processDraft.steps).toEqual([]);
    expect(service.getSnapshot().canUndo).toBe(true);
    void send({ kind: "undo" });
    expect(service.getSnapshot().canRedo).toBe(true);
    void send({ kind: "redo" });
    expect(service.getSnapshot().canRedo).toBe(false);
    void send({ kind: "addProcessStep", elementId: "a" });
    void send({ kind: "cancelProcess" });
    expect(service.getSnapshot().processDraft.steps).toEqual([]);
    expect(deps.addProcess).toHaveBeenCalledOnce();
  });

  it("merges neighbors when removing an occurrence and clears drafts when leaving mode", () => {
    const { service, send } = setup();
    void send({ kind: "setMode", mode: "processes" });
    for (const elementId of ["a", "b", "a"]) void send({ kind: "addProcessStep", elementId });
    void send({ kind: "removeProcessStep", occurrence: 1 });
    expect(service.getSnapshot().processDraft.steps.map(s => s.id)).toEqual(["a"]);
    void send({ kind: "setMode", mode: "pan" });
    expect(service.getSnapshot().processDraft.steps).toEqual([]);
  });

  it("rejects stale document and feature revisions before any mutation", async () => {
    const { service, send, deps, change, replace, reset } = setup();
    const oldState = service.intent({ kind: "setMode", mode: "export" });
    void send({ kind: "setMode", mode: "select" });
    expect((await service.dispatch(oldState)).status).toBe("stale");
    const oldRevision = service.intent({ kind: "save" });
    change();
    expect((await service.dispatch(oldRevision)).status).toBe("stale");
    const oldDocument = service.intent({ kind: "wrap", type: "group" });
    replace();
    expect((await service.dispatch(oldDocument)).status).toBe("stale");
    expect(deps.saveDocument).not.toHaveBeenCalled();
    expect(deps.wrapInContainer).not.toHaveBeenCalled();
    expect(reset).toHaveBeenCalledOnce();
    expect(service.getSnapshot().mode).toBe("pan");
    expect(service.getSnapshot().canvasAttached).toBe(false);
  });

  it("drops hidden/deleted selection and deleted draft steps without making collapse dirty", () => {
    const h = setup();
    void h.send({ kind: "setMode", mode: "select" });
    void h.send({ kind: "toggleSelection", elementId: "b" });
    void h.send({ kind: "toggleSelection", elementId: "a" });
    const detached = h.service.getSnapshot();
    h.collapse(); h.service.refresh();
    expect(h.service.getSnapshot().selection.map(el => el.id)).toEqual(["a"]);
    expect(h.service.getSnapshot().document?.dirty).toBe(false);
    expect(detached.selection.map(el => el.id)).toEqual(["a", "b"]);
    void h.send({ kind: "setMode", mode: "processes" });
    void h.send({ kind: "addProcessStep", elementId: "g" });
    h.deleteB(); h.service.refresh();
    expect(h.service.getSnapshot().processDraft.steps.map(s => s.id)).toEqual(["c"]);
    h.empty(); h.service.refresh();
    expect(h.service.getSnapshot().selection).toEqual([]);
    expect(h.service.getSnapshot().processDraft.steps).toEqual([]);
  });

  it("wraps a mixed-depth selection once with collision-free naming", async () => {
    const { service, send, deps } = setup();
    void send({ kind: "setMode", mode: "select" });
    void send({ kind: "toggleSelection", elementId: "a" });
    void send({ kind: "toggleSelection", elementId: "b" });
    expect((await send({ kind: "wrap", type: "group" })).status).toBe("applied");
    expect(deps.wrapInContainer).toHaveBeenCalledExactlyOnceWith(["a", "b"], "group", "Group 1", "group_1");
    expect(service.getSnapshot().selection).toEqual([]);
  });

  it("captures Save Group from the synchronous document and prunes deleted selected IDs", async () => {
    const h = setup();
    void h.send({ kind: "setMode", mode: "select" });
    void h.send({ kind: "toggleSelection", elementId: "b" });
    h.deleteB(); h.service.refresh();
    expect(h.service.getSnapshot().selection).toEqual([]);
    void h.send({ kind: "toggleSelection", elementId: "g" });
    expect((await h.send({ kind: "requestSaveGroup" })).status).toBe("applied");
    const snapshot = vi.mocked(h.adapter.requestSaveGroup!).mock.calls[0][0];
    expect(snapshot.json.disciplines[0].disciplines?.map(el => el.id)).toEqual(["c"]);
    h.model.findElement("c")!.name = "New name";
    expect(snapshot.json.disciplines[0].disciplines?.[0].name).toBe("Gamma");
  });

  it("uses owner tokens for detach and disables canvas-only commands without a matching scene", async () => {
    const { service, send, adapter, detach } = setup();
    const detachNew = service.registerCanvas({ ...adapter, summary: () => ({ zoom: 2, activeViewId: "view-1" }) });
    detach();
    expect(service.getSnapshot().canvas.zoom).toBe(2);
    void send({ kind: "setMode", mode: "select" });
    void send({ kind: "toggleSelection", elementId: "g" });
    expect(service.getSnapshot().canSaveGroup).toBe(true);
    detachNew();
    expect(service.getSnapshot().canSetMode).toBe(false);
    expect(service.getSnapshot().canSaveGroup).toBe(false);
    expect(service.getSnapshot().problems.canToggle).toBe(false);
    expect((await send({ kind: "requestSaveGroup" })).status).toBe("blocked");
    expect((await send({ kind: "setMode", mode: "pan" })).status).toBe("blocked");
  });

  it("reconciles replacement before detaching or overwriting the old scene and ignores stale cleanup", () => {
    const h = setup();
    h.setBlocked(true);
    h.replace();
    const resetNew = vi.fn();
    const detachNew = h.service.registerCanvas({ ...h.adapter, documentId: "doc-2", blocked: () => false, reset: resetNew });
    expect(h.reset).toHaveBeenCalledOnce();
    expect(resetNew).not.toHaveBeenCalled();
    h.detach();
    expect(h.service.getSnapshot()).toMatchObject({ canvasAttached: true, modal: false });
    expect(resetNew).not.toHaveBeenCalled();
    detachNew();
    expect(h.service.getSnapshot().canvasAttached).toBe(false);
  });

  it("cannot clear a newer owner installed by a replacement refresh listener during cleanup", () => {
    const h = setup();
    const resetNew = vi.fn();
    let attached = false;
    h.service.subscribe(() => {
      if (attached || h.service.getSnapshot().document?.documentId !== "doc-2") return;
      attached = true;
      h.service.registerCanvas({ ...h.adapter, documentId: "doc-2", reset: resetNew });
    });
    h.replace();
    h.detach();
    expect(h.reset).toHaveBeenCalledOnce();
    expect(resetNew).not.toHaveBeenCalled();
    expect(h.service.getSnapshot().canvasAttached).toBe(true);
  });

  it("reads live navigation blocking without publication and retains its own operation lock", async () => {
    const h = setup();
    let pending = false;
    let modal = false;
    vi.spyOn(h.deps, "hasPendingDocumentSaves").mockImplementation(() => pending);
    h.service.registerCanvas({ ...h.adapter, blocked: () => modal });
    const listener = vi.fn();
    h.service.subscribe(listener);
    const before = h.service.getSnapshot();
    expect(h.service.isNavigationBlocked()).toBe(false);
    pending = true;
    expect(h.service.isNavigationBlocked()).toBe(true);
    pending = false; modal = true;
    expect(h.service.isNavigationBlocked()).toBe(true);
    modal = false;
    expect(h.service.isNavigationBlocked()).toBe(false);
    expect(h.service.getSnapshot()).toBe(before);
    expect(listener).not.toHaveBeenCalled();
    const save = deferred();
    vi.mocked(h.deps.saveDocument).mockReturnValueOnce(save.promise);
    const saving = h.send({ kind: "save" });
    expect(h.service.isNavigationBlocked()).toBe(true);
    save.resolve(null);
    await saving;
    expect(h.service.isNavigationBlocked()).toBe(false);
  });

  it("guards modal commands and coordinates Export, Problems and Views", async () => {
    const { service, send, setBlocked, navigation } = setup();
    setBlocked(true);
    for (const command of [{ kind: "save" }, { kind: "undo" }, { kind: "setMode", mode: "select" }, { kind: "navigate", to: "settings" }] as const) {
      expect((await send(command)).status).toBe("blocked");
    }
    expect(navigation.getSnapshot().busy).toBe(false);
    setBlocked(false);
    void send({ kind: "toggleViews" });
    expect(service.getSnapshot().views.open).toBe(true);
    void send({ kind: "toggleProblems" });
    expect(service.getSnapshot().views.open).toBe(false);
    void send({ kind: "setMode", mode: "export" });
    expect(service.getSnapshot().problems.open).toBe(false);
    void send({ kind: "toggleProblems" });
    expect(service.getSnapshot().mode).toBe("pan");
    expect(service.getSnapshot().problems.open).toBe(true);
    expect((await send({ kind: "navigate", to: "settings" })).status).toBe("applied");
  });

  it("locks save synchronously, retains errors and newer edits, and returns final state revision", async () => {
    const { service, send, deps, change } = setup();
    const save = deferred();
    vi.mocked(deps.saveDocument).mockReturnValue(save.promise);
    const saving = send({ kind: "saveAs" });
    expect(service.getSnapshot().busy).toBe(true);
    expect((await send({ kind: "save" })).status).toBe("blocked");
    expect(deps.saveDocument).toHaveBeenCalledExactlyOnceWith(true);
    change();
    save.reject(new Error("Disk is full"));
    const result = await saving;
    expect(result.status).toBe("failed");
    expect(result.stateRevision).toBe(service.getSnapshot().stateRevision);
    expect(service.getSnapshot()).toMatchObject({ busy: false, error: "Disk is full", document: { dirty: true, revision: 2 } });
    service.refresh();
    expect(service.getSnapshot().error).toBe("Disk is full");
    vi.mocked(deps.saveDocument).mockResolvedValue(null);
    expect((await send({ kind: "save" })).status).toBe("cancelled");
    expect(service.getSnapshot().error).toBeNull();
  });

  it("cannot let a previous document's late save clear the new save lock or leak an error", async () => {
    const { service, send, deps, replace } = setup();
    const old = deferred(); const next = deferred();
    vi.mocked(deps.saveDocument).mockReturnValueOnce(old.promise).mockReturnValueOnce(next.promise);
    const first = send({ kind: "save" });
    replace(); service.refresh();
    const second = send({ kind: "save" });
    old.reject(new Error("old file failure"));
    expect((await first).status).toBe("stale");
    expect(service.getSnapshot()).toMatchObject({ busy: true, error: null });
    next.resolve(null);
    expect((await second).status).toBe("cancelled");
    expect(service.getSnapshot().busy).toBe(false);
  });

  it("retains same-document detour state, clears replacement state, and tears down subscriptions", async () => {
    const { service, send, navigation, detach, replace } = setup();
    const listener = vi.fn(); const unsubscribe = service.subscribe(listener);
    void send({ kind: "setMode", mode: "processes" });
    void send({ kind: "addProcessStep", elementId: "a" });
    detach();
    navigation.observe({ route: "/settings", settingsOrigin: "/diagram", key: "settings" });
    expect(service.getSnapshot().enabled).toBe(false);
    expect(service.getSnapshot().processDraft.steps).toHaveLength(1);
    navigation.observe({ route: "/diagram", settingsOrigin: null, key: "back" });
    expect(service.getSnapshot().processDraft.steps).toHaveLength(1);
    replace(); service.refresh();
    expect(service.getSnapshot().processDraft.steps).toEqual([]);
    unsubscribe(); service.dispose(); listener.mockClear();
    navigation.observe({ route: "/", settingsOrigin: null, key: "end" });
    expect(listener).not.toHaveBeenCalled();
    expect((await send({ kind: "save" })).status).toBe("blocked");
  });
});
