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

import { describe, it, expect, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { Fragment, StrictMode } from "react";
import type { ReactNode } from "react";
import { N2Data, N2Element, N2Template } from "mdo-n2";
import { DiagramProvider, useDiagram } from "./DiagramContext";
import type { GroupFileJSON } from "../utils/groupSnapshot";
import { setTemplateMetadata, templateMetadata } from "../utils/templateMetadata";
import { elementVersion, resolveElementVersion } from "../utils/elementVersion";
import { serializeN2Data } from "../utils/diagramFile";

const save = vi.hoisted(() => vi.fn());
vi.mock("../application/documentFiles", () => ({ saveDocumentSnapshot: save }));

const wrapper = ({ children }: { children: ReactNode }) => <DiagramProvider>{children}</DiagramProvider>;

function setup() {
  const hook = renderHook(() => useDiagram(), { wrapper });
  act(() => hook.result.current.setN2Data(new N2Data()));
  return hook;
}

describe("document save observations", () => {
  it.each(["saved", "cancelled", "failed"])("notifies with current pending state when enqueued and %s", async outcome => {
    save.mockReset();
    const { result } = setup();
    const api = result.current;
    let finish!: (value: string | null) => void;
    let fail!: (error: Error) => void;
    save.mockImplementationOnce(() => new Promise((resolve, reject) => { finish = resolve; fail = reject; }));
    const states: boolean[] = [];
    api.subscribeDocumentSaves(() => states.push(api.hasPendingDocumentSaves()));
    expect(states).toEqual([]);
    const pending = api.saveDocument();
    const error = new Error("disk full");
    const settled = outcome === "failed" ? expect(pending).rejects.toBe(error) : pending;
    expect(states).toEqual([true]);
    await act(async () => {
      if (outcome === "failed") fail(error);
      else finish(outcome === "saved" ? "/d/saved.json" : null);
      await settled;
    });
    expect(states).toEqual([true, false]);
    expect(result.current.subscribeDocumentSaves).toBe(api.subscribeDocumentSaves);
  });

  it("keeps overlapping requests pending through each settlement and lets observers drain the assigned queue", async () => {
    save.mockReset();
    const { result } = setup();
    const api = result.current;
    let finishFirst!: (value: null) => void;
    let finishSecond!: (value: null) => void;
    save.mockImplementationOnce(() => new Promise(resolve => { finishFirst = resolve; }))
      .mockImplementationOnce(() => new Promise(resolve => { finishSecond = resolve; }));
    const states: boolean[] = [];
    let drained = false;
    let draining!: Promise<void>;
    api.subscribeDocumentSaves(() => {
      states.push(api.hasPendingDocumentSaves());
      draining ??= api.waitForDocumentSaves().then(() => { drained = true; });
    });
    const first = api.saveDocument();
    const second = api.saveDocument();
    expect(save).toHaveBeenCalledTimes(1);
    expect(states).toEqual([true, true]);
    await act(async () => { finishFirst(null); await first; });
    expect(save).toHaveBeenCalledTimes(2);
    expect(states).toEqual([true, true, true]);
    expect(drained).toBe(false);
    await act(async () => { finishSecond(null); await second; await draining; });
    expect(states).toEqual([true, true, true, false]);
    expect(drained).toBe(true);
  });

  it("isolates throwing listeners and supports repeated cleanup and resubscription", async () => {
    save.mockReset();
    const { result } = setup();
    const api = result.current;
    const broken = vi.fn(() => { throw new Error("observer failed"); });
    const observer = vi.fn();
    const unsubscribe = api.subscribeDocumentSaves(broken);
    const stop = api.subscribeDocumentSaves(observer);
    stop(); stop();
    const stopAgain = api.subscribeDocumentSaves(observer);
    save.mockResolvedValueOnce("/d/saved.json");
    await act(async () => { expect(await api.saveDocument()).toMatchObject({ path: "/d/saved.json", acknowledgment: "saved" }); });
    expect(broken).toHaveBeenCalledTimes(2);
    expect(observer).toHaveBeenCalledTimes(2);
    unsubscribe(); unsubscribe(); stopAgain(); stopAgain();
    save.mockRejectedValueOnce(new Error("disk full"));
    await expect(api.saveDocument()).rejects.toThrow("disk full");
    expect(broken).toHaveBeenCalledTimes(2);
    expect(observer).toHaveBeenCalledTimes(2);
  });
});

describe.each([false, true])("synchronous model reader (StrictMode: %s)", strict => {
  const Wrapper = strict ? StrictMode : Fragment;
  const readerWrapper = ({ children }: { children: ReactNode }) => <Wrapper><DiagramProvider>{children}</DiagramProvider></Wrapper>;

  it("returns the exact irregular model immediately on replacement and clearing with stable accessor identity", () => {
    const { result } = renderHook(() => useDiagram(), { wrapper: readerWrapper });
    const read = result.current.getCurrentModel;
    expect(read()).toBeNull();
    const model = new N2Data();
    const a = new N2Element("A", "a", "explicit");
    a.templateId = "container";
    model.disciplines = [a];
    model.templates = [new N2Template("container", "Container", "group")];
    act(() => {
      result.current.setN2Data(model);
      expect(result.current.n2Data).toBeNull(); // React has not acknowledged the replacement.
      expect(read()).toBe(model);
      expect(read()?.findElement("a")?.type).toBe("explicit");
      const state = result.current.getDocumentState();
      const serialized = result.current.captureDocumentSnapshot();
      read(); read();
      expect(result.current.getDocumentState()).toEqual(state);
      expect(result.current.captureDocumentSnapshot()).toEqual(serialized);
      expect(result.current.getHistoryState()).toEqual({ canUndo: false, canRedo: false });
    });
    expect(result.current.getCurrentModel).toBe(read);
    act(() => {
      result.current.setN2Data(null);
      expect(read()).toBeNull();
      expect(result.current.n2Data).toBe(model);
    });
    expect(result.current.getCurrentModel).toBe(read);
  });

  it("follows mutations and history in the same turn without waiting for React", () => {
    const { result } = renderHook(() => useDiagram(), { wrapper: readerWrapper });
    const read = result.current.getCurrentModel;
    act(() => {
      result.current.addElement("A", "a", "explicit");
      expect(result.current.n2Data).toBeNull();
      expect(read()?.disciplines.map(el => el.id)).toEqual(["a"]);
      const previous = read();
      result.current.addElement("B", "b", "explicit");
      expect(read()).not.toBe(previous);
      expect(read()?.disciplines.map(el => el.id)).toEqual(["a", "b"]);
      result.current.undo();
      expect(read()?.disciplines.map(el => el.id)).toEqual(["a"]);
      result.current.redo();
      expect(read()?.disciplines.map(el => el.id)).toEqual(["a", "b"]);
    });
    expect(result.current.getCurrentModel).toBe(read);
    expect(read()).toBe(result.current.n2Data);
  });
});

it("opens, replaces and creates documents with getRandomValues-only browser crypto", () => {
  const getRandomValues = vi.fn(crypto.getRandomValues.bind(crypto));
  vi.stubGlobal("crypto", { getRandomValues });
  try {
    const { result } = setup();
    const opened = result.current.getDocumentState()!;
    act(() => result.current.setN2Data(new N2Data()));
    const replaced = result.current.getDocumentState()!;
    expect(result.current.isDocumentCurrent(opened)).toBe(false);
    act(() => {
      result.current.setN2Data(null);
      result.current.addElement("New", "new", "explicit");
    });
    const created = result.current.getDocumentState()!;
    expect(new Set([opened.documentId, replaced.documentId, created.documentId]).size).toBe(3);
    expect(created.dirty).toBe(true);
    expect(getRandomValues).toHaveBeenCalledTimes(3);
  } finally {
    vi.unstubAllGlobals();
  }
});

describe("undo/redo", () => {
  it("reads current history within one event turn and resets on replacement", () => {
    const { result } = setup();
    const read = result.current.getHistoryState;
    const initial = read();
    act(() => {
      const commands = result.current;
      commands.addElement("A", "a", "explicit");
      expect(read()).toEqual({ canUndo: true, canRedo: false });
      expect(initial).toEqual({ canUndo: false, canRedo: false });
      commands.undo();
      expect(read()).toEqual({ canUndo: false, canRedo: true });
      commands.redo();
      expect(read()).toEqual({ canUndo: true, canRedo: false });
      commands.undo();
      commands.addElement("B", "b", "explicit");
      expect(read()).toEqual({ canUndo: true, canRedo: false });
      commands.setN2Data(new N2Data());
      expect(read()).toEqual({ canUndo: false, canRedo: false });
      commands.addElement("C", "c", "explicit");
      commands.setN2Data(null);
      expect(read()).toEqual({ canUndo: false, canRedo: false });
    });
    expect(result.current.getHistoryState).toBe(read);
    const detached = read();
    detached.canUndo = true;
    expect(read().canUndo).toBe(false);
  });

  it("starts with no history", () => {
    const { result } = setup();
    expect(result.current.canUndo).toBe(false);
    expect(result.current.canRedo).toBe(false);
  });

  it("undoes and redoes element additions", () => {
    const { result } = setup();
    act(() => result.current.addElement("Optimizer", "opt", "driver"));
    act(() => result.current.addElement("Aerodynamics", "aero", "explicit"));
    expect(result.current.n2Data?.disciplines.map((d) => d.id)).toEqual(["opt", "aero"]);
    expect(result.current.canUndo).toBe(true);

    act(() => result.current.undo());
    expect(result.current.n2Data?.disciplines.map((d) => d.id)).toEqual(["opt"]);
    expect(result.current.canRedo).toBe(true);

    act(() => result.current.undo());
    expect(result.current.n2Data?.disciplines).toEqual([]);
    expect(result.current.canUndo).toBe(false);

    act(() => result.current.redo());
    act(() => result.current.redo());
    expect(result.current.n2Data?.disciplines.map((d) => d.id)).toEqual(["opt", "aero"]);
    expect(result.current.canRedo).toBe(false);
  });

  it("restores connections and processes on undo", () => {
    const { result } = setup();
    act(() => result.current.addElement("A", "a", "explicit", undefined, [], ["x"]));
    act(() => result.current.addElement("B", "b", "explicit", undefined, ["x"], []));
    act(() => result.current.addConnection("a", "b", "x", "x"));
    act(() => result.current.addProcess(["a", "b"], true));

    act(() => result.current.undo());
    expect(result.current.n2Data?.processes).toEqual([]);
    expect(result.current.n2Data?.disciplines[0].conn).toHaveLength(1);

    act(() => result.current.undo());
    expect(result.current.n2Data?.disciplines[0].conn).toHaveLength(0);

    act(() => result.current.redo());
    act(() => result.current.redo());
    expect(result.current.n2Data?.disciplines[0].conn).toHaveLength(1);
    expect(result.current.n2Data?.processes).toEqual([{ steps: ["a", "b"], arrow: true }]);
  });

  it("clears redo stack on a new edit", () => {
    const { result } = setup();
    act(() => result.current.addElement("A", "a", "explicit"));
    act(() => result.current.undo());
    expect(result.current.canRedo).toBe(true);
    act(() => result.current.addElement("B", "b", "explicit"));
    expect(result.current.canRedo).toBe(false);
  });

  it("clears history when a new diagram is loaded", () => {
    const { result } = setup();
    act(() => result.current.addElement("A", "a", "explicit"));
    act(() => result.current.setN2Data(new N2Data()));
    expect(result.current.canUndo).toBe(false);
    expect(result.current.canRedo).toBe(false);
  });

  it("undoes nested element additions", () => {
    const { result } = setup();
    act(() => result.current.addElement("Group", "grp", "group"));
    act(() => result.current.addElement("A", "a", "explicit", undefined, [], [], undefined, "grp"));
    expect(result.current.n2Data?.disciplines[0].children.map((c) => c.id)).toEqual(["a"]);
    act(() => result.current.undo());
    expect(result.current.n2Data?.disciplines[0].children).toEqual([]);
  });

  it("marks the diagram dirty after undo", () => {
    const { result } = setup();
    act(() => result.current.addElement("A", "a", "explicit"));
    act(() => result.current.markSaved(result.current.captureDocumentSnapshot()!, "/d/wing.json"));
    expect(result.current.dirty).toBe(false);
    act(() => result.current.undo());
    expect(result.current.dirty).toBe(true);
  });
});

describe("nested element operations", () => {
  it("adds, updates, and removes elements inside containers by id", () => {
    const { result } = setup();
    act(() => result.current.addElement("Group", "grp", "group"));
    act(() => result.current.addElement("A", "a", "explicit", undefined, ["x"], ["y"], undefined, "grp"));
    expect(result.current.n2Data?.disciplines[0].children.map((c) => c.id)).toEqual(["a"]);

    act(() => result.current.updateElementById("a", "A2", "a2", "implicit", ["x"], ["y"]));
    const child = result.current.n2Data?.disciplines[0].children[0];
    expect(child?.id).toBe("a2");
    expect(child?.name).toBe("A2");
    expect(child?.type).toBe("implicit");

    act(() => result.current.removeElementById("a2"));
    expect(result.current.n2Data?.disciplines[0].children).toEqual([]);
  });

  it("moves elements between top level and containers", () => {
    const { result } = setup();
    act(() => result.current.addElement("Group", "grp", "group"));
    act(() => result.current.addElement("A", "a", "explicit"));

    act(() => result.current.updateElementById("a", "A", "a", "explicit", [], [], "grp"));
    expect(result.current.n2Data?.disciplines.map((d) => d.id)).toEqual(["grp"]);
    expect(result.current.n2Data?.disciplines[0].children.map((c) => c.id)).toEqual(["a"]);

    act(() => result.current.updateElementById("a", "A", "a", "explicit", [], [], null));
    expect(result.current.n2Data?.disciplines.map((d) => d.id)).toEqual(["grp", "a"]);
  });

  it("rejects moving a container into its own subtree", () => {
    const { result } = setup();
    act(() => result.current.addElement("Outer", "outer", "group"));
    act(() => result.current.addElement("Inner", "inner", "partition", undefined, [], [], undefined, "outer"));

    act(() => result.current.updateElementById("outer", "Outer", "outer", "group", undefined, undefined, "inner"));
    expect(result.current.n2Data?.disciplines.map((d) => d.id)).toEqual(["outer"]);
    expect(result.current.n2Data?.disciplines[0].children.map((c) => c.id)).toEqual(["inner"]);
  });

  it("removing a container removes its subtree", () => {
    const { result } = setup();
    act(() => result.current.addElement("Group", "grp", "group"));
    act(() => result.current.addElement("A", "a", "explicit", undefined, [], [], undefined, "grp"));
    act(() => result.current.removeElementById("grp"));
    expect(result.current.n2Data?.disciplines).toEqual([]);
  });
});

describe("wrapInContainer / moveElement", () => {
  function setupThree() {
    const hook = renderHook(() => useDiagram(), { wrapper });
    act(() => hook.result.current.setN2Data(new N2Data()));
    act(() => hook.result.current.addElement("Optimizer", "opt", "driver"));
    act(() => hook.result.current.addElement("Aerodynamics", "aero", "explicit"));
    act(() => hook.result.current.addElement("Structures", "struct", "explicit"));
    return hook;
  }

  it("wraps siblings in a new group at the first element's position", () => {
    const { result } = setupThree();
    act(() => result.current.wrapInContainer(["aero", "struct"], "group", "Group 1", "group_1"));
    expect(result.current.n2Data?.disciplines.map((d) => d.id)).toEqual(["opt", "group_1"]);
    const grp = result.current.n2Data?.disciplines[1];
    expect(grp?.type).toBe("group");
    expect(grp?.children.map((c) => c.id)).toEqual(["aero", "struct"]);
  });

  it("wraps siblings in a partition identically", () => {
    const { result } = setupThree();
    act(() => result.current.wrapInContainer(["opt", "aero"], "partition", "Partition 1", "part_1"));
    expect(result.current.n2Data?.disciplines.map((d) => d.id)).toEqual(["part_1", "struct"]);
    expect(result.current.n2Data?.disciplines[0].type).toBe("partition");
  });

  it("wraps non-siblings by moving them all into the new container", () => {
    const { result } = setupThree();
    act(() => result.current.wrapInContainer(["aero", "struct"], "group", "Group 1", "group_1"));
    // opt is top-level, aero is inside group_1 — the wrap pulls both into group_2
    act(() => result.current.wrapInContainer(["opt", "aero"], "group", "Group 2", "group_2"));
    expect(result.current.n2Data?.disciplines.map((d) => d.id)).toEqual(["group_2", "group_1"]);
    const g2 = result.current.n2Data?.disciplines[0];
    expect(g2?.children.map((c) => c.id)).toEqual(["opt", "aero"]);
    expect(result.current.n2Data?.disciplines[1].children.map((c) => c.id)).toEqual(["struct"]);
  });

  it("wrapping a container together with its own child only moves the container", () => {
    const { result } = setupThree();
    act(() => result.current.wrapInContainer(["aero", "struct"], "group", "Group 1", "group_1"));
    act(() => result.current.wrapInContainer(["group_1", "aero"], "partition", "Partition 1", "part_1"));
    const part = result.current.n2Data?.disciplines[1];
    expect(result.current.n2Data?.disciplines.map((d) => d.id)).toEqual(["opt", "part_1"]);
    expect(part?.children.map((c) => c.id)).toEqual(["group_1"]);
    expect(part?.children[0].children.map((c) => c.id)).toEqual(["aero", "struct"]);
  });

  it("undoes a wrap in one step", () => {
    const { result } = setupThree();
    act(() => result.current.wrapInContainer(["aero", "struct"], "group", "Group 1", "group_1"));
    act(() => result.current.undo());
    expect(result.current.n2Data?.disciplines.map((d) => d.id)).toEqual(["opt", "aero", "struct"]);
  });

  it("moves an element into and out of a container", () => {
    const { result } = setupThree();
    act(() => result.current.wrapInContainer(["aero"], "group", "Group 1", "group_1"));
    act(() => result.current.moveElement("struct", "group_1"));
    expect(result.current.n2Data?.disciplines.map((d) => d.id)).toEqual(["opt", "group_1"]);
    expect(result.current.n2Data?.disciplines[1].children.map((c) => c.id)).toEqual(["aero", "struct"]);

    act(() => result.current.moveElement("aero", null));
    expect(result.current.n2Data?.disciplines.map((d) => d.id)).toEqual(["opt", "group_1", "aero"]);
    expect(result.current.n2Data?.disciplines[1].children.map((c) => c.id)).toEqual(["struct"]);
  });

  it("unwraps a container, promoting children to its position", () => {
    const { result } = setupThree();
    act(() => result.current.wrapInContainer(["aero", "struct"], "group", "Group 1", "group_1"));
    act(() => result.current.unwrapContainer("group_1"));
    expect(result.current.n2Data?.disciplines.map((d) => d.id)).toEqual(["opt", "aero", "struct"]);
  });

  it("undoes an unwrap in one step", () => {
    const { result } = setupThree();
    act(() => result.current.wrapInContainer(["aero", "struct"], "group", "Group 1", "group_1"));
    act(() => result.current.unwrapContainer("group_1"));
    act(() => result.current.undo());
    expect(result.current.n2Data?.disciplines.map((d) => d.id)).toEqual(["opt", "group_1"]);
    expect(result.current.n2Data?.disciplines[1].children.map((c) => c.id)).toEqual(["aero", "struct"]);
  });

  it("rejects moving a container into its own subtree", () => {
    const { result } = setupThree();
    act(() => result.current.wrapInContainer(["aero", "struct"], "group", "Group 1", "group_1"));
    act(() => result.current.wrapInContainer(["aero"], "group", "Group 2", "group_2"));
    const before = result.current.n2Data?.disciplines.map((d) => d.id);
    act(() => result.current.moveElement("group_1", "group_2"));
    expect(result.current.n2Data?.disciplines.map((d) => d.id)).toEqual(before);
  });
});

describe("toggleCollapsed", () => {
  it("collapses and expands a container, and is undoable", () => {
    const { result } = setup();
    act(() => result.current.addElement("Group", "grp", "group"));
    act(() => result.current.addElement("A", "a", "explicit", undefined, [], [], undefined, "grp"));
    act(() => result.current.markSaved(result.current.captureDocumentSnapshot()!, "/d/wing.json"));

    act(() => result.current.toggleCollapsed("grp"));
    expect(result.current.n2Data?.disciplines[0].collapsed).toBe(true);
    // View manipulation is undoable but doesn't demand a save (like code folding)
    expect(result.current.dirty).toBe(false);

    act(() => result.current.toggleCollapsed("grp"));
    expect(result.current.n2Data?.disciplines[0].collapsed).toBeFalsy();

    act(() => result.current.undo());
    expect(result.current.n2Data?.disciplines[0].collapsed).toBe(true);
    act(() => result.current.undo());
    expect(result.current.n2Data?.disciplines[0].collapsed).toBeFalsy();
    act(() => result.current.redo());
    expect(result.current.n2Data?.disciplines[0].collapsed).toBe(true);
  });

  it("is a no-op for non-container elements", () => {
    const { result } = setup();
    act(() => result.current.addElement("A", "a", "explicit"));
    act(() => result.current.toggleCollapsed("a"));
    expect(result.current.n2Data?.disciplines[0].collapsed).toBeFalsy();
  });
});

describe("group tab anchor", () => {
  it("sets, clears, and survives undo", () => {
    const { result } = setup();
    act(() => result.current.addElement("Group", "grp", "group"));
    act(() => result.current.setGroupTabAnchor("grp", "bottom-right"));
    expect((result.current.n2Data?.disciplines[0] as { tabAnchor?: string }).tabAnchor).toBe("bottom-right");

    act(() => result.current.undo());
    expect((result.current.n2Data?.disciplines[0] as { tabAnchor?: string }).tabAnchor).toBeUndefined();
    act(() => result.current.redo());
    expect((result.current.n2Data?.disciplines[0] as { tabAnchor?: string }).tabAnchor).toBe("bottom-right");

    // Back to the default clears the field entirely
    act(() => result.current.setGroupTabAnchor("grp", "top-left"));
    expect((result.current.n2Data?.disciplines[0] as { tabAnchor?: string }).tabAnchor).toBeUndefined();
  });

  it("is a no-op for non-group elements", () => {
    const { result } = setup();
    act(() => result.current.addElement("A", "a", "explicit"));
    act(() => result.current.setGroupTabAnchor("a", "right"));
    expect((result.current.n2Data?.disciplines[0] as { tabAnchor?: string }).tabAnchor).toBeUndefined();
  });
});

describe("saved views", () => {
  const t = { k: 2, x: -10, y: 20 };

  it("adds, renames, and removes views", () => {
    const { result } = setup();
    act(() => result.current.addElement("Group", "grp", "group"));
    act(() => result.current.addView("Overview", t, []));
    act(() => result.current.addView("Detail", t, ["grp"]));

    expect(result.current.views.map((v) => v.name)).toEqual(["Overview", "Detail"]);
    expect(result.current.views[1].collapsedIds).toEqual(["grp"]);

    act(() => result.current.renameView(result.current.views[0].id, "Big picture"));
    expect(result.current.views[0].name).toBe("Big picture");

    act(() => result.current.removeView(result.current.views[0].id));
    expect(result.current.views.map((v) => v.name)).toEqual(["Detail"]);
  });

  it("addView returns the generated id and updateView recaptures state", () => {
    const { result } = setup();
    act(() => result.current.addElement("Group", "grp", "group"));
    let id: string | null = null;
    act(() => {
      id = result.current.addView("Overview", t, []);
    });
    expect(id).toBe(result.current.views[0].id);

    act(() => result.current.updateView(id!, { k: 3, x: 5, y: -5 }, ["grp"]));
    expect(result.current.views[0].transform).toEqual({ k: 3, x: 5, y: -5 });
    expect(result.current.views[0].collapsedIds).toEqual(["grp"]);
    expect(result.current.views[0].name).toBe("Overview");
  });

  it("survives undo/redo and marks the diagram dirty", () => {
    const { result } = setup();
    act(() => result.current.addElement("A", "a", "explicit"));
    act(() => result.current.markSaved(result.current.captureDocumentSnapshot()!, "/d/wing.json"));
    act(() => result.current.addView("Overview", t, []));
    expect(result.current.dirty).toBe(true);

    act(() => result.current.undo());
    expect(result.current.views).toEqual([]);
    act(() => result.current.redo());
    expect(result.current.views.map((v) => v.name)).toEqual(["Overview"]);
  });

  it("follows a container whose id is renamed, so the view still collapses it", () => {
    const { result } = setup();
    act(() => result.current.addElement("Group", "grp", "group"));
    act(() => result.current.addElement("Other", "other", "group"));
    act(() => result.current.addView("Detail", t, ["grp", "other"]));

    act(() => result.current.updateElementById("grp", "Group", "wing", "group"));
    expect(result.current.views[0].collapsedIds).toEqual(["wing", "other"]);

    act(() => result.current.undo());
    expect(result.current.views[0].collapsedIds).toEqual(["grp", "other"]);
  });

  it("applyViewCollapse sets the exact collapse state and reports changes", () => {
    const { result } = setup();
    act(() => result.current.addElement("G1", "g1", "group"));
    act(() => result.current.addElement("G2", "g2", "group"));
    act(() => result.current.addElement("A", "a", "explicit", undefined, [], [], undefined, "g1"));
    act(() => result.current.toggleCollapsed("g2"));
    act(() => result.current.markSaved(result.current.captureDocumentSnapshot()!, "/d/wing.json"));

    let changed = false;
    act(() => {
      changed = result.current.applyViewCollapse(["g1"]);
    });
    expect(changed).toBe(true);
    expect(result.current.n2Data?.disciplines[0].collapsed).toBe(true);
    expect(result.current.n2Data?.disciplines[1].collapsed).toBe(false);
    expect(result.current.dirty).toBe(false);

    // Same state again: nothing changes, no commit
    act(() => {
      changed = result.current.applyViewCollapse(["g1"]);
    });
    expect(changed).toBe(false);
  });
});

describe("element types", () => {
  const libraryType = (name = "SNOPT", type = "driver") => {
    const tmpl = new N2Template("builtin_snopt", name, type);
    // The shipped catalog is frozen; the diagram must end up with its own arrays.
    tmpl.inputs = Object.freeze(["obj"]) as unknown as string[];
    tmpl.outputs = Object.freeze(["x"]) as unknown as string[];
    return tmpl;
  };

  const addFrom = (result: { current: ReturnType<typeof useDiagram> }, tmpl: N2Template, id = "opt") =>
    act(() => result.current.addElement(id, id, tmpl.type, undefined, [...tmpl.inputs], [...tmpl.outputs], tmpl));

  it("brings a library type's origin, authors, license, and versions into the diagram, and into its saved file", () => {
    const { result } = setup();
    const tmpl = libraryType();
    const meta = { origin: "github.com/org/snopt", authors: ["Philip Gill", "Walter Murray"], license: "Proprietary", versions: ["7.6", "7.7"], defaultVersion: "7.6" };
    setTemplateMetadata(tmpl, meta);

    addFrom(result, tmpl);

    const copy = result.current.n2Data!.templates[0]!;
    expect(templateMetadata(copy)).toEqual(meta);
    expect(serializeN2Data(result.current.n2Data!).templates![0]).toMatchObject(meta);
  });

  describe("versions", () => {
    const versionedType = () => {
      const tmpl = libraryType();
      setTemplateMetadata(tmpl, { versions: ["7.6", "7.7"] });
      return tmpl;
    };
    const el = (result: { current: ReturnType<typeof useDiagram> }, i = 0) => result.current.n2Data!.disciplines[i]!;
    const typeOf = (result: { current: ReturnType<typeof useDiagram> }) => result.current.n2Data!.templates[0]!;

    it("records the version chosen when the element is placed", () => {
      const { result } = setup();
      const tmpl = versionedType();
      act(() => result.current.addElement("opt", "opt", tmpl.type, undefined, [], [], tmpl, undefined, "7.6"));
      expect(elementVersion(el(result))).toBe("7.6");
    });

    it("leaves an element placed without a choice on the type's default, wherever that moves", () => {
      const { result } = setup();
      addFrom(result, versionedType());
      expect(elementVersion(el(result))).toBe("");
      expect(resolveElementVersion(el(result), typeOf(result)).version).toBe("7.7");

      act(() => result.current.updateTemplate(typeOf(result).id, "SNOPT", "driver", ["obj"], ["x"], { defaultVersion: "7.6" }));
      expect(resolveElementVersion(el(result), typeOf(result))).toEqual({ version: "7.6", source: "default" });
    });

    it("ignores a version the type does not list", () => {
      const { result } = setup();
      const tmpl = versionedType();
      act(() => result.current.addElement("opt", "opt", tmpl.type, undefined, [], [], tmpl, undefined, "9.9"));
      expect(elementVersion(el(result))).toBe("");
    });

    it("changes the chosen version from the inspector, and undoes it", () => {
      const { result } = setup();
      addFrom(result, versionedType());
      act(() => result.current.updateElementById("opt", "opt", "opt", "driver", undefined, undefined, undefined, "7.6"));
      expect(elementVersion(el(result))).toBe("7.6");
      act(() => result.current.undo());
      expect(elementVersion(el(result))).toBe("");
    });

    it("falls back to the default when the type drops the chosen version", () => {
      const { result } = setup();
      const tmpl = versionedType();
      act(() => result.current.addElement("opt", "opt", tmpl.type, undefined, [], [], tmpl, undefined, "7.6"));
      act(() => result.current.updateTemplate(typeOf(result).id, "SNOPT", "driver", ["obj"], ["x"], { versions: ["7.7", "8.0"] }));
      expect(elementVersion(el(result))).toBe("");
      expect(resolveElementVersion(el(result), typeOf(result)).version).toBe("8.0");
    });

    it("forgets the version when the element is unlinked from its type", () => {
      const { result } = setup();
      const tmpl = versionedType();
      act(() => result.current.addElement("opt", "opt", tmpl.type, undefined, [], [], tmpl, undefined, "7.6"));
      act(() => result.current.unlinkElement("opt"));
      expect(elementVersion(el(result))).toBe("");
    });
  });

  it("copies a library type into the diagram when an element uses it", () => {
    const { result } = setup();
    const tmpl = libraryType();

    addFrom(result, tmpl);

    const templates = result.current.n2Data!.templates;
    expect(templates).toHaveLength(1);
    // The diagram gets its own id, slugged from the name, not the library's.
    expect(templates[0]!.id).toBe("snopt");
    expect(templates[0]!.name).toBe("SNOPT");
    expect(templates[0]!.type).toBe("driver");
    expect(result.current.n2Data!.disciplines[0]!.templateId).toBe("snopt");
  });

  it("gives the diagram mutable copies of a frozen library type's ports", () => {
    const { result } = setup();
    const tmpl = libraryType();

    addFrom(result, tmpl);

    const copy = result.current.n2Data!.templates[0]!;
    expect(copy.inputs).toEqual(["obj"]);
    expect(Object.isFrozen(copy.inputs)).toBe(false);
    expect(copy.inputs).not.toBe(tmpl.inputs);
    expect(copy.outputs).not.toBe(tmpl.outputs);
  });

  it("reuses the diagram's existing type rather than piling up copies", () => {
    const { result } = setup();
    const tmpl = libraryType();

    addFrom(result, tmpl, "opt1");
    addFrom(result, tmpl, "opt2");

    expect(result.current.n2Data!.templates).toHaveLength(1);
    expect(result.current.n2Data!.disciplines.map((d) => d.templateId)).toEqual(["snopt", "snopt"]);
  });

  it("links to a same-named type the diagram already had, keeping its edits", () => {
    const { result } = setup();
    act(() => result.current.addTemplate("SNOPT", "driver", ["my_obj"], []));

    addFrom(result, libraryType());

    const templates = result.current.n2Data!.templates;
    expect(templates).toHaveLength(1);
    // The user's own version wins; the library copy does not overwrite it.
    expect(templates[0]!.inputs).toEqual(["my_obj"]);
    expect(result.current.n2Data!.disciplines[0]!.templateId).toBe(templates[0]!.id);
  });

  it("keeps a differently named library type separate", () => {
    const { result } = setup();

    addFrom(result, libraryType("SNOPT"), "opt1");
    addFrom(result, libraryType("IPOPT"), "opt2");

    expect(result.current.n2Data!.templates.map((t) => t.name)).toEqual(["SNOPT", "IPOPT"]);
    expect(result.current.n2Data!.templates.map((t) => t.id)).toEqual(["snopt", "ipopt"]);
  });

  it("adds the element and its type as one undoable step", () => {
    const { result } = setup();

    addFrom(result, libraryType());
    expect(result.current.n2Data!.templates).toHaveLength(1);

    act(() => result.current.undo());

    // A half-undo would strand a type no element uses.
    expect(result.current.n2Data!.disciplines).toEqual([]);
    expect(result.current.n2Data!.templates).toEqual([]);
  });

  it("leaves an element unlinked when no type is given", () => {
    const { result } = setup();
    act(() => result.current.addElement("A", "a", "explicit"));

    expect(result.current.n2Data!.disciplines[0]!.templateId).toBeUndefined();
    expect(result.current.n2Data!.templates).toEqual([]);
  });

  it("propagates a type edit to every element linked to it", () => {
    const { result } = setup();
    const tmpl = libraryType();
    addFrom(result, tmpl, "opt1");
    addFrom(result, tmpl, "opt2");

    act(() => result.current.updateTemplate("snopt", "SNOPT", "solver", ["a"], ["b"]));

    for (const el of result.current.n2Data!.disciplines) {
      expect(el.type).toBe("solver");
      expect(el.inputs).toEqual(["a"]);
      expect(el.outputs).toEqual(["b"]);
    }
  });

  it("records where a type comes from, keeps it across edits that leave it out, and undoes a change to it", () => {
    const { result } = setup();
    let id = "";
    act(() => {
      id = result.current.addTemplate("Aero", "explicit", [], [], { origin: " github.com/org/aero ", authors: ["Ada Lovelace"], license: "MIT" });
    });
    const meta = () => templateMetadata(result.current.n2Data!.templates[0]!);
    const recorded = { origin: "github.com/org/aero", authors: ["Ada Lovelace"], license: "MIT", versions: [], defaultVersion: "" };
    expect(meta()).toEqual(recorded);

    act(() => result.current.updateTemplate(id, "Aero 2", "explicit", [], []));
    expect(meta()).toEqual(recorded);

    act(() => result.current.updateTemplate(id, "Aero 2", "explicit", [], [], { origin: "", authors: ["Alan Turing"] }));
    expect(meta()).toEqual({ origin: "", authors: ["Alan Turing"], license: "MIT", versions: [], defaultVersion: "" });
    act(() => result.current.undo());
    expect(meta()).toEqual(recorded);
  });

  it("unlinks rather than deletes the elements when a type is removed", () => {
    const { result } = setup();
    addFrom(result, libraryType());

    act(() => result.current.removeTemplate("snopt"));

    expect(result.current.n2Data!.templates).toEqual([]);
    expect(result.current.n2Data!.disciplines).toHaveLength(1);
    expect(result.current.n2Data!.disciplines[0]!.templateId).toBeUndefined();
  });
});

describe("insertGroup", () => {
  /** What the library hands back: a group of two coupled disciplines. */
  const groupFile = (): GroupFileJSON => ({
    prelude: { kind: "group", version: 1 },
    templates: [{ id: "aero_t", name: "Aero", type: "explicit", inputs: ["disp"], outputs: ["loads"] }],
    disciplines: [
      {
        id: "loop",
        name: "Loop",
        type: "group",
        disciplines: [
          { id: "aero", name: "Aero", type: "explicit", templateId: "aero_t", inputs: ["disp"], outputs: ["loads"] },
          { id: "struct", name: "Struct", type: "explicit", inputs: ["loads"], outputs: ["disp"] },
        ],
      },
    ],
    connections: [
      { source: "aero.loads", sink: "struct.loads" },
      { source: "struct.disp", sink: "aero.disp" },
    ],
  });

  it("places the whole subtree and reports where it landed", () => {
    const { result } = setup();
    let placed: string | null = null;

    act(() => {
      placed = result.current.insertGroup(groupFile());
    });

    expect(placed).toBe("loop");
    const root = result.current.n2Data!.disciplines[0];
    expect(root.type).toBe("group");
    expect(root.children.map((c) => c.id)).toEqual(["aero", "struct"]);
    expect(root.children[0].conn).toHaveLength(1);
  });

  it("places it at the clicked gap", () => {
    const { result } = setup();
    act(() => result.current.addElement("A", "a", "explicit"));
    act(() => result.current.addElement("B", "b", "explicit"));

    act(() => {
      result.current.insertGroup(groupFile(), 1);
    });

    expect(result.current.n2Data?.disciplines.map((d) => d.id)).toEqual(["a", "loop", "b"]);
  });

  it("places it inside a container when the gap was inside one", () => {
    const { result } = setup();
    act(() => result.current.addElement("Outer", "outer", "group"));

    act(() => {
      result.current.insertGroup(groupFile(), 0, "outer");
    });

    const outer = result.current.n2Data!.disciplines[0];
    expect(outer.children.map((c) => c.id)).toEqual(["loop"]);
  });

  it("renumbers around ids the diagram already uses, connections included", () => {
    const { result } = setup();
    act(() => result.current.addElement("Aero", "aero", "explicit"));
    act(() => {
      result.current.insertGroup(groupFile());
    });

    const root = result.current.n2Data!.disciplines[1];
    expect(root.children.map((c) => c.id)).toEqual(["aero_1", "struct"]);
    // The rebuilt coupling points at the group's own member, not the diagram's
    // existing element of the same name.
    expect(root.children[0].conn[0].targetElementId).toBe("struct");
    expect(root.children[1].conn[0].targetElementId).toBe("aero_1");
  });

  it("brings in the types its members use, without duplicating one the diagram has", () => {
    const { result } = setup();
    act(() => {
      result.current.insertGroup(groupFile());
    });
    expect(result.current.n2Data?.templates.map((t) => t.name)).toEqual(["Aero"]);

    act(() => {
      result.current.insertGroup(groupFile());
    });

    expect(result.current.n2Data?.templates.map((t) => t.name)).toEqual(["Aero"]);
    const [first, second] = result.current.n2Data!.disciplines;
    expect(second.children[0].templateId).toBe(first.children[0].templateId);
  });

  it("comes back out in one undo", () => {
    const { result } = setup();
    act(() => result.current.addElement("A", "a", "explicit"));
    act(() => {
      result.current.insertGroup(groupFile());
    });

    act(() => result.current.undo());

    expect(result.current.n2Data?.disciplines.map((d) => d.id)).toEqual(["a"]);
    expect(result.current.n2Data?.templates).toEqual([]);
  });

  it("marks the diagram dirty", () => {
    const { result } = setup();
    expect(result.current.dirty).toBe(false);

    act(() => {
      result.current.insertGroup(groupFile());
    });

    expect(result.current.dirty).toBe(true);
  });

  it("refuses a file that is not a group, changing nothing", () => {
    const { result } = setup();
    act(() => result.current.addElement("A", "a", "explicit"));
    let placed: string | null = "unset";

    act(() => {
      placed = result.current.insertGroup({
        prelude: { kind: "group", version: 1 },
        disciplines: [{ id: "x", name: "X", type: "explicit" }],
      } as GroupFileJSON);
    });

    expect(placed).toBeNull();
    expect(result.current.n2Data?.disciplines.map((d) => d.id)).toEqual(["a"]);
    // Nothing was committed, so the one undo available is still the element's.
    act(() => result.current.undo());
    expect(result.current.n2Data?.disciplines).toEqual([]);
    expect(result.current.canUndo).toBe(false);
  });
});

describe("open warnings", () => {
  it("keeps what mdo-n2 reported on opening through edits and undo", () => {
    const { result } = renderHook(() => useDiagram(), { wrapper });
    act(() => result.current.setN2Data(new N2Data(), ["Target element 'wing' not found (from 'wing.x')"]));
    expect(result.current.openWarnings).toHaveLength(1);
    act(() => result.current.addElement("A", "a", "explicit"));
    act(() => result.current.undo());
    expect(result.current.openWarnings).toHaveLength(1);
  });

  it("dismisses them one at a time, and forgets that on the next open", () => {
    const { result } = renderHook(() => useDiagram(), { wrapper });
    act(() => result.current.setN2Data(new N2Data(), ["one", "two"]));
    act(() => result.current.dismissOpenWarning(1));
    act(() => result.current.dismissOpenWarning(1));
    expect(result.current.dismissedOpenWarnings).toEqual([1]);
    expect(result.current.openWarnings).toEqual(["one", "two"]);
    act(() => result.current.setN2Data(new N2Data(), ["three"]));
    expect(result.current.dismissedOpenWarnings).toEqual([]);
  });

  it("clears them when another diagram is opened, or when dismissed", () => {
    const { result } = renderHook(() => useDiagram(), { wrapper });
    act(() => result.current.setN2Data(new N2Data(), ["one"]));
    act(() => result.current.setN2Data(new N2Data()));
    expect(result.current.openWarnings).toEqual([]);
    act(() => result.current.setN2Data(new N2Data(), ["two"]));
    act(() => result.current.dismissOpenWarnings());
    expect(result.current.openWarnings).toEqual([]);
  });
});

describe("problem quick fixes", () => {
  function coupled() {
    const hook = setup();
    act(() => hook.result.current.addElement("A", "a", "explicit", undefined, [], ["x", "y"]));
    act(() => hook.result.current.addElement("B", "b", "explicit", undefined, ["x", "y"], []));
    act(() => hook.result.current.addConnection("a", "b", "x", "x"));
    act(() => hook.result.current.addConnection("a", "b", "y", "y"));
    return hook;
  }

  it("removes several connections as one undo step", () => {
    const { result } = coupled();
    act(() =>
      result.current.removeConnections("a", [
        { targetId: "b", outputName: "x", inputName: "x" },
        { targetId: "b", outputName: "y", inputName: "y" },
      ]),
    );
    expect(result.current.n2Data?.findElement("a")?.conn).toEqual([]);
    act(() => result.current.undo());
    expect(result.current.n2Data?.findElement("a")?.conn).toHaveLength(2);
  });

  it("points a renamed element's connections back at it, so they survive a round trip", () => {
    const { result } = coupled();
    const a = result.current.n2Data!.findElement("a")!;
    a.id = "alpha"; // what a rename in the element editor leaves behind (issue #35)
    act(() => result.current.repairConnectionSources("alpha"));
    expect(result.current.n2Data?.findElement("alpha")?.conn.map((c) => c.sourceElementId)).toEqual(["alpha", "alpha"]);
    // Undo and redo go through the file format; the repaired record survives it
    act(() => result.current.undo());
    act(() => result.current.redo());
    expect(result.current.n2Data?.findElement("alpha")?.conn).toHaveLength(2);
  });

  it("removes a process step, merging the neighbours it brings together", () => {
    const { result } = coupled();
    act(() => result.current.addProcess(["a", "gone", "a", "b"], true));
    act(() => result.current.removeProcessStep(0, 1));
    expect(result.current.n2Data?.processes[0].steps).toEqual(["a", "b"]);
  });

  it("removes a process left with fewer than two steps", () => {
    const { result } = coupled();
    act(() => result.current.addProcess(["a", "gone"], true));
    act(() => result.current.removeProcessStep(0, 1));
    expect(result.current.n2Data?.processes).toEqual([]);
  });
});

describe("expandProcessStep", () => {
  function withGroup() {
    const hook = setup();
    act(() => hook.result.current.addElement("Opt", "opt", "driver"));
    act(() => hook.result.current.addElement("MDA", "mda", "group"));
    act(() => hook.result.current.addElement("Aero", "aero", "explicit", undefined, undefined, undefined, undefined, "mda"));
    act(() => hook.result.current.addElement("Struct", "struct", "explicit", undefined, undefined, undefined, undefined, "mda"));
    return hook;
  }

  it("replaces a group step with the elements inside it, in order", () => {
    const { result } = withGroup();
    act(() => result.current.addProcess(["opt", "mda", "opt"], true));
    act(() => result.current.expandProcessStep(0, 1));
    expect(result.current.n2Data?.processes[0].steps).toEqual(["opt", "aero", "struct", "opt"]);
    expect(result.current.n2Data?.processes[0].arrow).toBe(true);
  });

  it("merges a neighbour the expansion repeats", () => {
    const { result } = withGroup();
    act(() => result.current.addProcess(["aero", "mda"], true));
    act(() => result.current.expandProcessStep(0, 1));
    expect(result.current.n2Data?.processes[0].steps).toEqual(["aero", "struct"]);
  });

  it("leaves a step that is already an element alone", () => {
    const { result } = withGroup();
    act(() => result.current.addProcess(["opt", "aero"], true));
    const before = result.current.n2Data;
    act(() => result.current.expandProcessStep(0, 1));
    expect(result.current.n2Data).toBe(before);
  });
});

describe("editing an element keeps its connections (#34)", () => {
  function wired() {
    const hook = setup();
    act(() => hook.result.current.addElement("A", "a", "explicit", undefined, ["in"], ["x", "y"]));
    act(() => hook.result.current.addElement("B", "b", "explicit", undefined, ["x", "y"], ["back"]));
    act(() => hook.result.current.addConnection("a", "b", "x", "x"));
    act(() => hook.result.current.addConnection("a", "b", "y", "y"));
    act(() => hook.result.current.addConnection("b", "a", "back", "in"));
    return hook;
  }
  const conns = (result: ReturnType<typeof wired>["result"], id: string) =>
    result.current.n2Data?.findElement(id)?.conn.map((c) => `${c.outputName}→${c.targetElementId}.${c.inputName}`);

  it("keeps every connection when the editor is saved unchanged", () => {
    const { result } = wired();
    act(() => result.current.updateElementById("a", "A", "a", "explicit", ["in"], ["x", "y"]));
    expect(conns(result, "a")).toEqual(["x→b.x", "y→b.y"]);
    expect(conns(result, "b")).toEqual(["back→a.in"]);
  });

  it("drops only the connections of a removed output", () => {
    const { result } = wired();
    act(() => result.current.updateElementById("a", "A", "a", "explicit", ["in"], ["x"]));
    expect(conns(result, "a")).toEqual(["x→b.x"]);
  });

  it("drops the connections into a removed input, which live on the other element", () => {
    const { result } = wired();
    act(() => result.current.updateElementById("a", "A", "a", "explicit", [], ["x", "y"]));
    expect(conns(result, "b")).toEqual([]);
    expect(conns(result, "a")).toEqual(["x→b.x", "y→b.y"]);
  });

  it("leaves a group's variables alone, since the editor shows none for it", () => {
    const { result } = setup();
    act(() => result.current.addElement("G", "g", "group", undefined, [], ["x"]));
    act(() => result.current.updateElementById("g", "Renamed", "g", "group", [], []));
    expect(result.current.n2Data?.findElement("g")?.outputs).toEqual(["x"]);
  });

  it("keeps linked elements' connections when their type changes", () => {
    const { result } = wired();
    let typeId = "";
    act(() => {
      typeId = result.current.addTemplate("Aero", "explicit", ["in"], ["x", "y"]);
    });
    const a = result.current.n2Data!.findElement("a")!;
    a.templateId = typeId;
    act(() => result.current.updateTemplate(typeId, "Aero", "explicit", ["in"], ["x", "y", "z"]));
    expect(conns(result, "a")).toEqual(["x→b.x", "y→b.y"]);
    expect(result.current.n2Data?.findElement("a")?.outputs).toEqual(["x", "y", "z"]);
  });
});

describe("renaming and deleting keep references whole (#35)", () => {
  function chain() {
    const hook = setup();
    act(() => hook.result.current.addElement("A", "a", "explicit", undefined, [], ["x"]));
    act(() => hook.result.current.addElement("B", "b", "explicit", undefined, ["x"], ["y"]));
    act(() => hook.result.current.addElement("C", "c", "explicit", undefined, ["y"], []));
    act(() => hook.result.current.addConnection("a", "b", "x", "x"));
    act(() => hook.result.current.addConnection("b", "c", "y", "y"));
    act(() => hook.result.current.addProcess(["a", "b", "c"], true));
    return hook;
  }

  it("carries a new id to the element's connections, connections into it, and process steps", () => {
    const { result } = chain();
    act(() => result.current.updateElementById("b", "B", "beta", "explicit", ["x"], ["y"]));
    const data = result.current.n2Data!;
    expect(data.findElement("a")!.conn.map((c) => c.targetElementId)).toEqual(["beta"]);
    expect(data.findElement("beta")!.conn.map((c) => c.sourceElementId)).toEqual(["beta"]);
    expect(data.processes[0].steps).toEqual(["a", "beta", "c"]);
  });

  it("survives a round trip through the file form after a rename", () => {
    const { result } = chain();
    act(() => result.current.updateElementById("b", "B", "beta", "explicit", ["x"], ["y"]));
    // Undo and redo rebuild the diagram from its serialized form
    act(() => result.current.undo());
    act(() => result.current.redo());
    const data = result.current.n2Data!;
    expect(data.findElement("beta")!.conn.map((c) => c.targetElementId)).toEqual(["c"]);
    expect(data.findElement("a")!.conn.map((c) => c.targetElementId)).toEqual(["beta"]);
  });

  it("drops connections into a deleted element and the process steps through it", () => {
    const { result } = chain();
    act(() => result.current.addProcess(["a", "c"], false));
    act(() => result.current.removeElementById("b"));
    const data = result.current.n2Data!;
    expect(data.findElement("a")!.conn).toEqual([]);
    // a → b → c loses b and still runs a → c; the second process is untouched
    expect(data.processes.map((p) => p.steps)).toEqual([["a", "c"], ["a", "c"]]);
  });

  it("drops references into everything inside a deleted group", () => {
    const hook = setup();
    const { result } = hook;
    act(() => result.current.addElement("A", "a", "explicit", undefined, [], ["x"]));
    act(() => result.current.addElement("G", "g", "group"));
    act(() => result.current.addElement("B", "b", "explicit", undefined, ["x"], [], undefined, "g"));
    act(() => result.current.addConnection("a", "b", "x", "x"));
    act(() => result.current.addProcess(["a", "b"], true));
    act(() => result.current.removeElementById("g"));
    expect(result.current.n2Data!.findElement("a")!.conn).toEqual([]);
    expect(result.current.n2Data!.processes).toEqual([]);
  });

  it("turns a step through an ungrouped container into steps through its members", () => {
    const { result } = setup();
    act(() => result.current.addElement("Opt", "opt", "driver"));
    act(() => result.current.addElement("G", "g", "group"));
    act(() => result.current.addElement("A", "a", "explicit", undefined, undefined, undefined, undefined, "g"));
    act(() => result.current.addElement("B", "b", "explicit", undefined, undefined, undefined, undefined, "g"));
    act(() => result.current.addProcess(["opt", "g", "opt"], true));
    act(() => result.current.unwrapContainer("g"));
    expect(result.current.n2Data!.processes[0].steps).toEqual(["opt", "a", "b", "opt"]);
  });
});

describe("renumberDuplicates", () => {
  it("gives every later holder of an id one of its own, with its own connections", () => {
    const { result } = setup();
    act(() => result.current.addElement("A", "a", "explicit", undefined, [], ["x"]));
    act(() => result.current.addElement("B", "b", "explicit", undefined, ["x"], []));
    const copy = new N2Element("A copy", "a", "explicit");
    copy.addOutput("x");
    copy.addConnection("b", "x", "x");
    act(() => {
      result.current.n2Data!.disciplines.push(copy);
      result.current.addConnection("a", "b", "x", "x");
    });
    act(() => result.current.renumberDuplicates("a"));
    const ids = result.current.n2Data!.disciplines.map((d) => d.id);
    expect(ids).toEqual(["a", "b", "a_1"]);
    const renumbered = result.current.n2Data!.disciplines[2];
    expect(renumbered.conn.map((c) => c.sourceElementId)).toEqual(["a_1"]);
    // The first keeps the id and its own wire
    expect(result.current.n2Data!.disciplines[0].conn.map((c) => c.sourceElementId)).toEqual(["a"]);
  });
});

describe("solver fixes", () => {
  function processThroughGroup() {
    const hook = setup();
    act(() => hook.result.current.addElement("Opt", "opt", "driver"));
    act(() => hook.result.current.addElement("MDA", "mda", "group"));
    act(() => hook.result.current.addElement("Aero", "aero", "explicit", undefined, undefined, undefined, undefined, "mda"));
    act(() => hook.result.current.addElement("Struct", "struct", "explicit", undefined, undefined, undefined, undefined, "mda"));
    // The process was fixed first: the group step expanded into its elements
    act(() => hook.result.current.addProcess(["opt", "aero", "struct", "opt"], true));
    return hook;
  }

  it("puts a solver added to a group into the processes that run the group, as one undo step", () => {
    const { result } = processThroughGroup();
    let id: string | null = null;
    act(() => {
      id = result.current.addSolver("mda");
    });
    expect(id).toBe("solver_1");
    expect(result.current.n2Data!.findElement("mda")!.children.map((c) => c.id)).toEqual(["solver_1", "aero", "struct"]);
    // A cycle: the solver, what it converges, then back to the solver
    expect(result.current.n2Data!.processes[0].steps).toEqual(["opt", "solver_1", "aero", "struct", "solver_1", "opt"]);
    act(() => result.current.undo());
    expect(result.current.n2Data!.findElement("solver_1")).toBeNull();
    expect(result.current.n2Data!.processes[0].steps).toEqual(["opt", "aero", "struct", "opt"]);
  });

  it("wires a solver it adds to the loop, routing the feedback through it", () => {
    const { result } = processThroughGroup();
    act(() => result.current.addConnectionAutoVars("aero", "struct", "loads", "loads"));
    act(() => result.current.addConnectionAutoVars("struct", "aero", "disp", "disp"));
    act(() => result.current.addSolver("mda"));
    const data = result.current.n2Data!;
    const conns = (id: string) => data.findElement(id)!.conn.map((c) => `${c.outputName}→${c.targetElementId}.${c.inputName}`);
    // Feed-forward stays; the feedback now goes through the solver
    expect(conns("aero")).toEqual(["loads→struct.loads"]);
    expect(conns("struct")).toEqual(["disp→solver_1.disp"]);
    expect(conns("solver_1")).toEqual(["disp→aero.disp"]);
  });

  it("routes an existing solver's loop through it on request", () => {
    const { result } = processThroughGroup();
    act(() => result.current.addConnectionAutoVars("aero", "struct", "loads", "loads"));
    act(() => result.current.addConnectionAutoVars("struct", "aero", "disp", "disp"));
    act(() => result.current.addElement("Newton", "newton", "solver", 0, undefined, undefined, undefined, "mda"));
    act(() => result.current.routeThroughSolver("newton", "mda"));
    expect(result.current.n2Data!.findElement("newton")!.conn.map((c) => c.targetElementId)).toEqual(["aero"]);
    expect(result.current.n2Data!.findElement("struct")!.conn.map((c) => c.targetElementId)).toEqual(["newton"]);
  });

  it("loops a process through an existing solver it skips", () => {
    const { result } = processThroughGroup();
    act(() => result.current.addElement("Newton", "newton", "solver", 0, undefined, undefined, undefined, "mda"));
    act(() => result.current.loopThroughSolver(0, "newton", "mda"));
    expect(result.current.n2Data!.processes[0].steps).toEqual(["opt", "newton", "aero", "struct", "newton", "opt"]);
  });

  it("declares variables a connection uses on the element", () => {
    const { result } = setup();
    act(() => result.current.addElement("A", "a", "explicit", undefined, [], ["x"]));
    act(() => result.current.declareVariables("a", "output", ["drag", "lift"]));
    expect(result.current.n2Data!.findElement("a")!.outputs).toEqual(["x", "drag", "lift"]);
  });
});

describe("document versions and save acknowledgment", () => {
  it("assigns a new identity on every replacement and invalidates old commands synchronously", () => {
    const { result } = setup();
    const api = result.current;
    const first = api.getDocumentState()!;
    expect(api.isDocumentCurrent(first)).toBe(true);
    act(() => {
      api.setN2Data(new N2Data());
      expect(api.getDocumentState()!.documentId).not.toBe(first.documentId);
      expect(api.getDocumentState()!.revision).toBeGreaterThan(first.revision);
      expect(api.isDocumentCurrent(first)).toBe(false);
      api.setN2Data(null);
      expect(api.getDocumentState()).toBeNull();
      expect(api.captureDocumentSnapshot()).toBeNull();
      expect(api.isDocumentCurrent(first)).toBe(false);
    });
  });

  it("keeps rapid operations after replacement, undo and redo in the one current history", () => {
    const { result } = setup();
    const api = result.current; // Deliberately retain callbacks from one render.
    const initial = api.getDocumentState()!;
    act(() => {
      api.setN2Data(new N2Data());
      api.addElement("A", "a", "explicit");
      api.addElement("B", "b", "explicit");
      api.undo();
      api.redo();
      api.undo();
      api.addElement("C", "c", "explicit");
      api.addView("First", { k: 1, x: 0, y: 0 }, []);
      api.addView("Second", { k: 1, x: 1, y: 1 }, []);
      expect(api.getDocumentState()!.revision).toBe(initial.revision + 9);
      expect(JSON.parse(api.captureDocumentSnapshot()!.content).disciplines.map((d: { id: string }) => d.id)).toEqual(["a", "c"]);
    });
    expect(result.current.n2Data!.disciplines.map((d) => d.id)).toEqual(["a", "c"]);
    expect(result.current.views.map((v) => v.id)).toEqual(["view_1", "view_2"]);
    expect(result.current.canRedo).toBe(false);
    act(() => { api.undo(); api.undo(); api.undo(); });
    expect(result.current.n2Data!.disciplines.map((d) => d.id)).toEqual(["a"]);
  });

  it("detaches captured nested elements, variables, templates, processes, style and views", () => {
    const { result } = setup();
    const api = result.current;
    act(() => {
      api.addElement("Group", "g", "group");
      api.addElement("A", "a", "explicit", undefined, ["x"], ["y"], undefined, "g");
      api.addTemplate("Type", "explicit", ["x"], ["y"]);
      api.addProcess(["a", "a"], true);
      api.addView("View", { k: 1, x: 2, y: 3 }, ["g"]);
    });
    result.current.n2Data!.style = { font: { size: 12 } } as N2Data["style"];
    const snapshot = api.captureDocumentSnapshot()!;
    const before = JSON.parse(snapshot.content);
    act(() => {
      api.updateElementById("a", "Changed", "a", "explicit", ["new"], ["new"]);
      api.renameView("view_1", "Changed");
      api.updateProcess(0, ["a", "g"], false);
      api.updateTemplate(result.current.n2Data!.templates[0].id, "Changed", "implicit", [], []);
    });
    (result.current.n2Data!.style as unknown as { font: { size: number } }).font.size = 20;
    expect(JSON.parse(snapshot.content)).toEqual(before);
    expect(Object.isFrozen(snapshot)).toBe(true);
  });

  it("acknowledges only the captured revision when edits occur during a save", () => {
    const { result } = setup();
    const api = result.current;
    act(() => api.addElement("A", "a", "explicit"));
    const snapshot = api.captureDocumentSnapshot()!;
    act(() => {
      api.addElement("B", "b", "explicit");
      expect(api.markSaved(snapshot, "/d/copy.json")).toBe("newer-changes");
      expect(api.getDocumentState()!.dirty).toBe(true);
    });
    expect(result.current.savedRevision).toBe(snapshot.revision);
    expect(result.current.filePath).toBe("/d/copy.json");
    expect(result.current.dirty).toBe(true);
    expect(JSON.parse(snapshot.content).disciplines).toHaveLength(1);
    act(() => expect(api.markSaved(api.captureDocumentSnapshot()!, "/d/copy.json")).toBe("saved"));
    expect(result.current.dirty).toBe(false);
  });

  it("ignores a successful save belonging to a replaced document, even at the same path", () => {
    const { result } = setup();
    const api = result.current;
    act(() => api.setFilePath("/d/reopened.json"));
    const snapshot = api.captureDocumentSnapshot()!;
    act(() => {
      api.setN2Data(new N2Data());
      api.setFilePath("/d/reopened.json");
      api.addElement("New", "new", "explicit");
      expect(api.markSaved(snapshot, "/d/stale.json")).toBe("document-replaced");
    });
    expect(result.current.filePath).toBe("/d/reopened.json");
    expect(result.current.dirty).toBe(true);
    expect(result.current.savedRevision).not.toBe(snapshot.revision);
  });

  it("advances on collapse and undo/redo without making collapse itself dirty", () => {
    const { result } = setup();
    const api = result.current;
    act(() => api.addElement("Group", "g", "group"));
    const saved = api.captureDocumentSnapshot()!;
    act(() => {
      api.toggleCollapsed("g");
      expect(api.isDocumentCurrent(saved)).toBe(false);
      expect(api.markSaved(saved, "/d/wing.json")).toBe("saved");
    });
    expect(result.current.revision).toBe(saved.revision + 1);
    expect(result.current.dirty).toBe(false);
    act(() => api.applyViewCollapse([]));
    expect(result.current.revision).toBe(saved.revision + 2);
    expect(result.current.dirty).toBe(false);
    act(() => {
      api.undo();
      expect(api.getDocumentState()!.revision).toBe(saved.revision + 3);
      expect(api.getDocumentState()!.dirty).toBe(true);
      api.redo();
      expect(api.getDocumentState()!.revision).toBe(saved.revision + 4);
      expect(api.markSaved(saved, "/d/wing.json")).toBe("newer-changes");
    });
    expect(result.current.dirty).toBe(true);
  });

  it("does not move the saved revision or path backwards after a newer save succeeded", () => {
    const { result } = setup();
    const api = result.current;
    const old = api.captureDocumentSnapshot()!;
    act(() => {
      api.addElement("A", "a", "explicit");
      const current = api.captureDocumentSnapshot()!;
      expect(api.markSaved(current, "/d/latest.json")).toBe("saved");
      expect(api.markSaved(old, "/d/old.json")).toBe("obsolete-save");
    });
    expect(result.current.filePath).toBe("/d/latest.json");
    expect(result.current.dirty).toBe(false);
  });

  it("keeps a recovered document dirty if an earlier snapshot is acknowledged", () => {
    const { result } = setup();
    const api = result.current;
    const old = api.captureDocumentSnapshot()!;
    act(() => {
      api.markUnsaved();
      expect(api.markSaved(old, "/d/wing.json")).toBe("newer-changes");
    });
    expect(result.current.dirty).toBe(true);
  });
});

it("demands a fresh save if an overlapping older write overwrites the current saved target", () => {
  const { result } = setup();
  const api = result.current;
  const old = api.captureDocumentSnapshot()!;
  act(() => {
    api.addElement("A", "a", "explicit");
    const current = api.captureDocumentSnapshot()!;
    expect(api.markSaved(current, "/d/target.json")).toBe("saved");
    expect(api.markSaved(old, "/d/target.json")).toBe("obsolete-save");
    expect(api.getDocumentState()!.dirty).toBe(true);
  });
  expect(result.current.filePath).toBe("/d/target.json");
  expect(result.current.dirty).toBe(true);
  act(() => expect(api.markSaved(api.captureDocumentSnapshot()!, "/d/target.json")).toBe("saved"));
  expect(result.current.dirty).toBe(false);
});
