import type { N2StyleInput } from "mdo-n2";
import { exists, isElectron, mkdir, readDir, readTextFile, writeTextFile, remove, homeDir, join } from "./desktop";
import { DEFAULT_DIAGRAM_STYLE } from "./diagramStyle";
import { assertSafeFileId } from "./safeFileId";

/** App-level boundary styling that rides along with an N2 style template. */
export interface BoundaryStyle {
  groupStroke: string;
  groupDash: string;
}

/**
 * A named diagram style preset: mdo-n2 style overrides (element type colors,
 * connections, processes, text, shape) plus the app-level container boundary
 * styling. Built-ins ship with the app; user templates live in ~/.prelude/styles.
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

export const BUILTIN_STYLE_TEMPLATES: DiagramStyleTemplate[] = [
  {
    id: "classic",
    name: "Prelude Classic",
    builtin: true,
    style: {},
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
    },
    boundary: { groupStroke: "#93c5fd", groupDash: "10 10" },
  },
];

const STORAGE_KEY = "prelude-diagram-style";

const CLASSIC_ACTIVE: ActiveDiagramStyle = {
  baseId: "classic",
  custom: false,
  style: {},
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
    return {
      baseId: parsed.baseId,
      custom: parsed.custom === true,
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
  const base =
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_|_$/g, "") || "template";
  const ids = new Set(existing.map((t) => t.id));
  if (!ids.has(base)) return base;
  let n = 2;
  while (ids.has(`${base}_${n}`)) n++;
  return `${base}_${n}`;
}

const CONFIG_DIR = ".prelude";
const STYLES_DIR = "styles";

async function stylesPath(): Promise<string> {
  return join(await homeDir(), CONFIG_DIR, STYLES_DIR);
}

export async function loadUserStyleTemplates(): Promise<DiagramStyleTemplate[]> {
  if (!isElectron()) return [];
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
  if (!isElectron()) return;
  const dir = await stylesPath();
  if (!(await exists(dir))) await mkdir(dir);
  const data = { name: template.name, style: template.style, boundary: template.boundary };
  await writeTextFile(await join(dir, `${assertSafeFileId(template.id)}.json`), JSON.stringify(data, null, 2));
}

export async function deleteUserStyleTemplate(id: string): Promise<void> {
  if (!isElectron()) return;
  const path = await join(await stylesPath(), `${assertSafeFileId(id)}.json`);
  if (await exists(path)) await remove(path);
}
