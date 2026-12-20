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

import type { N2ConnectionInput, N2Data, N2DisciplineInput, N2Element, N2Input } from "mdo-n2";
import { CONTAINER_TYPES, isDriverLike, walkElements } from "./elementTree";
import { isProcessStep, loopsThrough, memberSteps, mergeRepeats, runsWithin, solverScope } from "./processSteps";
import { numberedElementId } from "./elementNaming";

/**
 * What the Problems panel reports about a diagram's meaning, as opposed to its
 * syntax — mdo-n2's `validateInput` already refuses a file that is not a
 * diagram at all. Everything here is read off a diagram that loaded fine and
 * draws fine, which is exactly why none of it is visible on the canvas.
 *
 * A problem holds ids and strings only, never an element. The diagram is
 * mutated in place and the undo clone is shallow, so a held element could be a
 * different one by the time anything reads it.
 */

/** Errors break the model, warnings probably do, notes are often intentional. */
export type Severity = "error" | "warning" | "note";

/** Found by analysing the diagram now, or reported by mdo-n2 while opening it. */
export type ProblemSource = "model" | "open";

export type ProblemRule =
  | "dangling-target"
  | "stale-source-id"
  | "self-connection"
  | "undeclared-output"
  | "undeclared-input"
  | "duplicate-id"
  | "missing-process-step"
  | "container-process-step"
  | "process-skips-solver"
  | "unconnected-solver"
  | "unsolved-loop"
  | "container-connection"
  | "isolated-element"
  | "unfed-inputs"
  | "unread-outputs"
  | "empty-container"
  | "opened-missing-source"
  | "opened-missing-target"
  | "opened-added-output"
  | "opened-added-input"
  | "opened-other";

/**
 * A message is built from parts so the panel can style each the way the rest
 * of the app does: element names as text, variables in the accent mono, ids in
 * plain mono.
 */
export type MessagePart = string | { element: string } | { variable: string } | { id: string };

/** Where choosing the problem takes you: elements to outline, or one matrix cell. */
export type ProblemTarget =
  | { kind: "elements"; ids: string[] }
  | { kind: "cell"; sourceId: string; targetId: string }
  | null;

export interface ConnectionRef {
  targetId: string;
  outputName: string;
  inputName: string;
}

/**
 * The editor a problem is fixed in, opened by the row's Open action with the
 * thing that is wrong in front of you: the connection popover (which marks an
 * undeclared variable) or the process editor (which marks a bad step).
 */
export type OpenTarget =
  | { kind: "connection"; sourceId: string; targetId: string }
  | { kind: "process"; processIndex: number };

/** A repair the panel can make itself, for things the matrix cannot reach. */
export type QuickFix =
  | { kind: "remove-connections"; ownerId: string; connections: ConnectionRef[] }
  | { kind: "repair-source-ids"; ownerId: string }
  | { kind: "remove-process-step"; processIndex: number; stepIndex: number }
  | { kind: "expand-process-step"; processIndex: number; stepIndex: number }
  /** A solver as the first child of the container (null: the top level), put into the processes too. */
  | { kind: "add-solver"; containerId: string | null }
  | { kind: "loop-through-solver"; processIndex: number; solverId: string; containerId: string | null }
  | { kind: "declare-variables"; elementId: string; side: "output" | "input"; names: string[] }
  /** Routes the loop's feedback through the solver instead of straight back. */
  | { kind: "route-through-solver"; solverId: string; containerId: string | null }
  /** Takes one When opened row away; what it reported already happened. */
  | { kind: "dismiss-open-warning"; index: number }
  /** A fresh id for every element but the first that has this one. */
  | { kind: "renumber-duplicates"; id: string };

export interface Problem {
  /** Stable across recomputes, so the row you chose stays chosen while you edit. */
  key: string;
  rule: ProblemRule;
  severity: Severity;
  source: ProblemSource;
  parts: MessagePart[];
  /** A second line: a loop's path, or the variables a note is about. */
  detail?: string;
  /**
   * What the fix will do, in words, shown with its button: which connections
   * go, which solver is added and where, which ids are given out.
   */
  fixText?: string;
  /**
   * Where there is nothing to apply — what happened on opening is already
   * done — what to look at instead, shown in the fix's place.
   */
  checkText?: string;
  open?: OpenTarget;
  target: ProblemTarget;
  /** A process step the problem is about; the arrows into and out of it are marked on the canvas. */
  processMark?: { processIndex: number; stepIndex: number };
  fix?: QuickFix;
}

/** The message as plain text, for labels and tests. */
export function problemText(problem: Problem): string {
  return problem.parts
    .map((p) => (typeof p === "string" ? p : "element" in p ? p.element : "variable" in p ? p.variable : p.id))
    .join("");
}

/** "a", "a and b", "a, b and c", each item turned into its parts by `part`. */
function listParts<T>(items: T[], part: (item: T) => MessagePart | MessagePart[]): MessagePart[] {
  const out: MessagePart[] = [];
  items.forEach((item, i) => {
    if (i > 0) out.push(i === items.length - 1 ? " and " : ", ");
    const p = part(item);
    out.push(...(Array.isArray(p) ? p : [p]));
  });
  return out;
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/** "A", "A and B", "A, B and C", or "A, B and 3 more" past three. */
function nameList(names: string[]): string {
  if (names.length > 3) return `${names[0]}, ${names[1]} and ${names.length - 2} more`;
  return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/**
 * Leaf elements that iterate with their neighbours. Drivers and solvers close
 * loops by design — an optimizer is fed back its objective — and a data block
 * both read and written would pair up with every writer that also reads it,
 * so neither says anything about whether disciplines need converging.
 */
function isLoopMember(el: N2Element): boolean {
  return !CONTAINER_TYPES.has(el.type) && !isDriverLike(el) && el.type !== "datablock";
}

/** Tarjan's strongly connected components over the given adjacency. */
function stronglyConnected(nodes: string[], edges: Map<string, string[]>): string[][] {
  let index = 0;
  const indexOf = new Map<string, number>();
  const low = new Map<string, number>();
  const stack: string[] = [];
  const onStack = new Set<string>();
  const out: string[][] = [];

  const visit = (v: string) => {
    indexOf.set(v, index);
    low.set(v, index);
    index++;
    stack.push(v);
    onStack.add(v);
    for (const w of edges.get(v) ?? []) {
      if (!indexOf.has(w)) {
        visit(w);
        low.set(v, Math.min(low.get(v)!, low.get(w)!));
      } else if (onStack.has(w)) {
        low.set(v, Math.min(low.get(v)!, indexOf.get(w)!));
      }
    }
    if (low.get(v) === indexOf.get(v)) {
      const component: string[] = [];
      let w: string;
      do {
        w = stack.pop()!;
        onStack.delete(w);
        component.push(w);
      } while (w !== v);
      out.push(component);
    }
  };

  for (const v of nodes) if (!indexOf.has(v)) visit(v);
  return out;
}

/** The shortest cycle through `start` inside a component, as ids ending where it began. */
function cycleThrough(start: string, members: Set<string>, edges: Map<string, string[]>): string[] {
  const prev = new Map<string, string>();
  const queue = [start];
  while (queue.length > 0) {
    const v = queue.shift()!;
    for (const w of edges.get(v) ?? []) {
      if (!members.has(w)) continue;
      if (w === start) {
        const path = [start];
        for (let at = v; at !== start; at = prev.get(at)!) path.unshift(at);
        path.unshift(start);
        return path;
      }
      if (!prev.has(w)) {
        prev.set(w, v);
        queue.push(w);
      }
    }
  }
  return [start, start];
}

/** A connection by its ends and variables, with no element held. */
export interface Coupling {
  sourceId: string;
  targetId: string;
  outputName: string;
  inputName: string;
}

/**
 * The feedback a solver in this container converges: the connections inside
 * its scope that run back up the diagonal between elements of the same loop.
 * A connection running back with no loop behind it needs reordering, not
 * converging, so it isn't one of them.
 */
export function loopFeedback(data: N2Data, containerId: string | null): Coupling[] {
  const entries = walkElements(data.disciplines);
  const order = new Map<string, number>();
  entries.forEach(({ el }, i) => {
    if (!order.has(el.id)) order.set(el.id, i);
  });
  const inScope = solverScope(data.disciplines, containerId);
  const members = entries.map(({ el }) => el).filter((el) => isLoopMember(el) && inScope(el.id));
  const ids = new Set(members.map((el) => el.id));
  const edges = new Map(
    members.map((el) => [el.id, [...new Set(el.conn.filter((c) => c.targetElementId !== el.id && ids.has(c.targetElementId)).map((c) => c.targetElementId))]]),
  );
  const loopOf = new Map<string, number>();
  stronglyConnected([...ids], edges).forEach((component, k) => {
    if (component.length > 1) for (const id of component) loopOf.set(id, k);
  });
  const feedback: Coupling[] = [];
  for (const el of members) {
    const loop = loopOf.get(el.id);
    if (loop === undefined) continue;
    for (const c of el.conn) {
      if (loopOf.get(c.targetElementId) === loop && order.get(el.id)! > order.get(c.targetElementId)!) {
        feedback.push({ sourceId: el.id, targetId: c.targetElementId, outputName: c.outputName, inputName: c.inputName });
      }
    }
  }
  return feedback;
}

export function analyzeDiagram(data: N2Data | null): Problem[] {
  if (!data) return [];
  const problems: Problem[] = [];
  const entries = walkElements(data.disciplines);
  const byId = new Map<string, N2Element>();
  const parentOf = new Map<string, string | null>();
  const order = new Map<string, number>();
  const idUses = new Map<string, number>();
  for (const [i, { el, parentId }] of entries.entries()) {
    idUses.set(el.id, (idUses.get(el.id) ?? 0) + 1);
    if (byId.has(el.id)) continue;
    byId.set(el.id, el);
    parentOf.set(el.id, parentId);
    order.set(el.id, i);
  }
  const nameOf = (id: string) => byId.get(id)?.name ?? id;

  // ── Duplicate ids ──────────────────────────────────────────────────────────
  for (const [id, uses] of idUses) {
    if (uses < 2) continue;
    problems.push({
      key: `duplicate-id:${id}`,
      rule: "duplicate-id",
      severity: "error",
      source: "model",
      parts: [`${uses} elements share the id `, { id }, ", so connections and steps naming it are ambiguous"],
      target: { kind: "elements", ids: [id] },
      fix: { kind: "renumber-duplicates", id },
      // The ids the fix will hand out, worked out the way it will. Whatever
      // names the id resolves to the first on the diagonal, which keeps it.
      fixText: (() => {
        const taken = entries.map(({ el }) => el.id);
        const next: string[] = [];
        for (let k = 1; k < uses; k++) {
          const fresh = numberedElementId(id, taken);
          taken.push(fresh);
          next.push(fresh);
        }
        return uses === 2 ? `Give the later one the id ${next[0]}` : `Give the later ${uses - 1} the ids ${next.join(", ")}`;
      })(),
    });
  }

  // ── Connections ────────────────────────────────────────────────────────────
  // Each connection lives on its source. The owner, not the id the connection
  // recorded when it was made, is the source: a rename changes only the
  // former, and the file is written from the latter.
  const fedInputs = new Map<string, Set<string>>();
  const readOutputs = new Map<string, Set<string>>();
  for (const { el: owner } of entries) {
    const staleIds = new Set<string>();
    const dangling = new Map<string, ConnectionRef[]>();
    const viaContainer = new Map<string, ConnectionRef[]>();
    const undeclaredOut = new Map<string, Set<string>>();
    const undeclaredIn = new Map<string, Set<string>>();

    for (const c of owner.conn) {
      const ref = { targetId: c.targetElementId, outputName: c.outputName, inputName: c.inputName };
      if (c.sourceElementId !== owner.id) staleIds.add(c.sourceElementId);

      if (c.targetElementId === owner.id) {
        problems.push({
          key: `self-connection:${owner.id}:${c.outputName}:${c.inputName}`,
          rule: "self-connection",
          severity: "error",
          source: "model",
          parts: [{ element: owner.name }, " is connected to itself (", { variable: c.outputName }, " → ", { variable: c.inputName }, ")"],
          target: { kind: "elements", ids: [owner.id] },
          fix: { kind: "remove-connections", ownerId: owner.id, connections: [ref] },
          fixText: "Remove this connection",
        });
        continue;
      }

      const target = byId.get(c.targetElementId);
      if (!target) {
        dangling.set(c.targetElementId, [...(dangling.get(c.targetElementId) ?? []), ref]);
        continue;
      }

      if (CONTAINER_TYPES.has(owner.type) || CONTAINER_TYPES.has(target.type)) {
        viaContainer.set(target.id, [...(viaContainer.get(target.id) ?? []), ref]);
        continue;
      }

      if (!fedInputs.has(target.id)) fedInputs.set(target.id, new Set());
      fedInputs.get(target.id)!.add(c.inputName);
      if (!readOutputs.has(owner.id)) readOutputs.set(owner.id, new Set());
      readOutputs.get(owner.id)!.add(c.outputName);

      // A driver's ports are filled in from its connections at render time,
      // so on that side a name missing from the list means nothing.
      if (!isDriverLike(owner) && !owner.outputs.includes(c.outputName)) {
        if (!undeclaredOut.has(target.id)) undeclaredOut.set(target.id, new Set());
        undeclaredOut.get(target.id)!.add(c.outputName);
      }
      if (!isDriverLike(target) && !target.inputs.includes(c.inputName)) {
        if (!undeclaredIn.has(target.id)) undeclaredIn.set(target.id, new Set());
        undeclaredIn.get(target.id)!.add(c.inputName);
      }
    }

    if (staleIds.size > 0) {
      const old = [...staleIds];
      problems.push({
        key: `stale-source-id:${owner.id}`,
        rule: "stale-source-id",
        severity: "error",
        source: "model",
        parts: [
          "Connections from ",
          { element: owner.name },
          ` still carry ${plural(old.length, "its old id", "old ids")} `,
          ...listParts(old, (id) => ({ id })),
          " and will be lost when the diagram is reopened",
        ],
        target: { kind: "elements", ids: [owner.id] },
        fix: { kind: "repair-source-ids", ownerId: owner.id },
        fixText: `Point them at ${owner.name}'s current id, ${owner.id}`,
      });
    }

    for (const [missing, refs] of dangling) {
      problems.push({
        key: `dangling-target:${owner.id}:${missing}`,
        rule: "dangling-target",
        severity: "error",
        source: "model",
        parts: [
          { element: owner.name },
          ` sends ${refs.length} ${plural(refs.length, "connection", "connections")} to `,
          { id: missing },
          ", which is not in the diagram",
        ],
        detail: refs.map((r) => `${r.outputName} → ${r.inputName}`).join(", "),
        target: { kind: "elements", ids: [owner.id] },
        fix: { kind: "remove-connections", ownerId: owner.id, connections: refs },
        fixText: `Remove ${plural(refs.length, "the connection", `the ${refs.length} connections`)} to ${missing}`,
      });
    }

    for (const [targetId, refs] of viaContainer) {
      const container = CONTAINER_TYPES.has(owner.type) ? owner : byId.get(targetId)!;
      problems.push({
        key: `container-connection:${owner.id}:${targetId}`,
        rule: "container-connection",
        severity: "warning",
        source: "model",
        parts: [
          "The ",
          { element: container.name },
          ` ${container.type} ${container === owner ? "sends" : "receives"} ${refs.length} ${plural(refs.length, "connection", "connections")} the matrix can't edit`,
        ],
        detail: `${owner.name} → ${nameOf(targetId)}: ${refs.map((r) => `${r.outputName} → ${r.inputName}`).join(", ")}`,
        target: { kind: "elements", ids: [container.id] },
        fix: { kind: "remove-connections", ownerId: owner.id, connections: refs },
        fixText: `Remove ${plural(refs.length, "the connection", `the ${refs.length} connections`)} from ${owner.name} to ${nameOf(targetId)}`,
      });
    }

    for (const [targetId, names] of undeclaredOut) {
      const vars = [...names];
      problems.push({
        key: `undeclared-output:${owner.id}:${targetId}`,
        rule: "undeclared-output",
        severity: "error",
        source: "model",
        parts: [
          { element: owner.name },
          " sends ",
          ...listParts(vars, (v) => ({ variable: v })),
          " to ",
          { element: nameOf(targetId) },
          ` without declaring ${plural(vars.length, "it as an output", "them as outputs")}`,
        ],
        target: { kind: "cell", sourceId: owner.id, targetId },
        open: { kind: "connection", sourceId: owner.id, targetId },
        fix: { kind: "declare-variables", elementId: owner.id, side: "output", names: vars },
        fixText: `Add ${nameList(vars)} to ${owner.name}'s outputs`,
      });
    }

    for (const [targetId, names] of undeclaredIn) {
      const vars = [...names];
      problems.push({
        key: `undeclared-input:${owner.id}:${targetId}`,
        rule: "undeclared-input",
        severity: "error",
        source: "model",
        parts: [
          { element: nameOf(targetId) },
          " receives ",
          ...listParts(vars, (v) => ({ variable: v })),
          " from ",
          { element: owner.name },
          ` without declaring ${plural(vars.length, "it as an input", "them as inputs")}`,
        ],
        target: { kind: "cell", sourceId: owner.id, targetId },
        open: { kind: "connection", sourceId: owner.id, targetId },
        fix: { kind: "declare-variables", elementId: targetId, side: "input", names: vars },
        fixText: `Add ${nameList(vars)} to ${nameOf(targetId)}'s inputs`,
      });
    }
  }

  // ── Process steps ──────────────────────────────────────────────────────────
  data.processes.forEach((process, processIndex) => {
    process.steps.forEach((step, stepIndex) => {
      const el = byId.get(step);
      // Both fixes drop a process left with fewer than two steps, so say so
      const leaves = (replacement: string[]) =>
        mergeRepeats([...process.steps.slice(0, stepIndex), ...replacement, ...process.steps.slice(stepIndex + 1)]).length < 2
          ? `, and the process with it, since fewer than two steps would be left`
          : "";
      if (el && !isProcessStep(el)) {
        const members = memberSteps(el);
        problems.push({
          key: `container-process-step:${processIndex}:${stepIndex}:${step}`,
          rule: "container-process-step",
          severity: "error",
          source: "model",
          parts: [`Step ${stepIndex + 1} of process ${processIndex + 1} goes to the `, { element: el.name }, ` ${el.type} instead of the elements in it`],
          // The elements the step should go to, so choosing it opens the
          // container to show them; an empty one has only itself to show
          target: { kind: "elements", ids: members.length > 0 ? members : [el.id] },
          fix: { kind: "expand-process-step", processIndex, stepIndex },
          fixText:
            members.length === 0
              ? `Remove the step, since ${el.name} is empty${leaves([])}`
              : members.length > 2 && members[0] === members[members.length - 1] && el.children.some((c) => c.id === members[0])
                ? `Replace the step with a loop: ${nameList(members.map(nameOf))}${leaves(members)}`
                : `Replace the step with ${nameList(members.map(nameOf))}, in order${leaves(members)}`,
          open: { kind: "process", processIndex },
          // The arrow into the group is the thing that is wrong
          processMark: { processIndex, stepIndex },
        });
        return;
      }
      if (el) return;
      // The step itself has nowhere to point, so the rest of its process
      // stands in for where the problem is
      const present = [...new Set(process.steps.filter((s) => byId.has(s)))];
      problems.push({
        key: `missing-process-step:${processIndex}:${stepIndex}:${step}`,
        rule: "missing-process-step",
        severity: "error",
        source: "model",
        parts: [`Step ${stepIndex + 1} of process ${processIndex + 1} names `, { id: step }, ", which is not in the diagram"],
        target: present.length > 0 ? { kind: "elements", ids: present } : null,
        fix: { kind: "remove-process-step", processIndex, stepIndex },
        fixText: `Remove the step${leaves([])}`,
        open: { kind: "process", processIndex },
      });
    });
  });

  // ── Processes that don't loop through their solver ─────────────────────────
  // A solver iterates what it converges, so a process through those elements
  // has to cycle: the solver first, its elements, then back to the solver. A
  // process that skips it, or visits it without coming back, draws a loop that
  // never loops — as a process drawn before its solver was added does.
  const solvers: [string | null, N2Element][] = [];
  const topSolver = data.disciplines.find((c) => c.type === "solver");
  if (topSolver) solvers.push([null, topSolver]);
  for (const { el } of entries) {
    const solver = CONTAINER_TYPES.has(el.type) ? el.children.find((c) => c.type === "solver") : undefined;
    if (solver) solvers.push([el.id, solver]);
  }
  for (const [containerId, solver] of solvers) {
    const inScope = solverScope(data.disciplines, containerId);
    data.processes.forEach((process, processIndex) => {
      const broken = runsWithin(process.steps, inScope)
        .map(([start, end]) => process.steps.slice(start, end))
        .filter((run) => run.some((id) => id !== solver.id) && !loopsThrough(run, solver.id));
      if (broken.length === 0) return;
      const elements = [...new Set(broken.flat().filter((id) => id !== solver.id))];
      const named = [
        ...listParts(elements.slice(0, 3), (id) => ({ element: nameOf(id) })),
        elements.length > 3 ? ` and ${elements.length - 3} more` : "",
      ];
      // Skipped outright, or visited without the process coming back to it
      const skipped = broken.every((run) => !run.includes(solver.id));
      problems.push({
        key: `process-skips-solver:${processIndex}:${solver.id}`,
        rule: "process-skips-solver",
        severity: "warning",
        source: "model",
        parts: skipped
          ? [`Process ${processIndex + 1} runs `, ...named, ` without ${plural(elements.length, "its", "their")} solver, `, { element: solver.name }]
          : [`Process ${processIndex + 1} doesn't loop `, ...named, " back through ", { element: solver.name }, ", so the iteration never closes"],
        target: { kind: "elements", ids: [solver.id, ...elements] },
        open: { kind: "process", processIndex },
        fix: { kind: "loop-through-solver", processIndex, solverId: solver.id, containerId },
        fixText: `Loop process ${processIndex + 1} through ${solver.name}: ${solver.name}, ${nameList(elements.map(nameOf))}, then back to ${solver.name}`,
      });
    });
  }

  // ── Coupled loops with no solver ───────────────────────────────────────────
  const members = entries.map(({ el }) => el).filter((el) => byId.get(el.id) === el && isLoopMember(el));
  const memberIds = new Set(members.map((el) => el.id));
  const edges = new Map<string, string[]>();
  for (const el of members) {
    const next = new Set<string>();
    for (const c of el.conn) {
      if (c.targetElementId !== el.id && memberIds.has(c.targetElementId)) next.add(c.targetElementId);
    }
    edges.set(el.id, [...next]);
  }

  const chain = (id: string): (string | null)[] => {
    // Enclosing containers, outermost first, starting from the top level (null)
    const out: (string | null)[] = [];
    for (let p = parentOf.get(id) ?? null; p; p = parentOf.get(p) ?? null) out.unshift(p);
    out.unshift(null);
    return out;
  };
  const solvedIn = (containerId: string | null) => {
    const children = containerId === null ? data.disciplines : byId.get(containerId)?.children ?? [];
    return children.some((c) => c.type === "solver");
  };

  for (const component of stronglyConnected(members.map((el) => el.id), edges)) {
    if (component.length < 2) continue;
    component.sort((a, b) => order.get(a)! - order.get(b)!);
    // The deepest container every member shares; it, or anything enclosing
    // it, may hold the solver that converges the loop.
    const chains = component.map(chain);
    let shared = chains[0];
    for (const c of chains.slice(1)) {
      let n = 0;
      while (n < shared.length && n < c.length && shared[n] === c[n]) n++;
      shared = shared.slice(0, n);
    }
    if (shared.some(solvedIn)) continue;

    const lca = shared[shared.length - 1];
    const path = cycleThrough(component[0], new Set(component), edges).map(nameOf);
    // "A, B and C", or "A, B and 3 more" past three
    const nameParts =
      component.length <= 3
        ? listParts(component, (id) => ({ element: nameOf(id) }))
        : [{ element: nameOf(component[0]) }, ", ", { element: nameOf(component[1]) }, ` and ${component.length - 2} more`];
    problems.push({
      key: `unsolved-loop:${[...component].sort().join(",")}`,
      rule: "unsolved-loop",
      severity: "warning",
      source: "model",
      parts: [...nameParts, " feed each other with no solver to converge them"],
      detail: path.join(" → "),
      target: { kind: "elements", ids: component },
      fix: { kind: "add-solver", containerId: lca },
      // The smallest container holding the loop; one enclosing it would do too.
      // The fix also puts the solver into the processes that run the loop.
      fixText: (() => {
        const where = lca === null ? "Add a solver at the top level" : `Add a solver to ${nameOf(lca)}`;
        const inScope = solverScope(data.disciplines, lca);
        const clauses: string[] = [];
        const feedback = loopFeedback(data, lca);
        if (feedback.length > 0) clauses.push(`route ${nameList([...new Set(feedback.map((f) => f.outputName))])} back through it`);
        const touched = data.processes.flatMap((p, i) => {
          const runs = runsWithin(p.steps, inScope);
          return runs.length > 0 ? [{ index: i, first: p.steps[runs[0][0]] }] : [];
        });
        if (touched.length === 1) clauses.push(`loop process ${touched[0].index + 1} through it`);
        else if (touched.length > 1) clauses.push(`loop processes ${nameList(touched.map((t) => `${t.index + 1}`))} through it`);
        return clauses.length === 0 ? where : `${where}, ${nameList(clauses)}`;
      })(),
    });
  }

  // ── Solvers wired to nothing ───────────────────────────────────────────────
  // A solver converges a loop by trading its feedback with the loop's
  // elements; one connected to nothing converges nothing.
  const reached = new Set<string>();
  for (const { el } of entries) for (const c of el.conn) reached.add(c.targetElementId);
  for (const { el: solver, parentId } of entries) {
    if (solver.type !== "solver" || byId.get(solver.id) !== solver) continue;
    if (solver.conn.length > 0 || reached.has(solver.id)) continue;
    const where = parentId === null ? "the diagram" : nameOf(parentId);
    const feedback = loopFeedback(data, parentId);
    if (feedback.length > 0) {
      const f = feedback[0];
      problems.push({
        key: `unconnected-solver:${solver.id}`,
        rule: "unconnected-solver",
        severity: "warning",
        source: "model",
        parts: [{ element: solver.name }, " isn't connected to the loop it converges"],
        target: { kind: "elements", ids: [...new Set([solver.id, ...feedback.flatMap((c) => [c.sourceId, c.targetId])])] },
        fix: { kind: "route-through-solver", solverId: solver.id, containerId: parentId },
        fixText:
          feedback.length === 1
            ? `Route ${f.outputName} from ${nameOf(f.sourceId)} back to ${nameOf(f.targetId)} through ${solver.name}`
            : `Route the ${feedback.length} feedback connections in ${where} through ${solver.name}`,
      });
    } else {
      problems.push({
        key: `unconnected-solver:${solver.id}`,
        rule: "unconnected-solver",
        severity: "warning",
        source: "model",
        parts: [{ element: solver.name }, " isn't connected to anything, and nothing in ", parentId === null ? "the diagram" : { element: where }, " feeds back for it to converge"],
        target: { kind: "elements", ids: [solver.id] },
        checkText: `Whether ${where} needs ${solver.name} at all`,
      });
    }
  }

  // ── Notes ──────────────────────────────────────────────────────────────────
  const receivesAny = new Set<string>();
  for (const { el } of entries) for (const c of el.conn) receivesAny.add(c.targetElementId);
  for (const { el } of entries) {
    if (byId.get(el.id) !== el) continue;
    if (CONTAINER_TYPES.has(el.type)) {
      if (el.children.length === 0) {
        problems.push({
          key: `empty-container:${el.id}`,
          rule: "empty-container",
          severity: "note",
          source: "model",
          parts: ["The ", { element: el.name }, ` ${el.type} is empty`],
          target: { kind: "elements", ids: [el.id] },
        });
      }
      continue;
    }
    // Driver and solver ports come from their connections, and a solver
    // injected from a file's `solvers` field usually has none at all.
    if (isDriverLike(el)) continue;

    if (el.conn.length === 0 && !receivesAny.has(el.id)) {
      problems.push({
        key: `isolated-element:${el.id}`,
        rule: "isolated-element",
        severity: "note",
        source: "model",
        parts: [{ element: el.name }, " isn't connected to anything"],
        target: { kind: "elements", ids: [el.id] },
      });
      continue;
    }
    const unfed = el.inputs.filter((v) => !fedInputs.get(el.id)?.has(v));
    if (unfed.length > 0) {
      problems.push({
        key: `unfed-inputs:${el.id}`,
        rule: "unfed-inputs",
        severity: "note",
        source: "model",
        parts: [{ element: el.name }, ` has ${unfed.length} ${plural(unfed.length, "input", "inputs")} nothing feeds`],
        detail: unfed.join(", "),
        target: { kind: "elements", ids: [el.id] },
      });
    }
    const unread = el.outputs.filter((v) => !readOutputs.get(el.id)?.has(v));
    if (unread.length > 0) {
      problems.push({
        key: `unread-outputs:${el.id}`,
        rule: "unread-outputs",
        severity: "note",
        source: "model",
        parts: [{ element: el.name }, ` has ${unread.length} ${plural(unread.length, "output", "outputs")} nothing reads`],
        detail: unread.join(", "),
        target: { kind: "elements", ids: [el.id] },
      });
    }
  }

  return problems;
}

/** "a.b.c.var" → element c, variable var: the last two segments, as mdo-n2 reads it. */
function splitPath(path: string): { elementId: string; variable: string } {
  const parts = path.split(".");
  return { elementId: parts[parts.length - 2] ?? "", variable: parts[parts.length - 1] ?? "" };
}

/** A connection in a file that named an element the file doesn't have. */
export interface DroppedConnection {
  source: string;
  sink: string;
  missing: "source" | "target";
}

/**
 * The connections opening a file dropped, with both ends. mdo-n2 reports only
 * the missing end, which says nothing about which element lost a connection,
 * so the file is read again for the other one. `data` is the diagram it
 * became, injected solvers included, since those resolve too.
 */
export function droppedConnections(input: N2Input, data: N2Data): DroppedConnection[] {
  const dropped: DroppedConnection[] = [];
  const elementOf = (path: string) => {
    const parts = path.split(".");
    return parts.length < 2 ? null : parts[parts.length - 2];
  };
  const visit = (connections: N2ConnectionInput[] | undefined) => {
    for (const c of connections ?? []) {
      const sourceId = elementOf(c.source);
      if (sourceId === null) continue;
      for (const sink of Array.isArray(c.sink) ? c.sink : [c.sink]) {
        const sinkId = elementOf(sink);
        if (sinkId === null) continue;
        if (!data.findElement(sourceId)) dropped.push({ source: c.source, sink, missing: "source" });
        else if (!data.findElement(sinkId)) dropped.push({ source: c.source, sink, missing: "target" });
      }
    }
  };
  const walk = (disciplines: N2DisciplineInput[] | undefined) => {
    for (const d of disciplines ?? []) {
      visit(d.connections);
      walk(d.disciplines);
    }
  };
  visit(input.connections);
  walk(input.disciplines);
  return dropped;
}

// mdo-n2's resolveConnections reports what it did while opening a file as
// plain strings. Matched whole, so a change of wording falls through to a row
// that still says what mdo-n2 said rather than silently disappearing.
const MISSING_SOURCE = /^Source element '(.+)' not found \(from '(.+)'\)$/;
const MISSING_TARGET = /^Target element '(.+)' not found \(from '(.+)'\)$/;
const ADDED_OUTPUT = /^Auto-added output '(.+)' to element '(.+)'$/;
const ADDED_INPUT = /^Auto-added input '(.+)' to element '(.+)'$/;

/**
 * The warnings mdo-n2 raised while converting the file just opened. Unlike
 * the analysis above, these describe something that already happened: the
 * connection is gone, the variable is there. They are worth reading once and
 * then dismissing.
 */
export function problemsFromOpenWarnings(
  warnings: string[],
  data: N2Data | null = null,
  dropped: DroppedConnection[] = [],
  dismissed: number[] = [],
): Problem[] {
  const nameOf = (id: string) => data?.findElement(id)?.name ?? null;
  const unclaimed = [...dropped];
  const claim = (match: (d: DroppedConnection) => boolean) => {
    const i = unclaimed.findIndex(match);
    return i < 0 ? null : unclaimed.splice(i, 1)[0];
  };
  const elementPart = (id: string): MessagePart => {
    const name = nameOf(id);
    return name ? { element: name } : { id };
  };
  const targetFor = (id: string): ProblemTarget => (nameOf(id) ? { kind: "elements", ids: [id] } : null);
  // A driver or solver declares no variables of its own: its ports are the
  // names its connections carry, so mdo-n2 adding them is the design working,
  // not a repair worth reading about.
  const addedToDriver = (warning: string) => {
    const m = warning.match(ADDED_OUTPUT) ?? warning.match(ADDED_INPUT);
    return m !== null && isDriverLike(data?.findElement(m[2]) ?? null);
  };

  // Each row is matched to a dropped connection in mdo-n2's own order, so a
  // dismissed row is still read — only hidden — and the rows after it keep
  // the connection that is theirs. Its index in the list is its identity.
  const rows = warnings.map((warning, i): Problem | null => {
    if (addedToDriver(warning)) return null;
    const row = describe(warning, i);
    // What it reports is already done; the fix is to acknowledge it
    return { ...row, fix: { kind: "dismiss-open-warning", index: i }, fixText: DISMISS_TEXT[row.rule] ?? "Dismiss this" };
  });
  return rows.filter((row, i): row is Problem => row !== null && !dismissed.includes(i));

  function describe(warning: string, i: number): Problem {
    const base = { key: `open:${i}:${warning}`, severity: "warning" as const, source: "open" as const };
    let m: RegExpMatchArray | null;
    if ((m = warning.match(MISSING_SOURCE))) {
      // mdo-n2 drops every sink of a connection whose source is missing; the
      // ones that exist are the inputs now left unfed
      const sourcePath = m[2];
      const fed = dropped
        .filter((d) => d.missing === "source" && d.source === sourcePath)
        .map((d) => ({ ...splitPath(d.sink), path: d.sink }))
        .filter((s) => data?.findElement(s.elementId));
      if (fed.length === 0) {
        return { ...base, rule: "opened-missing-source", parts: ["A connection from ", { id: m[1] }, " was dropped: no element has that id"], detail: sourcePath, target: null };
      }
      return {
        ...base,
        rule: "opened-missing-source",
        parts: [
          "The connection from ",
          { id: sourcePath },
          " into ",
          ...listParts(fed, (s): MessagePart[] => [{ element: nameOf(s.elementId) ?? s.elementId }, "'s ", { variable: s.variable }]),
          " was dropped: no element has the id ",
          { id: m[1] },
        ],
        target: { kind: "elements", ids: [...new Set(fed.map((s) => s.elementId))] },
        checkText: `${nameList(fed.map((s) => `${nameOf(s.elementId)}'s ${s.variable}`))} ${plural(fed.length, "has", "have")} nothing feeding ${plural(fed.length, "it", "them")} now; connect ${plural(fed.length, "it", "them")} in the matrix if something should`,
      };
    }
    if ((m = warning.match(MISSING_TARGET))) {
      // The same sink can be named by more than one connection; each warning
      // takes the next one that matches, in the order mdo-n2 met them
      const sinkPath = m[2];
      const record = claim((d) => d.missing === "target" && d.sink === sinkPath);
      const source = record ? { ...splitPath(record.source), path: record.source } : null;
      if (!source || !data?.findElement(source.elementId)) {
        return { ...base, rule: "opened-missing-target", parts: ["A connection to ", { id: m[1] }, " was dropped: no element has that id"], detail: sinkPath, target: null };
      }
      return {
        ...base,
        rule: "opened-missing-target",
        parts: [
          "The connection from ",
          { element: nameOf(source.elementId) ?? source.elementId },
          "'s ",
          { variable: source.variable },
          " to ",
          { id: sinkPath },
          " was dropped: no element has the id ",
          { id: m[1] },
        ],
        target: { kind: "elements", ids: [source.elementId] },
        checkText: `${nameOf(source.elementId)}'s ${source.variable} goes nowhere now; connect it in the matrix if it should`,
      };
    }
    if ((m = warning.match(ADDED_OUTPUT))) {
      return {
        ...base,
        rule: "opened-added-output",
        parts: [{ variable: m[1] }, " was added to ", elementPart(m[2]), " as an output, because a connection uses it"],
        target: targetFor(m[2]),
        checkText: `That ${nameOf(m[2]) ?? m[2]} is meant to produce ${m[1]}`,
      };
    }
    if ((m = warning.match(ADDED_INPUT))) {
      return {
        ...base,
        rule: "opened-added-input",
        parts: [{ variable: m[1] }, " was added to ", elementPart(m[2]), " as an input, because a connection uses it"],
        target: targetFor(m[2]),
        checkText: `That ${nameOf(m[2]) ?? m[2]} is meant to take ${m[1]}`,
      };
    }
    return { ...base, rule: "opened-other", parts: [warning], target: null };
  }
}

const DISMISS_TEXT: Partial<Record<ProblemRule, string>> = {
  "opened-missing-source": "Dismiss this; the connection was already dropped when the file was opened",
  "opened-missing-target": "Dismiss this; the connection was already dropped when the file was opened",
  "opened-added-output": "Dismiss this; the output was already added when the file was opened",
  "opened-added-input": "Dismiss this; the input was already added when the file was opened",
};

/** Errors and warnings — what the toolbar badge counts. Notes never do. */
export function problemCounts(problems: Problem[]): { error: number; warning: number } {
  let error = 0;
  let warning = 0;
  for (const p of problems) {
    if (p.severity === "error") error++;
    else if (p.severity === "warning") warning++;
  }
  return { error, warning };
}
