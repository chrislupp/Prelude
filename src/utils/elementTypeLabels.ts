// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

/**
 * Display labels for the element type vocabulary in `BUILTIN_ELEMENT_TYPES`.
 *
 * These are the short labels used in dense UI — row badges, menu chips. The
 * longer prose forms ("Explicit Discipline") live in `TemplateModal`'s
 * `TEMPLATE_TYPES`, which drives the type `<select>`.
 */
export const ELEMENT_TYPE_LABELS: Record<string, string> = {
  explicit: "Explicit",
  implicit: "Implicit",
  solver: "Solver",
  driver: "Driver",
  datablock: "Datablock",
};

/** Falls back to the raw type so a diagram carrying an unknown type still reads. */
export function elementTypeLabel(type: string): string {
  return ELEMENT_TYPE_LABELS[type] ?? type;
}
