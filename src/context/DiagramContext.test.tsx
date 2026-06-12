import { describe, it, expect } from "vitest";
import { renderHook, act } from "@testing-library/react";
import type { ReactNode } from "react";
import { N2Data } from "mdo-n2";
import { DiagramProvider, useDiagram } from "./DiagramContext";

const wrapper = ({ children }: { children: ReactNode }) => <DiagramProvider>{children}</DiagramProvider>;

function setup() {
  const hook = renderHook(() => useDiagram(), { wrapper });
  act(() => hook.result.current.setN2Data(new N2Data()));
  return hook;
}

describe("undo/redo", () => {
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

  it("marks the diagram dirty after undo", () => {
    const { result } = setup();
    act(() => result.current.addElement("A", "a", "explicit"));
    act(() => result.current.markSaved());
    expect(result.current.dirty).toBe(false);
    act(() => result.current.undo());
    expect(result.current.dirty).toBe(true);
  });
});
