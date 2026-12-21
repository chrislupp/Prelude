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
