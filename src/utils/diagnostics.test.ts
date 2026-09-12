// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, it, expect } from "vitest";
import { convert, N2Data, N2Element } from "mdo-n2";
import type { N2DisciplineInput, N2Input } from "mdo-n2";
import { analyzeDiagram, problemCounts, problemsFromOpenWarnings, problemText } from "./diagnostics";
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
      expect(loop.fixText).toBe("Add a solver at the top level");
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
      expect(loop.fixText).toBe("Add a solver at the top level");
    });

    it("adds the solver to the smallest container holding the loop", () => {
      const input = coupled((m) => [{ id: "wing", name: "Wing", type: "partition", disciplines: m }]);
      const [loop] = byRule(analyzeDiagram(load(input)), "unsolved-loop");
      expect(loop.fixText).toBe("Add a solver to Wing");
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
      expect(out.fix).toBeUndefined();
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
      expect(step.target).toEqual({ kind: "elements", ids: ["mda"] });
      expect(step.fix).toEqual({ kind: "expand-process-step", processIndex: 0, stepIndex: 1 });
      expect(step.open).toEqual({ kind: "process", processIndex: 0 });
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
