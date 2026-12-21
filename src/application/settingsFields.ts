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

import type { N2Style, N2StyleInput } from "mdo-n2";
import type { BoundaryStyle } from "../utils/styleTemplates";

export const COLOR_FIELDS = ["explicit", "implicit", "group", "partition", "driver", "solver", "datablock", "boundary", "connection", "coupling", "process"] as const;
export type SettingsColorField = typeof COLOR_FIELDS[number];
export const NUMBER_RANGES = {
  minWidth: { min: 20, max: 600, step: 5 }, maxWidth: { min: 20, max: 600, step: 5 },
  paddingHorizontal: { min: 0, max: 60, step: 1 }, paddingVertical: { min: 0, max: 80, step: 1 },
  cornerRadius: { min: 0, max: 40, step: 1 }, strokeWidth: { min: 0.5, max: 8, step: 0.5 },
  connectionWidth: { min: 1, max: 30, step: 1 }, pointRadius: { min: 2, max: 20, step: 0.5 },
  processWidth: { min: 0.5, max: 10, step: 0.5 }, arrowScale: { min: 0, max: 1, step: 0.1 },
  fontSize: { min: 6, max: 36, step: 1 },
} as const;
export type SettingsNumberField = keyof typeof NUMBER_RANGES;
export const COLOR_LABELS: Record<SettingsColorField, string> = {
  explicit: "Explicit discipline", implicit: "Implicit discipline", group: "Group", partition: "Partition", driver: "Driver", solver: "Solver", datablock: "Datablock",
  boundary: "Container boundary", connection: "Connection line", coupling: "Coupling point", process: "Process line",
};
export function colorPath(field: SettingsColorField): string {
  if (field === "boundary") return "boundary.groupStroke";
  if (field === "connection") return "connection.lineColor";
  if (field === "coupling") return "couplingPoint.stroke";
  if (field === "process") return "process.lineColor";
  return `elements.${field}.strokeColor`;
}
export function colorValues(style: N2Style, boundary: BoundaryStyle): Record<SettingsColorField, string> {
  return Object.fromEntries(COLOR_FIELDS.map((field) => [field,
    field === "boundary" ? boundary.groupStroke : field === "connection" ? style.connection.lineColor :
      field === "coupling" ? style.couplingPoint.stroke : field === "process" ? style.process.lineColor : style.elements[field].strokeColor,
  ])) as Record<SettingsColorField, string>;
}
export function colorPatch(field: Exclude<SettingsColorField, "boundary">, value: string): N2StyleInput {
  if (field === "connection") return { connection: { lineColor: value } };
  if (field === "coupling") return { couplingPoint: { stroke: value } };
  if (field === "process") return { process: { lineColor: value } };
  return { elements: { [field]: { strokeColor: value } } };
}
export function numberValues(s: N2Style): Record<SettingsNumberField, number> {
  return { minWidth: s.dimensions.minWidth, maxWidth: s.dimensions.maxWidth, paddingHorizontal: s.dimensions.paddingHorizontal,
    paddingVertical: s.dimensions.paddingVertical, cornerRadius: s.dimensions.cornerRadius, strokeWidth: s.dimensions.strokeWidth,
    connectionWidth: s.connection.lineWidth, pointRadius: s.couplingPoint.radius, processWidth: s.process.lineWidth,
    arrowScale: s.process.arrowScale, fontSize: s.text.fontSize };
}
export function numberPatch(field: SettingsNumberField, value: number): N2StyleInput {
  if (field === "connectionWidth") return { connection: { lineWidth: value } };
  if (field === "pointRadius") return { couplingPoint: { radius: value } };
  if (field === "processWidth") return { process: { lineWidth: value } };
  if (field === "arrowScale") return { process: { arrowScale: value } };
  if (field === "fontSize") return { text: { fontSize: value } };
  return { dimensions: { [field]: value } };
}
