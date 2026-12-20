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

import type { N2StyleInput } from "mdo-n2";
import { exists, hasFileStorage, mkdir, readDir, readTextFile, writeTextFile, remove, join } from "./desktop";
import { appDataPath } from "./appData";
import { DEFAULT_DIAGRAM_STYLE } from "./diagramStyle";
import { assertSafeFileId } from "./safeFileId";
import { slugTemplateId } from "./templateNaming";

/** App-level boundary styling that rides along with an N2 style template. */
export interface BoundaryStyle {
  groupStroke: string;
  groupDash: string;
}

/**
 * A named diagram style preset: mdo-n2 style overrides (element type colors,
 * connections, processes, text, shape) plus the app-level container boundary
 * styling. Built-ins ship with the app; user templates live in the `styles`
 * subdirectory of the host's app-data store.
 */
export interface DiagramStyleTemplate {
  id: string;
  name: string;
  builtin?: boolean;
  style: N2StyleInput;
  boundary: BoundaryStyle;
}

/** The style currently driving every diagram render, persisted across launches. */
export interface ActiveDiagramStyle {
  /** Last applied template id (falls back to classic if it disappears). */
  baseId: string;
  /** True once the user edits away from the base template. */
  custom: boolean;
  style: N2StyleInput;
  boundary: BoundaryStyle;
}

export const DEFAULT_BOUNDARY: BoundaryStyle = {
  groupStroke: DEFAULT_DIAGRAM_STYLE.container.groupStroke,
  groupDash: DEFAULT_DIAGRAM_STYLE.container.groupDash,
};

/**
 * Box geometry every built-in states for itself, rather than inheriting
 * mdo-n2's.
 *
 * The library's defaults leave 8px between a label and the edge of the box
 * around it, which reads as crowded at any real diagram size — and because
 * every box sits on the diagonal, box size is also what sets how far apart the
 * whole diagram is spread. Each template names its own, so shape is part of a
 * style here and not only color.
 */
const CLASSIC_DIMENSIONS: N2StyleInput["dimensions"] = {
  minWidth: 96,
  maxWidth: 260,
  paddingHorizontal: 16,
  paddingVertical: 34,
  cornerRadius: 10,
  strokeWidth: 2,
};

export const BUILTIN_STYLE_TEMPLATES: DiagramStyleTemplate[] = [
  {
    id: "classic",
    name: "Prelude Classic",
    builtin: true,
    style: { dimensions: { ...CLASSIC_DIMENSIONS } },
    boundary: { ...DEFAULT_BOUNDARY },
  },
  {
    id: "ink",
    name: "Ink & Paper",
    builtin: true,
    style: {
      elements: {
        explicit: { strokeColor: "#1f2933" },
        implicit: { strokeColor: "#52606d" },
        group: { strokeColor: "#1f2933" },
        driver: { strokeColor: "#323f4b" },
        solver: { strokeColor: "#3e4c59" },
        datablock: { strokeColor: "#616e7c" },
        partition: { strokeColor: "#7b8794" },
      },
      connection: { lineColor: "#cbd2d9" },
      couplingPoint: { stroke: "#52606d" },
      process: { lineColor: "#1f2933" },
      // Drawn rather than rendered: a hairline box with squared-off corners and
      // the widest margin of the three around its label.
      dimensions: {
        minWidth: 104,
        maxWidth: 280,
        paddingHorizontal: 20,
        paddingVertical: 36,
        cornerRadius: 3,
        strokeWidth: 1.5,
      },
    },
    boundary: { groupStroke: "#9aa5b1", groupDash: "10 10" },
  },
  {
    id: "vivid",
    name: "Vivid",
    builtin: true,
    style: {
      elements: {
        explicit: { strokeColor: "#1d4ed8" },
        implicit: { strokeColor: "#0891b2" },
        group: { strokeColor: "#1e3a8a" },
        driver: { strokeColor: "#a21caf" },
        solver: { strokeColor: "#7c3aed" },
        datablock: { strokeColor: "#dc2626" },
        partition: { strokeColor: "#059669" },
      },
      connection: { lineColor: "#cbd5e1" },
      couplingPoint: { stroke: "#475569" },
      process: { lineColor: "#0f172a" },
      // Heavier stroke and a much rounder corner, to match the colors.
      dimensions: {
        minWidth: 104,
        maxWidth: 260,
        paddingHorizontal: 18,
        paddingVertical: 36,
        cornerRadius: 16,
        strokeWidth: 2.5,
      },
    },
    boundary: { groupStroke: "#93c5fd", groupDash: "10 10" },
  },
];

const STORAGE_KEY = "prelude-diagram-style";

const CLASSIC_ACTIVE: ActiveDiagramStyle = {
  baseId: "classic",
  custom: false,
  style: { dimensions: { ...CLASSIC_DIMENSIONS } },
  boundary: { ...DEFAULT_BOUNDARY },
};

/** Deep-merges a partial style patch onto a base, returning a new object. */
export function mergeStyleInput(base: N2StyleInput, patch: N2StyleInput): N2StyleInput {
  const result: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [key, patchVal] of Object.entries(patch as Record<string, unknown>)) {
    if (patchVal === undefined) continue;
    const baseVal = result[key];
    if (
      typeof patchVal === "object" &&
      patchVal !== null &&
      !Array.isArray(patchVal) &&
      typeof baseVal === "object" &&
      baseVal !== null &&
      !Array.isArray(baseVal)
    ) {
      result[key] = mergeStyleInput(baseVal as N2StyleInput, patchVal as N2StyleInput);
    } else {
      result[key] = patchVal;
    }
  }
  return result as N2StyleInput;
}

function isValidBoundary(b: unknown): b is BoundaryStyle {
  const boundary = b as BoundaryStyle;
  return typeof boundary?.groupStroke === "string" && typeof boundary?.groupDash === "string";
}

export function loadActiveDiagramStyle(): ActiveDiagramStyle {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(CLASSIC_ACTIVE);
    const parsed = JSON.parse(raw) as ActiveDiagramStyle;
    if (typeof parsed?.baseId !== "string" || typeof parsed?.style !== "object" || parsed.style === null) {
      return structuredClone(CLASSIC_ACTIVE);
    }
    const custom = parsed.custom === true;
    // An unedited built-in is re-read from the template rather than from the
    // snapshot taken when it was applied. "Not custom" means "whatever this
    // template says", so a template that gains a setting has to reach the
    // people already on it — otherwise they keep last release's definition
    // until they happen to click the card again. An edited style is theirs and
    // is left exactly as stored, as is a user template, whose definition is not
    // even loaded yet at this point.
    const builtin = custom ? undefined : BUILTIN_STYLE_TEMPLATES.find((t) => t.id === parsed.baseId);
    if (builtin) {
      return {
        baseId: builtin.id,
        custom: false,
        style: structuredClone(builtin.style),
        boundary: { ...builtin.boundary },
      };
    }
    return {
      baseId: parsed.baseId,
      custom,
      style: parsed.style,
      boundary: isValidBoundary(parsed.boundary) ? parsed.boundary : { ...DEFAULT_BOUNDARY },
    };
  } catch {
    return structuredClone(CLASSIC_ACTIVE);
  }
}

export function persistActiveDiagramStyle(active: ActiveDiagramStyle): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(active));
  } catch {
    // localStorage unavailable — the style still applies for the session
  }
}

/** Generates a template id from a name, unique among the given templates. */
export function generateStyleTemplateId(name: string, existing: DiagramStyleTemplate[]): string {
  return slugTemplateId(
    name,
    existing.map((t) => t.id),
  );
}

const STYLES_DIR = "styles";

async function stylesPath(): Promise<string> {
  return appDataPath(STYLES_DIR);
}

export async function loadUserStyleTemplates(): Promise<DiagramStyleTemplate[]> {
  if (!hasFileStorage()) return [];
  try {
    const dir = await stylesPath();
    if (!(await exists(dir))) return [];
    const templates: DiagramStyleTemplate[] = [];
    for (const entry of await readDir(dir)) {
      if (!entry.name?.endsWith(".json")) continue;
      try {
        const json = JSON.parse(await readTextFile(await join(dir, entry.name)));
        if (typeof json?.name !== "string" || typeof json?.style !== "object" || json.style === null) continue;
        templates.push({
          id: entry.name.replace(/\.json$/, ""),
          name: json.name,
          style: json.style,
          boundary: isValidBoundary(json.boundary) ? json.boundary : { ...DEFAULT_BOUNDARY },
        });
      } catch {
        // Skip unreadable template files rather than failing the whole list
      }
    }
    return templates.sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    return [];
  }
}

export async function saveUserStyleTemplate(template: DiagramStyleTemplate): Promise<void> {
  if (!hasFileStorage()) return;
  const dir = await stylesPath();
  if (!(await exists(dir))) await mkdir(dir);
  const data = { name: template.name, style: template.style, boundary: template.boundary };
  await writeTextFile(await join(dir, `${assertSafeFileId(template.id)}.json`), JSON.stringify(data, null, 2));
}

export async function deleteUserStyleTemplate(id: string): Promise<void> {
  if (!hasFileStorage()) return;
  const path = await join(await stylesPath(), `${assertSafeFileId(id)}.json`);
  if (await exists(path)) await remove(path);
}
