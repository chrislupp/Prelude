// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import type { N2Data, N2Element } from "mdo-n2";
import { CONTAINER_TYPES, isDriverLike, walkElements } from "./elementTree";
import { isProcessStep, memberSteps, mergeRepeats } from "./processSteps";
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
  /** A solver as the first child of the container (null: the top level). */
  | { kind: "add-solver"; containerId: string | null }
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
  open?: OpenTarget;
  target: ProblemTarget;
  fix?: QuickFix;
}

/** The message as plain text, for labels and tests. */
export function problemText(problem: Problem): string {
  return problem.parts
    .map((p) => (typeof p === "string" ? p : "element" in p ? p.element : "variable" in p ? p.variable : p.id))
    .join("");
}

/** "a", "a and b", "a, b and c", each item turned into its parts by `part`. */
function listParts<T>(items: T[], part: (item: T) => MessagePart): MessagePart[] {
  const out: MessagePart[] = [];
  items.forEach((item, i) => {
    if (i > 0) out.push(i === items.length - 1 ? " and " : ", ");
    out.push(part(item));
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
          target: { kind: "elements", ids: [el.id] },
          fix: { kind: "expand-process-step", processIndex, stepIndex },
          fixText:
            members.length === 0
              ? `Remove the step, since ${el.name} is empty${leaves([])}`
              : `Replace the step with ${nameList(members.map(nameOf))}, in order${leaves(members)}`,
          open: { kind: "process", processIndex },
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
      // The smallest container holding the loop; one enclosing it would do too
      fixText: lca === null ? "Add a solver at the top level" : `Add a solver to ${nameOf(lca)}`,
    });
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
export function problemsFromOpenWarnings(warnings: string[], data: N2Data | null = null): Problem[] {
  const nameOf = (id: string) => data?.findElement(id)?.name ?? null;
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

  return warnings.filter((w) => !addedToDriver(w)).map((warning, i): Problem => {
    const base = { key: `open:${i}:${warning}`, severity: "warning" as const, source: "open" as const };
    let m: RegExpMatchArray | null;
    if ((m = warning.match(MISSING_SOURCE))) {
      return {
        ...base,
        rule: "opened-missing-source",
        parts: ["A connection from ", { id: m[1] }, " was dropped: no element has that id"],
        detail: m[2],
        target: null,
      };
    }
    if ((m = warning.match(MISSING_TARGET))) {
      return {
        ...base,
        rule: "opened-missing-target",
        parts: ["A connection to ", { id: m[1] }, " was dropped: no element has that id"],
        detail: m[2],
        target: null,
      };
    }
    if ((m = warning.match(ADDED_OUTPUT))) {
      return {
        ...base,
        rule: "opened-added-output",
        parts: [{ variable: m[1] }, " was added to ", elementPart(m[2]), " as an output, because a connection uses it"],
        target: targetFor(m[2]),
      };
    }
    if ((m = warning.match(ADDED_INPUT))) {
      return {
        ...base,
        rule: "opened-added-input",
        parts: [{ variable: m[1] }, " was added to ", elementPart(m[2]), " as an input, because a connection uses it"],
        target: targetFor(m[2]),
      };
    }
    return { ...base, rule: "opened-other", parts: [warning], target: null };
  });
}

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
