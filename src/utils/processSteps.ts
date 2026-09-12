// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import type { N2Element } from "mdo-n2";
import { CONTAINER_TYPES, walkElements } from "./elementTree";

/**
 * A process visits elements, never a group or partition. A container is a
 * boundary drawn around elements, not something that runs, so an arrow into
 * one says nothing about which of its members runs next. Asking for a
 * container means asking for every element in it, in the order they sit on
 * the diagonal.
 */

/** Whether an element can be a step: anything but a container. */
export function isProcessStep(el: N2Element): boolean {
  return !CONTAINER_TYPES.has(el.type);
}

/** The elements inside a container, nested ones included, in diagonal order. */
export function memberSteps(container: N2Element): string[] {
  return container.children.flatMap((child) => (isProcessStep(child) ? [child.id] : memberSteps(child)));
}

/** The same element twice in a row is never a sequence, so repeats collapse. */
export function mergeRepeats(steps: string[]): string[] {
  return steps.filter((step, i) => i === 0 || steps[i - 1] !== step);
}

/** The steps an element contributes: itself, or a container's members. */
export function stepsFor(el: N2Element): string[] {
  return isProcessStep(el) ? [el.id] : memberSteps(el);
}

/**
 * The stretches of a process that stay inside a scope — the elements a
 * solver converges — as [start, end) index pairs.
 */
export function runsWithin(steps: string[], inScope: (id: string) => boolean): [number, number][] {
  const runs: [number, number][] = [];
  let start = -1;
  steps.forEach((step, i) => {
    if (inScope(step)) {
      if (start < 0) start = i;
    } else if (start >= 0) {
      runs.push([start, i]);
      start = -1;
    }
  });
  if (start >= 0) runs.push([start, steps.length]);
  return runs;
}

/**
 * Puts a solver at the head of every stretch of the process inside its scope
 * that doesn't already visit it: a solver runs first and iterates what
 * follows, the way expanding a group with one puts it first.
 */
export function withSolverAhead(steps: string[], solverId: string, inScope: (id: string) => boolean): string[] {
  const out = [...steps];
  for (const [start, end] of runsWithin(steps, inScope).reverse()) {
    if (!steps.slice(start, end).includes(solverId)) out.splice(start, 0, solverId);
  }
  return mergeRepeats(out);
}

/**
 * What a solver in a container converges, as a test on step ids: everything
 * inside that container — or, for one at the top level, everything but the
 * drivers, which run the loop rather than being converged by it.
 */
export function solverScope(roots: N2Element[], containerId: string | null): (id: string) => boolean {
  const container = containerId === null ? null : walkElements(roots).find(({ el }) => el.id === containerId)?.el;
  const elements = containerId === null ? walkElements(roots).map(({ el }) => el) : container ? walkElements(container.children).map(({ el }) => el) : [];
  const ids = new Set(elements.filter((el) => isProcessStep(el) && (containerId !== null || el.type !== "driver")).map((el) => el.id));
  return (id) => ids.has(id);
}
