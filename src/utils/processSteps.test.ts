// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, it, expect } from "vitest";
import { N2Element } from "mdo-n2";
import { isProcessStep, loopsThrough, memberSteps, mergeRepeats, runsWithin, solverScope, stepsFor, withSolverLoop } from "./processSteps";

function mda(): N2Element {
  const group = new N2Element("MDA", "mda", "group");
  const inner = new N2Element("Wing", "wing", "partition");
  inner.children.push(new N2Element("Aero", "aero", "explicit"), new N2Element("Struct", "struct", "explicit"));
  group.children.push(new N2Element("Newton", "newton", "solver"), inner, new N2Element("Loads", "loads", "explicit"));
  return group;
}

describe("process steps", () => {
  it("never takes a container as a step", () => {
    expect(isProcessStep(new N2Element("G", "g", "group"))).toBe(false);
    expect(isProcessStep(new N2Element("P", "p", "partition"))).toBe(false);
    expect(isProcessStep(new N2Element("Opt", "opt", "driver"))).toBe(true);
  });

  it("goes through every element in a container, nested ones included, in diagonal order, looping through its solver", () => {
    // Newton first, its elements, then back to Newton: the iteration
    expect(memberSteps(mda())).toEqual(["newton", "aero", "struct", "loads", "newton"]);
  });

  it("gives a container without a solver its elements in order, with no loop", () => {
    const group = new N2Element("G", "g", "group");
    group.children.push(new N2Element("A", "a", "explicit"), new N2Element("B", "b", "explicit"));
    expect(memberSteps(group)).toEqual(["a", "b"]);
  });

  it("gives an element itself, and a container its members", () => {
    expect(stepsFor(new N2Element("Opt", "opt", "driver"))).toEqual(["opt"]);
    expect(stepsFor(mda())).toEqual(["newton", "aero", "struct", "loads", "newton"]);
    expect(stepsFor(new N2Element("Empty", "empty", "group"))).toEqual([]);
  });

  it("collapses the same element twice in a row", () => {
    expect(mergeRepeats(["a", "a", "b", "a", "a"])).toEqual(["a", "b", "a"]);
  });
});

describe("solvers in processes", () => {
  const inMda = (id: string) => ["newton", "aero", "struct"].includes(id);

  it("finds the stretches of a process inside a scope", () => {
    expect(runsWithin(["opt", "aero", "struct", "opt", "struct"], inMda)).toEqual([
      [1, 3],
      [4, 5],
    ]);
  });

  it("makes every stretch a loop through the solver: first, then back to it", () => {
    expect(withSolverLoop(["opt", "aero", "struct", "opt"], "newton", inMda)).toEqual(["opt", "newton", "aero", "struct", "newton", "opt"]);
    expect(withSolverLoop(["aero", "opt", "struct"], "newton", inMda)).toEqual(["newton", "aero", "newton", "opt", "newton", "struct", "newton"]);
    // Already opened but never closed: only the return is added
    expect(withSolverLoop(["opt", "newton", "aero", "struct", "opt"], "newton", inMda)).toEqual(["opt", "newton", "aero", "struct", "newton", "opt"]);
    // Already a loop: left alone
    expect(withSolverLoop(["opt", "newton", "aero", "newton", "opt"], "newton", inMda)).toEqual(["opt", "newton", "aero", "newton", "opt"]);
  });

  it("tells a stretch that loops through its solver from one that doesn't", () => {
    expect(loopsThrough(["newton", "aero", "struct", "newton"], "newton")).toBe(true);
    expect(loopsThrough(["newton", "aero", "struct"], "newton")).toBe(false);
    expect(loopsThrough(["aero", "struct"], "newton")).toBe(false);
    expect(loopsThrough(["newton"], "newton")).toBe(false);
  });

  it("scopes a group's solver to the group, and a top-level one to everything but drivers", () => {
    const roots = [new N2Element("Opt", "opt", "driver"), mda(), new N2Element("Perf", "perf", "explicit")];
    const group = solverScope(roots, "mda");
    expect(["newton", "aero", "loads", "perf", "opt"].map(group)).toEqual([true, true, true, false, false]);
    const top = solverScope(roots, null);
    expect(["aero", "perf", "opt"].map(top)).toEqual([true, true, false]);
  });
});
