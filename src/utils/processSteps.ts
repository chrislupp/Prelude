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

/**
 * The elements inside a container, nested ones included, in diagonal order.
 * A container with a solver loops through it: the solver runs first, its
 * elements after, and the process comes back to the solver, since that is
 * what iterating them means.
 */
export function memberSteps(container: N2Element): string[] {
  const solver = container.children.find((c) => c.type === "solver");
  const inner = container.children.flatMap((child) => (child === solver ? [] : isProcessStep(child) ? [child.id] : memberSteps(child)));
  if (!solver) return inner;
  return inner.length > 0 ? [solver.id, ...inner, solver.id] : [solver.id];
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

/** Whether a stretch of a process starts from its solver and comes back to it. */
export function loopsThrough(run: string[], solverId: string): boolean {
  return run.length > 1 && run[0] === solverId && run[run.length - 1] === solverId && run.some((id) => id !== solverId);
}

/**
 * Makes every stretch of the process inside a solver's scope a loop through
 * it: the solver first, then what it converges, then back to the solver —
 * the cycle a process line draws when a solver iterates. The same shape
 * expanding a group with a solver gives.
 */
export function withSolverLoop(steps: string[], solverId: string, inScope: (id: string) => boolean): string[] {
  const out = [...steps];
  for (const [start, end] of runsWithin(steps, inScope).reverse()) {
    const run = steps.slice(start, end);
    // A stretch that is only the solver has nothing for it to iterate
    if (run.every((id) => id === solverId)) continue;
    if (run[run.length - 1] !== solverId) out.splice(end, 0, solverId);
    if (run[0] !== solverId) out.splice(start, 0, solverId);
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
