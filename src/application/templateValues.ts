// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

export const TEMPLATE_TYPES = [
  { value: "explicit", label: "Explicit Discipline" },
  { value: "implicit", label: "Implicit Discipline" },
  { value: "solver", label: "Solver" },
  { value: "driver", label: "Driver" },
  { value: "datablock", label: "Datablock" },
];

export interface TemplateValues {
  name: string;
  type: string;
  inputs: string[];
  outputs: string[];
}

/** True when `name` collides with something in `taken`, ignoring `self`. */
export function isDuplicateTemplateName(
  name: string,
  taken: readonly string[],
  self?: string,
): boolean {
  const trimmed = name.trim().toLowerCase();
  if (trimmed === "") return false;
  return taken.some(
    (existing) => existing.toLowerCase() === trimmed && existing.toLowerCase() !== self?.toLowerCase(),
  );
}

/** Shared validation; chip-entry behavior in TemplateFields remains unchanged. */
export function validateTemplateValues(values: TemplateValues, taken: readonly string[]): string[] {
  const errors: string[] = [];
  if (typeof values.name !== "string" || !values.name.trim()) errors.push("Name is required");
  else if (isDuplicateTemplateName(values.name, taken.map((name) => name.trim()))) errors.push("A type with that name already exists");
  if (!TEMPLATE_TYPES.some((type) => type.value === values.type)) errors.push("Unknown element type");
  for (const ports of [values.inputs, values.outputs]) {
    if (!Array.isArray(ports) || ports.some((port) => typeof port !== "string" || !port.trim()) || new Set(ports).size !== ports.length) {
      errors.push("Ports must be nonempty unique strings");
    }
  }
  return errors;
}
