import { N2Data, N2Element } from "mdo-n2";
import type { N2Input, N2DisciplineInput, N2ConnectionInput } from "mdo-n2";

export interface DiagramJSON extends N2Input {
  processes?: { steps: string[]; arrow?: boolean }[];
}

function serializeElement(el: N2Element, connections: N2ConnectionInput[]): N2DisciplineInput {
  const disc: N2DisciplineInput = {
    id: el.id,
    name: el.name,
    type: el.type as N2DisciplineInput["type"],
  };
  if (el.templateId) disc.templateId = el.templateId;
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
  return json;
}

/** Restores fields that mdo-n2's convert() doesn't handle (processes). */
export function applyExtraFields(data: N2Data, json: unknown): void {
  const obj = json as DiagramJSON;
  if (Array.isArray(obj.processes)) {
    for (const p of obj.processes) {
      if (Array.isArray(p?.steps) && p.steps.every((s) => typeof s === "string")) {
        data.addProcess([...p.steps], p.arrow);
      }
    }
  }
}

export function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

const JSON_FILTER = [{ name: "N2 Diagram", extensions: ["json"] }];

/** Opens a save dialog (unless a path is given) and writes the diagram. Returns the saved path, or null if cancelled. */
export async function saveDiagramFile(data: N2Data, path?: string | null): Promise<string | null> {
  const content = JSON.stringify(serializeN2Data(data), null, 2);

  if (!isTauri()) {
    const blob = new Blob([content], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = path?.split("/").pop() ?? "diagram.json";
    a.click();
    URL.revokeObjectURL(url);
    return path ?? "diagram.json";
  }

  const { save } = await import("@tauri-apps/plugin-dialog");
  const { writeTextFile } = await import("@tauri-apps/plugin-fs");

  let target = path ?? null;
  if (!target) {
    target = await save({ filters: JSON_FILTER, defaultPath: "diagram.json" });
    if (!target) return null;
    if (!target.endsWith(".json")) target += ".json";
  }
  await writeTextFile(target, content);
  await addRecentFile(target);
  return target;
}

/** Opens a file dialog and reads the chosen diagram. Returns null if cancelled. */
export async function openDiagramDialog(): Promise<{ path: string; content: string } | null> {
  const { open } = await import("@tauri-apps/plugin-dialog");
  const { readTextFile } = await import("@tauri-apps/plugin-fs");

  const path = await open({ filters: JSON_FILTER, multiple: false });
  if (typeof path !== "string") return null;
  const content = await readTextFile(path);
  await addRecentFile(path);
  return { path, content };
}

export async function readDiagramFile(path: string): Promise<string> {
  const { readTextFile } = await import("@tauri-apps/plugin-fs");
  const content = await readTextFile(path);
  await addRecentFile(path);
  return content;
}

const MAX_RECENT = 6;

async function recentFilePath(): Promise<string> {
  const { homeDir, join } = await import("@tauri-apps/api/path");
  return join(await homeDir(), ".stargazer", "recent.json");
}

export async function loadRecentFiles(): Promise<string[]> {
  if (!isTauri()) return [];
  try {
    const { exists, readTextFile } = await import("@tauri-apps/plugin-fs");
    const file = await recentFilePath();
    if (!(await exists(file))) return [];
    const list = JSON.parse(await readTextFile(file));
    return Array.isArray(list) ? list.filter((p) => typeof p === "string").slice(0, MAX_RECENT) : [];
  } catch {
    return [];
  }
}

export async function addRecentFile(path: string): Promise<void> {
  if (!isTauri()) return;
  try {
    const { exists, mkdir, writeTextFile } = await import("@tauri-apps/plugin-fs");
    const { homeDir, join } = await import("@tauri-apps/api/path");
    const dir = await join(await homeDir(), ".stargazer");
    if (!(await exists(dir))) await mkdir(dir, { recursive: true });
    const current = await loadRecentFiles();
    const updated = [path, ...current.filter((p) => p !== path)].slice(0, MAX_RECENT);
    await writeTextFile(await join(dir, "recent.json"), JSON.stringify(updated, null, 2));
  } catch (e) {
    console.warn("Failed to update recent files:", e);
  }
}
