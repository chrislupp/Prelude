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

import { describe, it, expect } from "vitest";
import { convert, N2Data, N2Element } from "mdo-n2";
import type { N2DisciplineInput, N2Input } from "mdo-n2";
import { analyzeDiagram, droppedConnections, loopFeedback, problemCounts, problemsFromOpenWarnings, problemText } from "./diagnostics";
import type { Problem, ProblemRule } from "./diagnostics";
import { applyExtraFields } from "./diagramFile";

function load(input: N2Input): N2Data {
  const { data } = convert(input);
  applyExtraFields(data, input);
  return data;
}

const byRule = (problems: Problem[], rule: ProblemRule) => problems.filter((p) => p.rule === rule);

/** Two disciplines feeding each other, inside whatever `wrap` puts them in. */
function coupled(wrap: (members: N2DisciplineInput[]) => N2DisciplineInput[] = (m) => m): N2Input {
  return {
    disciplines: wrap([
      { id: "aero", name: "Aero", type: "explicit", inputs: ["disp"], outputs: ["loads"] },
      { id: "struct", name: "Struct", type: "explicit", inputs: ["loads"], outputs: ["disp"] },
    ]),
    connections: [
      { source: "aero.loads", sink: "struct.loads" },
      { source: "struct.disp", sink: "aero.disp" },
    ],
  };
}

describe("analyzeDiagram", () => {
  it("has nothing to say about no diagram", () => {
    expect(analyzeDiagram(null)).toEqual([]);
  });

  describe("unsolved-loop", () => {
    it("flags two disciplines that feed each other with no solver anywhere", () => {
      const [loop] = byRule(analyzeDiagram(load(coupled())), "unsolved-loop");
      expect(loop.severity).toBe("warning");
      expect(loop.target).toEqual({ kind: "elements", ids: ["aero", "struct"] });
      expect(problemText(loop)).toBe("Aero and Struct feed each other with no solver to converge them");
      expect(loop.detail).toBe("Aero → Struct → Aero");
      expect(loop.fix).toEqual({ kind: "add-solver", containerId: null });
      expect(loop.fixText).toBe("Add a solver at the top level, route disp back through it");
    });

    it("is satisfied by a solver in the group holding the loop", () => {
      const input = coupled((m) => [
        { id: "mda", name: "MDA", type: "group", disciplines: [{ id: "newton", name: "Newton", type: "solver" }, ...m] },
      ]);
      expect(byRule(analyzeDiagram(load(input)), "unsolved-loop")).toEqual([]);
    });

    it("is satisfied by a solver in a group enclosing that one", () => {
      const input = coupled((m) => [
        {
          id: "outer",
          name: "Outer",
          type: "group",
          disciplines: [{ id: "nlbgs", name: "NLBGS", type: "solver" }, { id: "mda", name: "MDA", type: "group", disciplines: m }],
        },
      ]);
      expect(byRule(analyzeDiagram(load(input)), "unsolved-loop")).toEqual([]);
    });

    it("is satisfied by a solver at the top level", () => {
      const input = coupled((m) => [{ id: "newton", name: "Newton", type: "solver" }, ...m]);
      expect(byRule(analyzeDiagram(load(input)), "unsolved-loop")).toEqual([]);
    });

    it("counts a solver injected from a group's solvers field", () => {
      const input = coupled((m) => [{ id: "mda", name: "MDA", type: "group", solvers: { nonlinear: { name: "Newton" } }, disciplines: m }]);
      expect(byRule(analyzeDiagram(load(input)), "unsolved-loop")).toEqual([]);
    });

    it("isn't satisfied by a solver in a sibling group", () => {
      const input = coupled((m) => [
        { id: "left", name: "Left", type: "group", disciplines: [m[0]] },
        { id: "right", name: "Right", type: "group", disciplines: [{ id: "newton", name: "Newton", type: "solver" }, m[1]] },
      ]);
      const [loop] = byRule(analyzeDiagram(load(input)), "unsolved-loop");
      // The loop spans both groups, so the solver has to be above both
      expect(loop.fixText).toBe("Add a solver at the top level, route disp back through it");
    });

    it("adds the solver to the smallest container holding the loop", () => {
      const input = coupled((m) => [{ id: "wing", name: "Wing", type: "partition", disciplines: m }]);
      const [loop] = byRule(analyzeDiagram(load(input)), "unsolved-loop");
      expect(loop.fixText).toBe("Add a solver to Wing, route disp back through it");
      expect(loop.fix).toEqual({ kind: "add-solver", containerId: "wing" });
    });

    it("ignores an optimizer's loop through a driver", () => {
      const input: N2Input = {
        disciplines: [
          { id: "opt", name: "Optimizer", type: "driver" },
          { id: "aero", name: "Aero", type: "explicit", inputs: ["x"], outputs: ["f"] },
        ],
        connections: [
          { source: "opt.x", sink: "aero.x" },
          { source: "aero.f", sink: "opt.f" },
        ],
      };
      expect(byRule(analyzeDiagram(load(input)), "unsolved-loop")).toEqual([]);
    });

    it("ignores a data block that is both written and read", () => {
      const input: N2Input = {
        disciplines: [
          { id: "db", name: "Store", type: "datablock", inputs: ["w"], outputs: ["r"] },
          { id: "a", name: "A", type: "explicit", inputs: ["r"], outputs: ["w"] },
        ],
        connections: [
          { source: "a.w", sink: "db.w" },
          { source: "db.r", sink: "a.r" },
        ],
      };
      expect(byRule(analyzeDiagram(load(input)), "unsolved-loop")).toEqual([]);
    });

    it("reports a loop of more than three by its first two and a count", () => {
      const input: N2Input = {
        disciplines: ["a", "b", "c", "d"].map((id) => ({ id, name: id.toUpperCase(), type: "explicit" as const, inputs: ["in"], outputs: ["out"] })),
        connections: [
          { source: "a.out", sink: "b.in" },
          { source: "b.out", sink: "c.in" },
          { source: "c.out", sink: "d.in" },
          { source: "d.out", sink: "a.in" },
        ],
      };
      const [loop] = byRule(analyzeDiagram(load(input)), "unsolved-loop");
      expect(problemText(loop)).toBe("A, B and 2 more feed each other with no solver to converge them");
      expect(loop.detail).toBe("A → B → C → D → A");
    });

    it("does not flag a feed-forward chain", () => {
      const input: N2Input = {
        disciplines: [
          { id: "a", name: "A", type: "explicit", outputs: ["x"] },
          { id: "b", name: "B", type: "explicit", inputs: ["x"], outputs: ["y"] },
          { id: "c", name: "C", type: "explicit", inputs: ["y"] },
        ],
        connections: [
          { source: "a.x", sink: "b.x" },
          { source: "b.y", sink: "c.y" },
        ],
      };
      expect(byRule(analyzeDiagram(load(input)), "unsolved-loop")).toEqual([]);
    });
  });

  describe("dangling-target", () => {
    it("flags connections to an element that is gone, with a fix that removes them", () => {
      const data = load(coupled());
      const aero = data.findElement("aero")!;
      aero.addConnection("wing", "loads", "cl");
      aero.addConnection("wing", "loads", "cd");
      const [dangling] = byRule(analyzeDiagram(data), "dangling-target");
      expect(dangling.severity).toBe("error");
      expect(problemText(dangling)).toBe("Aero sends 2 connections to wing, which is not in the diagram");
      expect(dangling.detail).toBe("loads → cl, loads → cd");
      expect(dangling.fixText).toBe("Remove the 2 connections to wing");
      expect(dangling.fix).toEqual({
        kind: "remove-connections",
        ownerId: "aero",
        connections: [
          { targetId: "wing", outputName: "loads", inputName: "cl" },
          { targetId: "wing", outputName: "loads", inputName: "cd" },
        ],
      });
    });

    it("is silent when every target exists", () => {
      expect(byRule(analyzeDiagram(load(coupled())), "dangling-target")).toEqual([]);
    });
  });

  describe("stale-source-id", () => {
    it("flags an element renamed after its connections were made", () => {
      const data = load(coupled());
      // What changing the id in the element editor does today (issue #35)
      data.findElement("aero")!.id = "aerodynamics";
      const [stale] = byRule(analyzeDiagram(data), "stale-source-id");
      expect(stale.severity).toBe("error");
      expect(problemText(stale)).toBe("Connections from Aero still carry its old id aero and will be lost when the diagram is reopened");
      expect(stale.fix).toEqual({ kind: "repair-source-ids", ownerId: "aerodynamics" });
      expect(stale.fixText).toBe("Point them at Aero's current id, aerodynamics");
    });

    it("is silent when the ids agree", () => {
      expect(byRule(analyzeDiagram(load(coupled())), "stale-source-id")).toEqual([]);
    });
  });

  describe("self-connection", () => {
    it("flags an element wired to itself", () => {
      const data = load(coupled());
      data.findElement("aero")!.addConnection("aero", "loads", "disp");
      const [self] = byRule(analyzeDiagram(data), "self-connection");
      expect(self.severity).toBe("error");
      expect(self.fix?.kind).toBe("remove-connections");
    });
  });

  describe("undeclared variables", () => {
    it("flags a connection naming an output or input its ends don't declare", () => {
      const data = load(coupled());
      data.findElement("aero")!.addConnection("struct", "drag", "thrust");
      const problems = analyzeDiagram(data);
      const [out] = byRule(problems, "undeclared-output");
      const [inp] = byRule(problems, "undeclared-input");
      expect(problemText(out)).toBe("Aero sends drag to Struct without declaring it as an output");
      expect(problemText(inp)).toBe("Struct receives thrust from Aero without declaring it as an input");
      expect(out.target).toEqual({ kind: "cell", sourceId: "aero", targetId: "struct" });
      expect(out.open).toEqual({ kind: "connection", sourceId: "aero", targetId: "struct" });
      expect(inp.open).toEqual({ kind: "connection", sourceId: "aero", targetId: "struct" });
      // Declared where the connection says it is
      expect(out.fix).toEqual({ kind: "declare-variables", elementId: "aero", side: "output", names: ["drag"] });
      expect(out.fixText).toBe("Add drag to Aero's outputs");
      expect(inp.fix).toEqual({ kind: "declare-variables", elementId: "struct", side: "input", names: ["thrust"] });
      expect(inp.fixText).toBe("Add thrust to Struct's inputs");
    });

    it("exempts the driver side, whose ports come from its connections", () => {
      const data = new N2Data();
      const opt = new N2Element("Optimizer", "opt", "driver");
      const aero = new N2Element("Aero", "aero", "explicit");
      aero.addInput("x");
      opt.addConnection("aero", "x", "x");
      data.disciplines.push(opt, aero);
      const problems = analyzeDiagram(data);
      expect(byRule(problems, "undeclared-output")).toEqual([]);
      expect(byRule(problems, "undeclared-input")).toEqual([]);
    });
  });

  describe("container-connection", () => {
    it("flags a connection a group carries, which the matrix can't edit", () => {
      const input: N2Input = {
        disciplines: [
          { id: "g", name: "G", type: "group", outputs: ["x"], disciplines: [{ id: "a", name: "A", type: "explicit" }] },
          { id: "b", name: "B", type: "explicit", inputs: ["x"] },
        ],
        connections: [{ source: "g.x", sink: "b.x" }],
      };
      const [c] = byRule(analyzeDiagram(load(input)), "container-connection");
      expect(c.severity).toBe("warning");
      expect(problemText(c)).toBe("The G group sends 1 connection the matrix can't edit");
      expect(c.fix).toEqual({ kind: "remove-connections", ownerId: "g", connections: [{ targetId: "b", outputName: "x", inputName: "x" }] });
    });
  });

  describe("duplicate-id", () => {
    it("flags an id used twice", () => {
      const data = load(coupled());
      data.disciplines.push(new N2Element("Aero again", "aero", "explicit"));
      const [dup] = byRule(analyzeDiagram(data), "duplicate-id");
      expect(dup.severity).toBe("error");
      expect(problemText(dup)).toMatch(/^2 elements share the id aero/);
      expect(dup.fixText).toBe("Give the later one the id aero_1");
      expect(dup.fix).toEqual({ kind: "renumber-duplicates", id: "aero" });
    });

    it("never objects to a shared name, since only ids must be unique", () => {
      const input: N2Input = {
        disciplines: [
          { id: "a1", name: "Aero", type: "explicit" },
          { id: "a2", name: "Aero", type: "explicit" },
        ],
      };
      expect(analyzeDiagram(load(input)).filter((p) => p.severity !== "note")).toEqual([]);
    });
  });

  describe("missing-process-step", () => {
    it("flags a step naming no element, with a fix that removes it", () => {
      const input = { ...coupled(), processes: [{ steps: ["aero", "gone", "struct"] }] };
      const [step] = byRule(analyzeDiagram(load(input)), "missing-process-step");
      expect(problemText(step)).toBe("Step 2 of process 1 names gone, which is not in the diagram");
      expect(step.fix).toEqual({ kind: "remove-process-step", processIndex: 0, stepIndex: 1 });
      expect(step.fixText).toBe("Remove the step");
      // The missing step has nowhere to point, so the rest of the process stands in
      expect(step.target).toEqual({ kind: "elements", ids: ["aero", "struct"] });
      expect(step.open).toEqual({ kind: "process", processIndex: 0 });
    });
  });

  describe("container-process-step", () => {
    it("flags a step that goes to a group instead of the elements in it", () => {
      const input = {
        ...coupled((m) => [{ id: "opt", name: "Optimizer", type: "driver" as const }, { id: "mda", name: "MDA", type: "group" as const, disciplines: m }]),
        processes: [{ steps: ["opt", "mda"] }],
      };
      const [step] = byRule(analyzeDiagram(load(input)), "container-process-step");
      expect(step.severity).toBe("error");
      expect(problemText(step)).toBe("Step 2 of process 1 goes to the MDA group instead of the elements in it");
      expect(step.fixText).toBe("Replace the step with Aero and Struct, in order");
      // The elements it should go to, so revealing it opens the group
      expect(step.target).toEqual({ kind: "elements", ids: ["aero", "struct"] });
      expect(step.fix).toEqual({ kind: "expand-process-step", processIndex: 0, stepIndex: 1 });
      expect(step.open).toEqual({ kind: "process", processIndex: 0 });
      expect(step.processMark).toEqual({ processIndex: 0, stepIndex: 1 });
    });

    it("says expanding an empty one removes the step", () => {
      const input: N2Input = {
        disciplines: [
          { id: "a", name: "A", type: "explicit" },
          { id: "g", name: "G", type: "partition", disciplines: [] },
        ],
        processes: [{ steps: ["a", "g"] }],
      } as N2Input;
      const [step] = byRule(analyzeDiagram(load(input)), "container-process-step");
      // Removing it leaves one step, so the process goes too
      expect(step.fixText).toBe("Remove the step, since G is empty, and the process with it, since fewer than two steps would be left");
    });

    it("is silent for steps through elements inside a group", () => {
      const input = { ...coupled((m) => [{ id: "mda", name: "MDA", type: "group" as const, disciplines: m }]), processes: [{ steps: ["aero", "struct"] }] };
      expect(byRule(analyzeDiagram(load(input)), "container-process-step")).toEqual([]);
    });
  });

  describe("notes", () => {
    it("lists inputs nothing feeds and outputs nothing reads, one row per element", () => {
      const input: N2Input = {
        disciplines: [
          { id: "a", name: "A", type: "explicit", inputs: ["alpha", "mach"], outputs: ["x", "spare"] },
          { id: "b", name: "B", type: "explicit", inputs: ["x"], outputs: [] },
        ],
        connections: [{ source: "a.x", sink: "b.x" }],
      };
      const problems = analyzeDiagram(load(input));
      const [unfed] = byRule(problems, "unfed-inputs");
      const [unread] = byRule(problems, "unread-outputs");
      expect(unfed.severity).toBe("note");
      expect(problemText(unfed)).toBe("A has 2 inputs nothing feeds");
      expect(unfed.detail).toBe("alpha, mach");
      expect(problemText(unread)).toBe("A has 1 output nothing reads");
      expect(unread.detail).toBe("spare");
    });

    it("says an unconnected element is isolated instead of listing each variable", () => {
      const input: N2Input = { disciplines: [{ id: "a", name: "A", type: "explicit", inputs: ["p"], outputs: ["q"] }] };
      const problems = analyzeDiagram(load(input));
      expect(byRule(problems, "isolated-element").map(problemText)).toEqual(["A isn't connected to anything"]);
      expect(byRule(problems, "unfed-inputs")).toEqual([]);
      expect(byRule(problems, "unread-outputs")).toEqual([]);
    });

    it("exempts drivers and solvers", () => {
      const input: N2Input = {
        disciplines: [
          { id: "opt", name: "Optimizer", type: "driver" },
          { id: "newton", name: "Newton", type: "solver" },
        ],
      };
      expect(analyzeDiagram(load(input)).filter((p) => p.severity === "note")).toEqual([]);
    });

    it("notes an empty group", () => {
      const input: N2Input = { disciplines: [{ id: "g", name: "G", type: "group", disciplines: [] }] };
      expect(byRule(analyzeDiagram(load(input)), "empty-container").map(problemText)).toEqual(["The G group is empty"]);
    });
  });

  it("keeps the same keys when the same diagram is analysed again", () => {
    const data = load(coupled());
    data.findElement("aero")!.addConnection("wing", "loads", "cl");
    const first = analyzeDiagram(data).map((p) => p.key);
    expect(analyzeDiagram(data).map((p) => p.key)).toEqual(first);
    expect(new Set(first).size).toBe(first.length);
  });
});

describe("loopFeedback", () => {
  it("finds the connections running back up the diagonal inside a loop", () => {
    expect(loopFeedback(load(coupled()), null)).toEqual([{ sourceId: "struct", targetId: "aero", outputName: "disp", inputName: "disp" }]);
  });

  it("leaves out a connection running back with no loop behind it", () => {
    const input: N2Input = {
      disciplines: [
        { id: "a", name: "A", type: "explicit", inputs: ["y"] },
        { id: "b", name: "B", type: "explicit", outputs: ["y"] },
      ],
      connections: [{ source: "b.y", sink: "a.y" }],
    };
    expect(loopFeedback(load(input), null)).toEqual([]);
  });

  it("keeps to the container it is asked about", () => {
    const input = coupled((m) => [{ id: "mda", name: "MDA", type: "group", disciplines: m }, { id: "other", name: "Other", type: "group", disciplines: [] }]);
    expect(loopFeedback(load(input), "mda")).toHaveLength(1);
    expect(loopFeedback(load(input), "other")).toEqual([]);
  });
});

describe("unconnected-solver", () => {
  it("proposes routing the loop's feedback through a solver wired to nothing", () => {
    const input = coupled((m) => [{ id: "mda", name: "MDA", type: "group", disciplines: [{ id: "newton", name: "Newton", type: "solver" }, ...m] }]);
    const [solver] = byRule(analyzeDiagram(load(input)), "unconnected-solver");
    expect(solver.severity).toBe("warning");
    expect(problemText(solver)).toBe("Newton isn't connected to the loop it converges");
    expect(solver.fix).toEqual({ kind: "route-through-solver", solverId: "newton", containerId: "mda" });
    expect(solver.fixText).toBe("Route disp from Struct back to Aero through Newton");
  });

  it("only warns, and says what to check, when there is no loop for it to converge", () => {
    const input: N2Input = {
      disciplines: [
        { id: "g", name: "G", type: "group", disciplines: [{ id: "newton", name: "Newton", type: "solver" }, { id: "a", name: "A", type: "explicit" }] },
      ],
    };
    const [solver] = byRule(analyzeDiagram(load(input)), "unconnected-solver");
    expect(problemText(solver)).toBe("Newton isn't connected to anything, and nothing in G feeds back for it to converge");
    expect(solver.fix).toBeUndefined();
    expect(solver.checkText).toBe("Whether G needs Newton at all");
  });

  it("is silent for a solver that is wired in", () => {
    const input: N2Input = {
      disciplines: [
        { id: "newton", name: "Newton", type: "solver" },
        { id: "aero", name: "Aero", type: "explicit", inputs: ["disp"], outputs: ["loads"] },
        { id: "struct", name: "Struct", type: "explicit", inputs: ["loads"], outputs: ["disp"] },
      ],
      connections: [
        { source: "aero.loads", sink: "struct.loads" },
        { source: "newton.disp", sink: "aero.disp" },
        { source: "struct.disp", sink: "newton.disp" },
      ],
    };
    expect(byRule(analyzeDiagram(load(input)), "unconnected-solver")).toEqual([]);
  });
});

describe("processes that skip a solver", () => {
  /** Opt drives Aero and Struct, which feed each other inside MDA. */
  const mda = (withSolver: boolean, steps: string[]): N2Input =>
    ({
      disciplines: [
        { id: "opt", name: "Optimizer", type: "driver" },
        {
          id: "mda",
          name: "MDA",
          type: "group",
          disciplines: [
            ...(withSolver ? [{ id: "newton", name: "Newton", type: "solver" }] : []),
            { id: "aero", name: "Aero", type: "explicit", inputs: ["disp"], outputs: ["loads"] },
            { id: "struct", name: "Struct", type: "explicit", inputs: ["loads"], outputs: ["disp"] },
          ],
        },
      ],
      connections: [
        { source: "aero.loads", sink: "struct.loads" },
        { source: "struct.disp", sink: "aero.disp" },
      ],
      processes: [{ steps }],
    }) as N2Input;

  it("flags a process that runs a group's elements without the group's solver", () => {
    const [skip] = byRule(analyzeDiagram(load(mda(true, ["opt", "aero", "struct", "opt"]))), "process-skips-solver");
    expect(skip.severity).toBe("warning");
    expect(problemText(skip)).toBe("Process 1 runs Aero and Struct without their solver, Newton");
    expect(skip.fix).toEqual({ kind: "loop-through-solver", processIndex: 0, solverId: "newton", containerId: "mda" });
    expect(skip.fixText).toBe("Loop process 1 through Newton: Newton, Aero and Struct, then back to Newton");
    expect(skip.open).toEqual({ kind: "process", processIndex: 0 });
  });

  it("flags a process that visits the solver but never comes back to it", () => {
    const [open] = byRule(analyzeDiagram(load(mda(true, ["opt", "newton", "aero", "struct", "opt"]))), "process-skips-solver");
    expect(problemText(open)).toBe("Process 1 doesn't loop Aero and Struct back through Newton, so the iteration never closes");
    expect(open.fixText).toBe("Loop process 1 through Newton: Newton, Aero and Struct, then back to Newton");
  });

  it("is satisfied when the process loops through the solver", () => {
    expect(byRule(analyzeDiagram(load(mda(true, ["opt", "newton", "aero", "struct", "newton", "opt"]))), "process-skips-solver")).toEqual([]);
  });

  it("says the loop's own fix will put the new solver into the process", () => {
    const [loop] = byRule(analyzeDiagram(load(mda(false, ["opt", "aero", "struct", "opt"]))), "unsolved-loop");
    expect(loop.fixText).toBe("Add a solver to MDA, route disp back through it and loop process 1 through it");
  });
});

describe("droppedConnections", () => {
  it("finds both ends of every connection that named a missing element", () => {
    const input: N2Input = {
      disciplines: [
        { id: "struct", name: "Struct", type: "explicit", outputs: ["mass"] },
        { id: "perf", name: "Performance", type: "explicit", inputs: ["mass", "x"] },
      ],
      connections: [
        { source: "struct.mass", sink: ["perf.mass", "wing.mass"] },
        { source: "ghost.x", sink: "perf.x" },
      ],
    };
    const { data } = convert(input);
    expect(droppedConnections(input, data)).toEqual([
      { source: "struct.mass", sink: "wing.mass", missing: "target" },
      { source: "ghost.x", sink: "perf.x", missing: "source" },
    ]);
  });

  it("counts an injected solver as present", () => {
    const input = {
      disciplines: [
        { id: "mda", name: "MDA", type: "group", solvers: { nonlinear: { name: "Newton" } }, disciplines: [{ id: "a", name: "A", type: "explicit", inputs: ["r"] }] },
      ],
      connections: [{ source: "mda_nl_solver.r", sink: "a.r" }],
    } as N2Input;
    const { data } = convert(input);
    expect(droppedConnections(input, data)).toEqual([]);
  });
});

describe("every error and warning leads somewhere", () => {
  // One diagram that sets off every rule that can be an error or a warning.
  // A row with neither a fix, an editor to open, nor something to check
  // would leave you knowing a thing is wrong and nothing about where.
  it("gives each one a fix, an editor to open, or something to check", () => {
    const input = {
      disciplines: [
        { id: "opt", name: "Optimizer", type: "driver" },
        {
          id: "mda",
          name: "MDA",
          type: "group",
          outputs: ["g"],
          disciplines: [
            { id: "newton", name: "Newton", type: "solver" },
            { id: "aero", name: "Aero", type: "explicit", inputs: ["disp"], outputs: ["loads"] },
            { id: "struct", name: "Struct", type: "explicit", inputs: ["loads"], outputs: ["disp"] },
          ],
        },
        { id: "c1", name: "C1", type: "explicit", inputs: ["y"], outputs: ["x"] },
        { id: "c2", name: "C2", type: "explicit", inputs: ["x"], outputs: ["y"] },
        { id: "perf", name: "Performance", type: "explicit", inputs: ["g", "mass"] },
      ],
      connections: [
        { source: "aero.loads", sink: "struct.loads" },
        { source: "struct.disp", sink: "aero.disp" },
        { source: "c1.x", sink: "c2.x" },
        { source: "c2.y", sink: "c1.y" },
        { source: "mda.g", sink: "c2.g" },
        { source: "struct.mass", sink: "wing.mass" },
      ],
      processes: [{ steps: ["opt", "aero", "struct", "mda", "ghost", "perf"] }],
    } as N2Input;
    const { data, warnings } = convert(input);
    applyExtraFields(data, input);
    const perf = data.findElement("perf")!;
    const aero = data.findElement("aero")!;
    aero.addConnection("aero", "loads", "disp"); // self-connection
    aero.addConnection("gone", "loads", "x"); // dangling target
    aero.addConnection("c2", "drag", "thrust"); // undeclared output and input
    perf.addConnection("opt", "mass", "mass");
    perf.id = "performance"; // its connection still records "perf": a stale source id
    data.disciplines.push(new N2Element("Copy", "c1", "explicit")); // duplicate id

    const problems = [...analyzeDiagram(data), ...problemsFromOpenWarnings(warnings, data, droppedConnections(input, data))];
    const serious = problems.filter((p) => p.severity !== "note");
    const rules = new Set(serious.map((p) => p.rule));
    for (const rule of [
      "duplicate-id",
      "self-connection",
      "dangling-target",
      "stale-source-id",
      "undeclared-output",
      "undeclared-input",
      "container-process-step",
      "missing-process-step",
      "process-skips-solver",
      "unconnected-solver",
      "unsolved-loop",
      "container-connection",
      "opened-missing-target",
      "opened-added-output",
    ] as ProblemRule[]) {
      expect(rules, rule).toContain(rule);
    }
    for (const p of serious) {
      expect(Boolean(p.fix || p.open || p.checkText), `${p.rule}: ${problemText(p)}`).toBe(true);
    }
  });
});

describe("problemsFromOpenWarnings", () => {
  // The real strings, from mdo-n2 itself, so a change of wording fails here
  // rather than quietly turning every row into an unparsed one.
  const broken: N2Input = {
    disciplines: [
      { id: "aero", name: "Aero", type: "explicit", inputs: [], outputs: [] },
      { id: "struct", name: "Struct", type: "explicit", inputs: [], outputs: [] },
    ],
    connections: [
      { source: "ghost.x", sink: "struct.x" },
      { source: "aero.loads", sink: ["struct.loads", "wing.loads"] },
    ],
  };

  it("turns each of mdo-n2's warnings into a When opened row", () => {
    const { data, warnings } = convert(broken);
    const problems = problemsFromOpenWarnings(warnings, data);
    expect(problems.map((p) => p.rule)).toEqual(["opened-missing-source", "opened-added-output", "opened-added-input", "opened-missing-target"]);
    expect(problems.every((p) => p.source === "open" && p.severity === "warning")).toBe(true);
    expect(problems.map(problemText)).toEqual([
      "A connection from ghost was dropped: no element has that id",
      "loads was added to Aero as an output, because a connection uses it",
      "loads was added to Struct as an input, because a connection uses it",
      "A connection to wing was dropped: no element has that id",
    ]);
    expect(problems[1].target).toEqual({ kind: "elements", ids: ["aero"] });
    expect(problems[0].target).toBeNull();
  });

  it("leaves out ports added to a driver, whose ports come from its connections by design", () => {
    const input: N2Input = {
      disciplines: [
        { id: "opt", name: "Optimizer", type: "driver" },
        { id: "aero", name: "Aero", type: "explicit", inputs: ["twist"], outputs: ["CL"] },
      ],
      connections: [
        { source: "opt.twist", sink: "aero.twist" },
        { source: "aero.CL", sink: "opt.CL" },
      ],
    };
    const { data, warnings } = convert(input);
    expect(warnings).toHaveLength(2);
    expect(problemsFromOpenWarnings(warnings, data)).toEqual([]);
  });

  it("names the element that lost a dropped connection, and what to check on it", () => {
    const { data, warnings } = convert(broken);
    const problems = problemsFromOpenWarnings(warnings, data, droppedConnections(broken, data));
    const [lostSink] = problems.filter((p) => p.rule === "opened-missing-target");
    expect(problemText(lostSink)).toBe("The connection from Aero's loads to wing.loads was dropped: no element has the id wing");
    expect(lostSink.target).toEqual({ kind: "elements", ids: ["aero"] });
    expect(lostSink.checkText).toBe("Aero's loads goes nowhere now; connect it in the matrix if it should");
    const [lostSource] = problems.filter((p) => p.rule === "opened-missing-source");
    expect(problemText(lostSource)).toBe("The connection from ghost.x into Struct's x was dropped: no element has the id ghost");
    expect(lostSource.target).toEqual({ kind: "elements", ids: ["struct"] });
    expect(lostSource.checkText).toBe("Struct's x has nothing feeding it now; connect it in the matrix if something should");
  });

  it("offers to dismiss each row, since what it reports already happened", () => {
    const { data, warnings } = convert(broken);
    const problems = problemsFromOpenWarnings(warnings, data, droppedConnections(broken, data));
    expect(problems.every((p) => p.fix?.kind === "dismiss-open-warning")).toBe(true);
    const lost = problems.find((p) => p.rule === "opened-missing-target")!;
    expect(lost.fixText).toBe("Dismiss this; the connection was already dropped when the file was opened");
    // What to check stays alongside it
    expect(lost.checkText).toMatch(/goes nowhere now/);
  });

  it("hides a dismissed row and leaves the others matched to their own connections", () => {
    // Two connections into the same missing sink, from different sources
    const input: N2Input = {
      disciplines: [
        { id: "a", name: "A", type: "explicit", outputs: ["x"] },
        { id: "b", name: "B", type: "explicit", outputs: ["x"] },
      ],
      connections: [
        { source: "a.x", sink: "gone.x" },
        { source: "b.x", sink: "gone.x" },
      ],
    };
    const { data, warnings } = convert(input);
    const dropped = droppedConnections(input, data);
    const all = problemsFromOpenWarnings(warnings, data, dropped);
    const first = all.find((p) => p.rule === "opened-missing-target")!;
    const index = (first.fix as { index: number }).index;
    const rest = problemsFromOpenWarnings(warnings, data, dropped, [index]);
    expect(rest.map(problemText)).not.toContain(problemText(first));
    const remaining = rest.filter((p) => p.rule === "opened-missing-target");
    expect(remaining.map(problemText)).toEqual(["The connection from B's x to gone.x was dropped: no element has the id gone"]);
  });

  it("keeps a warning it doesn't recognise, as mdo-n2 wrote it", () => {
    const [p] = problemsFromOpenWarnings(["Something new happened"]);
    expect(p.rule).toBe("opened-other");
    expect(problemText(p)).toBe("Something new happened");
  });
});

describe("problemCounts", () => {
  it("counts errors and warnings and never notes", () => {
    const data = load({ disciplines: [{ id: "a", name: "A", type: "explicit" }] });
    data.findElement("a")!.addConnection("gone", "x", "y");
    expect(problemCounts(analyzeDiagram(data))).toEqual({ error: 1, warning: 0 });
  });
});
