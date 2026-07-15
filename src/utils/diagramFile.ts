import { N2Data, N2Element } from "mdo-n2";
import type { N2Input, N2DisciplineInput, N2ConnectionInput } from "mdo-n2";
import {
  isElectron,
  saveDialog,
  openDialog,
  readTextFile,
  writeTextFile,
  exists,
  mkdir,
  homeDir,
  join,
} from "./desktop";

/** A saved way of looking at the diagram: camera transform + collapse state. */
export interface SavedView {
  id: string;
  name: string;
  transform: { k: number; x: number; y: number };
  collapsedIds: string[];
}

/** N2Data extended with the app-level saved views that ride along with it. */
export type N2DataWithViews = N2Data & { views?: SavedView[] };

export interface DiagramJSON extends N2Input {
  processes?: { steps: string[]; arrow?: boolean }[];
  views?: SavedView[];
}

function serializeElement(el: N2Element, connections: N2ConnectionInput[]): N2DisciplineInput {
  const disc: N2DisciplineInput = {
    id: el.id,
    name: el.name,
    type: el.type as N2DisciplineInput["type"],
  };
  if (el.templateId) disc.templateId = el.templateId;
  if (el.collapsed) disc.collapsed = true;
  if (el.inputs.length > 0) disc.inputs = [...el.inputs];
  if (el.outputs.length > 0) disc.outputs = [...el.outputs];
  if (el.children.length > 0) {
    disc.disciplines = el.children.map((c) => serializeElement(c, connections));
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
    disciplines: data.disciplines.map((el) => serializeElement(el, connections)),
  };
  if (connections.length > 0) json.connections = connections;
  if (data.templates.length > 0) {
    json.templates = data.templates.map((t) => ({
      id: t.id,
      name: t.name,
      type: t.type,
      ...(t.inputs.length > 0 ? { inputs: [...t.inputs] } : {}),
      ...(t.outputs.length > 0 ? { outputs: [...t.outputs] } : {}),
    }));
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

/** Restores fields that mdo-n2's convert() doesn't handle (processes, views). */
export function applyExtraFields(data: N2Data, json: unknown): void {
  const obj = json as DiagramJSON;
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

/** Opens a save dialog (unless a path is given) and writes the diagram. Returns the saved path, or null if cancelled. */
export async function saveDiagramFile(data: N2Data, path?: string | null): Promise<string | null> {
  const content = JSON.stringify(serializeN2Data(data), null, 2);

  if (!isElectron()) {
    const blob = new Blob([content], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = path?.split("/").pop() ?? "diagram.json";
    a.click();
    URL.revokeObjectURL(url);
    return path ?? "diagram.json";
  }

  let target = path ?? null;
  if (!target) {
    target = await saveDialog({ filters: JSON_FILTER, defaultPath: "diagram.json" });
    if (!target) return null;
    if (!target.endsWith(".json")) target += ".json";
  }
  await writeTextFile(target, content);
  await addRecentFile(target);
  return target;
}

/** Opens a file dialog and reads the chosen diagram. Returns null if cancelled. */
export async function openDiagramDialog(): Promise<{ path: string; content: string } | null> {
  const path = await openDialog({ filters: JSON_FILTER });
  if (typeof path !== "string") return null;
  const content = await readTextFile(path);
  await addRecentFile(path);
  return { path, content };
}

export async function readDiagramFile(path: string): Promise<string> {
  const content = await readTextFile(path);
  await addRecentFile(path);
  return content;
}

const MAX_RECENT = 6;

async function recentFilePath(): Promise<string> {
  return join(await homeDir(), ".prelude", "recent.json");
}

export async function loadRecentFiles(): Promise<string[]> {
  if (!isElectron()) return [];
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
  if (!isElectron()) return;
  try {
    const dir = await join(await homeDir(), ".prelude");
    if (!(await exists(dir))) await mkdir(dir, true);
    const current = await loadRecentFiles();
    const updated = [path, ...current.filter((p) => p !== path)].slice(0, MAX_RECENT);
    await writeTextFile(await join(dir, "recent.json"), JSON.stringify(updated, null, 2));
  } catch (e) {
    console.warn("Failed to update recent files:", e);
  }
}
