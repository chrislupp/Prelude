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

import { N2Data, N2Element } from "mdo-n2";
import type { N2Input, N2DisciplineInput, N2ConnectionInput, N2Template } from "mdo-n2";
import {
  canExportDocuments,
  exportDocument,
  hasFileStorage,
  saveDialog,
  openDialog,
  readTextFile,
  writeTextFile,
  exists,
  mkdir,
  join,
  openRecent,
} from "./desktop";
import type { InstanceFields } from "./configuredElements";
import { instanceFields, loadInstance, reconcileConnections } from "./configuredElements";
import { appDataPath } from "./appData";
import { applyTemplateMetadata, serializeTemplate } from "./templateMetadata";
import { UNSPECIFIED_VERSION, resolveElementVersion, setElementVersion } from "./elementVersion";
import { decodeBookmark, isBookmark } from "../platform/preludeFiles";
import { CLOUD_PROVIDER_LABELS } from "../../electron/cloudTypes";
import type { CloudProviderId } from "./desktop";
import {
  createCloudDiagram,
  decodeCloudPath,
  documentIdentity,
  isCloudPath,
  readCloudDiagram,
  saveCloudDiagram,
} from "./cloudDocuments";

/** A saved way of looking at the diagram: camera transform + collapse state. */
export interface SavedView {
  id: string;
  name: string;
  transform: { k: number; x: number; y: number };
  collapsedIds: string[];
}

/** N2Data extended with the app-level saved views that ride along with it. */
export type N2DataWithViews = N2Data & { views?: SavedView[] };

/** Boundary slot a group's name tab is docked to. */
export type GroupTabAnchor = "top-left" | "top-right" | "bottom-left" | "bottom-right" | "left" | "right";

export const GROUP_TAB_ANCHORS: readonly GroupTabAnchor[] = [
  "top-left",
  "top-right",
  "bottom-left",
  "bottom-right",
  "left",
  "right",
];

/** N2Element extended with the app-level tab anchor that rides along with it. */
export type N2ElementWithTab = N2Element & { tabAnchor?: GroupTabAnchor };

export interface DiagramJSON extends N2Input {
  processes?: { steps: string[]; arrow?: boolean }[];
  views?: SavedView[];
}

type SolverKind = keyof NonNullable<N2DisciplineInput["solvers"]>;
type ImportedFields = Pick<N2DisciplineInput, "aliases" | "classifier"> & {
  solverDefinition?: { kind: SolverKind; options?: Record<string, unknown> };
};

function solverId(parent: string, kind: SolverKind) {
  return parent + (kind === "nonlinear" ? "_nl_solver" : "_l_solver");
}

// mdo-n2 expands the shorthand into the first children, nonlinear before
// linear. Only fold them back when expansion would reproduce the same tree.
// A moved solver or one with its own ports keeps its definition on the child.
function compactSolvers(parent: N2DisciplineInput) {
  const children = parent.disciplines;
  if (!children) return;
  for (const kind of ["nonlinear", "linear"] as const) {
    const child: (N2DisciplineInput & ImportedFields) | undefined = children[0];
    if (child?.solverDefinition?.kind !== kind) continue;
    const { id, name, type, solverDefinition, ...extra } = child;
    if (type !== "solver" || id !== solverId(parent.id, kind) || Object.keys(extra).length) break;
    const { options } = solverDefinition;
    (parent.solvers ??= {})[kind] = options === undefined ? { name } : { name, options };
    children.shift();
  }
  if (!children.length) delete parent.disciplines;
}

/**
 * Serializes one element and its subtree, appending every connection it sources
 * to `connections`. Exported for the group library, which saves a subtree as a
 * diagram file of its own rather than growing a second serializer.
 *
 * `templates` are the types the elements link to. Every linked element writes
 * the version it uses — its own choice, or what its type's default makes it —
 * so a reader of the file needs none of the rules that pick it, and
 * `versionSource` says which it is, so the editor can tell a choice from a
 * default when the file is opened again.
 */
export function serializeElement(
  el: N2Element & ImportedFields,
  connections: N2ConnectionInput[],
  templates: readonly N2Template[] = [],
  solverFormat: "explicit" | "compact" = "compact",
): N2DisciplineInput {
  const disc: N2DisciplineInput & ImportedFields = {
    ...instanceFields(el),
    id: el.id,
    name: el.name,
    type: el.type as N2DisciplineInput["type"],
  };
  if (el.aliases) disc.aliases = structuredClone(el.aliases);
  if (el.classifier !== undefined) disc.classifier = el.classifier;
  if (el.solverDefinition) disc.solverDefinition = structuredClone(el.solverDefinition);
  if (el.templateId) disc.templateId = el.templateId;
  if (el.collapsed) disc.collapsed = true;
  const anchor = (el as N2ElementWithTab).tabAnchor;
  if (anchor && anchor !== "top-left") (disc as unknown as Record<string, unknown>).tabAnchor = anchor;
  if (el.templateId) {
    const { version, source } = resolveElementVersion(el, templates.find((t) => t.id === el.templateId));
    const extra = disc as unknown as Record<string, unknown>;
    extra.version = version || UNSPECIFIED_VERSION;
    extra.versionSource = source;
  }
  if (el.inputs.length > 0) disc.inputs = [...el.inputs];
  if (el.outputs.length > 0) disc.outputs = [...el.outputs];
  if (el.children.length > 0) {
    disc.disciplines = el.children.map((c) => serializeElement(c, connections, templates, solverFormat));
    if (solverFormat === "compact") compactSolvers(disc);
  }
  for (const c of el.conn) {
    connections.push({
      source: `${c.sourceElementId}.${c.outputName}`,
      sink: `${c.targetElementId}.${c.inputName}`,
    });
  }
  return disc;
}

export function serializeN2Data(data: N2Data): DiagramJSON {
  const connections: N2ConnectionInput[] = [];
  const json: DiagramJSON = {
    disciplines: data.disciplines.map((el) => serializeElement(el, connections, data.templates)),
  };
  if (connections.length > 0) json.connections = connections;
  if (data.templates.length > 0) {
    json.templates = data.templates.map(serializeTemplate);
  }
  if (data.processes.length > 0) {
    json.processes = data.processes.map((p) => ({ steps: [...p.steps], arrow: p.arrow }));
  }
  if (data.style) json.style = data.style as Record<string, unknown>;
  const views = (data as N2DataWithViews).views;
  if (views && views.length > 0) {
    json.views = views.map((v) => ({
      id: v.id,
      name: v.name,
      transform: { ...v.transform },
      collapsedIds: [...v.collapsedIds],
    }));
  }
  return json;
}

function isValidView(v: unknown): v is SavedView {
  const view = v as SavedView;
  return (
    typeof view?.id === "string" &&
    typeof view?.name === "string" &&
    typeof view?.transform?.k === "number" &&
    typeof view?.transform?.x === "number" &&
    typeof view?.transform?.y === "number" &&
    Array.isArray(view?.collapsedIds) &&
    view.collapsedIds.every((id) => typeof id === "string")
  );
}

/**
 * Copies the app-level element fields from input disciplines onto the converted
 * elements, including metadata that mdo-n2 does not use for rendering.
 */
function applyElementFields(elements: N2Element[], discs: unknown[], templates: readonly N2Template[]): void {
  const templateById = new Map(templates.map((t) => [t.id, t]));
  const byId = new Map<string, N2Element & ImportedFields>();
  const index = (els: N2Element[]) => {
    for (const el of els) {
      // validateInput checks explicit ids before convert injects solvers.
      if (byId.has(el.id)) throw new Error("Duplicate element id after expanding solvers: " + el.id);
      byId.set(el.id, el);
      index(el.children);
    }
  };
  index(elements);

  const walk = (list: unknown[]) => {
    for (const d of list) {
      const disc = d as N2DisciplineInput & ImportedFields & {
        tabAnchor?: unknown; version?: unknown; versionSource?: unknown;
      };
      const el = typeof disc?.id === "string" ? byId.get(disc.id) : undefined;
      if (el) {
        if (Array.isArray(disc.aliases)) el.aliases = structuredClone(disc.aliases);
        if (typeof disc.classifier === "string") el.classifier = disc.classifier;
        if (disc.solverDefinition?.kind === "linear" || disc.solverDefinition?.kind === "nonlinear") {
          el.solverDefinition = structuredClone(disc.solverDefinition);
        }
        for (const kind of ["nonlinear", "linear"] as const) {
          const solver = disc.solvers?.[kind];
          if (!solver) continue;
          const child = byId.get(solverId(el.id, kind));
          if (!child || typeof solver.name !== "string" || !solver.name.trim()) {
            throw new Error("Invalid " + kind + " solver on " + el.id);
          }
          child.solverDefinition = { kind };
          if (solver.options !== undefined) child.solverDefinition.options = structuredClone(solver.options);
        }
      }
      if (el && GROUP_TAB_ANCHORS.includes(disc.tabAnchor as GroupTabAnchor)) {
        if (el.type === "group" || el.type === "partition") (el as N2ElementWithTab).tabAnchor = disc.tabAnchor as GroupTabAnchor;
      }
      // Only a version somebody chose is restored as a choice; one the file
      // records as the default or latest is recomputed from the type, so the
      // element keeps following it. A hand-written version with no source is
      // taken as a choice, which is what writing one down by hand means.
      const chosen = disc?.versionSource === undefined || disc.versionSource === "chosen";
      if (el && chosen && typeof disc.version === "string") {
        setElementVersion(el, disc.version, el.templateId ? templateById.get(el.templateId) : undefined);
      }
      // Restore the selected version before validating its options and ports.
      if (el) loadInstance(el, el.templateId ? templateById.get(el.templateId) : undefined, d as InstanceFields);
      if (Array.isArray(disc?.disciplines)) walk(disc.disciplines);
    }
  };
  walk(discs);
}

/** Restores fields that mdo-n2's convert() doesn't handle (processes, views, tab anchors, type metadata, versions). */
export function applyExtraFields(data: N2Data, json: unknown): void {
  const obj = json as DiagramJSON;
  // Types first: an element's version is kept only if its type lists it.
  applyTemplateMetadata(data.templates, obj.templates);
  if (Array.isArray(obj.disciplines)) applyElementFields(data.disciplines, obj.disciplines, data.templates);
  reconcileConnections(data);
  if (Array.isArray(obj.processes)) {
    for (const p of obj.processes) {
      if (Array.isArray(p?.steps) && p.steps.every((s) => typeof s === "string")) {
        data.addProcess([...p.steps], p.arrow);
      }
    }
  }
  if (Array.isArray(obj.views)) {
    const views = obj.views.filter(isValidView).map((v) => ({
      id: v.id,
      name: v.name,
      transform: { ...v.transform },
      collapsedIds: [...v.collapsedIds],
    }));
    if (views.length > 0) (data as N2DataWithViews).views = views;
  }
}

const JSON_FILTER = [{ name: "N2 Diagram", extensions: ["json"] }];

function diagramContent(data: N2Data): string {
  return JSON.stringify(serializeN2Data(data), null, 2);
}

/** A file name for `name`, which may already end in .json. */
function jsonFileName(name: string | undefined): string {
  const base = name?.trim() || "diagram";
  return base.toLowerCase().endsWith(".json") ? base : `${base}.json`;
}

/**
 * Writes the diagram to `path`, or — without one — asks where and writes it
 * there. `name` suggests the file name to ask with. Returns the saved path, or
 * null if cancelled.
 */
export async function saveDiagramFile(data: N2Data, path?: string | null, name?: string): Promise<string | null> {
  const content = diagramContent(data);

  if (path && isCloudPath(path)) {
    const saved = await saveCloudDiagram(path, content);
    await addRecentFile(saved);
    return saved;
  }

  if (!hasFileStorage()) {
    const blob = new Blob([content], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = path?.split("/").pop() ?? jsonFileName(name);
    a.click();
    URL.revokeObjectURL(url);
    return path ?? a.download;
  }

  let target = path ?? null;
  if (!target) {
    const fileName = jsonFileName(name);
    // Hosts that export cannot be asked for a location before the file exists,
    // so they take the contents and hand back where it landed.
    if (canExportDocuments()) {
      const exported = await exportDocument(fileName, content);
      if (!exported) return null;
      await addRecentFile(exported);
      return exported;
    }
    target = await saveDialog({ filters: JSON_FILTER, defaultPath: fileName });
    if (!target) return null;
    if (!target.toLowerCase().endsWith(".json")) target += ".json";
  }
  await writeTextFile(target, content);
  await addRecentFile(target);
  return target;
}

/** Saves the diagram as a new document in a cloud. Returns its path. */
export async function saveDiagramToCloud(data: N2Data, provider: CloudProviderId, name: string): Promise<string> {
  const saved = await createCloudDiagram(provider, name, diagramContent(data));
  await addRecentFile(saved);
  return saved;
}

/** Opens a file dialog and reads the chosen diagram. Returns null if cancelled. */
export async function openDiagramDialog(): Promise<{ path: string; content: string } | null> {
  const path = await openDialog({ filters: JSON_FILTER });
  if (typeof path !== "string") return null;
  const content = await readTextFile(path);
  await addRecentFile(path);
  return { path, content };
}

/**
 * Reads a diagram the user picked from the recent list. Resolves to null when
 * the file is no longer there — the entry is stale and the caller should drop
 * it (see `removeRecentFile`).
 */
export async function readDiagramFile(path: string): Promise<{ path: string; content: string } | null> {
  const result = await peekDiagramFile(path);
  if (!result) return null;
  await addRecentFile(result.path);
  return result;
}

/**
 * Reads a recent entry without claiming the user opened it. Used to draw the
 * thumbnails on the home screen: `readDiagramFile` promotes the entry to the
 * front of the list, so previewing all six would rewrite the recent order into
 * its own reverse every time the home screen appeared.
 */
export async function peekDiagramFile(path: string): Promise<{ path: string; content: string } | null> {
  return isCloudPath(path) ? readCloudDiagram(path) : openRecent(path);
}

/** What to show for a stored identifier: bookmarks carry their own name. */
export function diagramFileLabel(path: string): { name: string; location: string } {
  const cloud = decodeCloudPath(path);
  if (cloud) return { name: cloud.name, location: CLOUD_PROVIDER_LABELS[cloud.provider] };
  if (isBookmark(path)) return { name: decodeBookmark(path).name, location: "" };
  const split = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
  return { name: path.slice(split + 1), location: split < 0 ? "" : path.slice(0, split) };
}

const MAX_RECENT = 6;

async function recentFilePath(): Promise<string> {
  return appDataPath("recent.json");
}

export async function loadRecentFiles(): Promise<string[]> {
  if (!hasFileStorage()) return [];
  try {
    const file = await recentFilePath();
    if (!(await exists(file))) return [];
    const list = JSON.parse(await readTextFile(file));
    return Array.isArray(list) ? list.filter((p) => typeof p === "string").slice(0, MAX_RECENT) : [];
  } catch {
    return [];
  }
}

export async function addRecentFile(path: string): Promise<void> {
  if (!hasFileStorage()) return;
  try {
    const dir = await appDataPath();
    if (!(await exists(dir))) await mkdir(dir, true);
    const current = await loadRecentFiles();
    // By identity: a cloud document renamed elsewhere comes back under a new
    // path, and should replace its old entry rather than sit beside it.
    const identity = documentIdentity(path);
    const updated = [path, ...current.filter((p) => documentIdentity(p) !== identity)].slice(0, MAX_RECENT);
    await writeTextFile(await join(dir, "recent.json"), JSON.stringify(updated, null, 2));
  } catch (e) {
    console.warn("Failed to update recent files:", e);
  }
}

/**
 * Drops an identifier from the recent list. Used when opening the entry fails:
 * a file that is gone, or one the host can no longer reach, is not worth
 * offering again.
 */
export async function removeRecentFile(path: string): Promise<void> {
  if (!hasFileStorage()) return;
  try {
    const current = await loadRecentFiles();
    const updated = current.filter((p) => p !== path);
    if (updated.length === current.length) return;
    const dir = await appDataPath();
    if (!(await exists(dir))) await mkdir(dir, true);
    await writeTextFile(await join(dir, "recent.json"), JSON.stringify(updated, null, 2));
  } catch (e) {
    console.warn("Failed to update recent files:", e);
  }
}

/**
 * Drops every diagram of one cloud from the recent list. Used on signing out
 * of it: the next account to sign in is not shown the last one's diagrams by
 * name, and none of them could be opened anyway.
 */
export async function forgetCloudRecents(provider: CloudProviderId): Promise<void> {
  if (!hasFileStorage()) return;
  try {
    const current = await loadRecentFiles();
    const updated = current.filter((p) => decodeCloudPath(p)?.provider !== provider);
    if (updated.length === current.length) return;
    await writeTextFile(await recentFilePath(), JSON.stringify(updated, null, 2));
  } catch (e) {
    console.warn("Failed to update recent files:", e);
  }
}
