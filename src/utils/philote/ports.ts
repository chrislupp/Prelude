// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import type { Resolved } from "../configuration";

export type Dict = Record<string, unknown>;
export function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

export function dict(value: unknown, name: string): Dict {
  check(value && typeof value === "object" && !Array.isArray(value), name + " must be an object.");
  return value as Dict;
}

export function list(value: unknown, name: string): unknown[] {
  check(Array.isArray(value), name + " must be an array.");
  return value;
}

export function strings(value: unknown, name: string): string[] {
  const entries = list(value, name);
  check(
    entries.every((v): v is string => typeof v === "string" && v.trim().length > 0),
    name + " needs a list of names.",
  );
  return entries;
}

export function meshLength(nx: number, ny: number) {
  return 3 * (nx + 1) * (ny + 1);
}

// Fixed ports and ordinary rules have already been resolved. Philote uses
// flattened arrays, including [1] for scalars. null leaves a shape upstream.
export function ports(result: Resolved, remaining: number) {
  const names = new Set([...result.inputs, ...result.outputs]);
  function size(name: string, width: number | null) {
    if (!names.has(name)) return;
    if (width === null) delete result.shapes[name];
    else {
      check(Number.isSafeInteger(width) && width > 0, "Invalid length for " + name + ".");
      result.shapes[name] = [width];
    }
  }
  function add(side: "inputs" | "outputs") {
    return (name: string, width: number | null = 1) => {
      check(--remaining >= 0, "Limit generated variables to 4096 per element.");
      check(name && !name.includes(".") && name.trim() === name, "Invalid variable name " + name + ".");
      check(!names.has(name), "Duplicate variable " + name + ".");
      names.add(name);
      result[side].push(name);
      size(name, width);
    };
  }
  for (const name of names) result.shapes[name] ??= [1];
  return { options: result.options, inputs: result.inputs, input: add("inputs"), output: add("outputs"), size };
}
export type Ports = ReturnType<typeof ports>;
