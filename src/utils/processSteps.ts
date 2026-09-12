// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import type { N2Element } from "mdo-n2";
import { CONTAINER_TYPES } from "./elementTree";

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
