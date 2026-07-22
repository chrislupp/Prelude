import { exists, mkdir, readDir, readTextFile, writeTextFile, remove, homeDir, join } from "./desktop";
import { N2Template } from "mdo-n2";
import { assertSafeFileId } from "./safeFileId";

const CONFIG_DIR = ".prelude";
const TEMPLATES_DIR = "templates";

async function templatesPath(): Promise<string> {
  const home = await homeDir();
  return join(home, CONFIG_DIR, TEMPLATES_DIR);
}

async function ensureTemplatesDir(): Promise<string> {
  const dir = await templatesPath();
  if (!(await exists(dir))) {
    await mkdir(dir);
  }
  return dir;
}

export async function loadSavedTemplates(): Promise<N2Template[]> {
  const dir = await templatesPath();
  if (!(await exists(dir))) return [];

  const entries = await readDir(dir);
  const templates: N2Template[] = [];

  for (const entry of entries) {
    if (!entry.name?.endsWith(".json")) continue;
    const content = await readTextFile(await join(dir, entry.name));
    const json = JSON.parse(content);
    const id = entry.name.replace(/\.json$/, "");
    const tmpl = new N2Template(id, json.name, json.type);
    tmpl.inputs = json.inputs ?? [];
    tmpl.outputs = json.outputs ?? [];
    templates.push(tmpl);
  }

  return templates.sort((a, b) => a.name.localeCompare(b.name));
}

export async function saveTemplate(template: N2Template): Promise<void> {
  const dir = await ensureTemplatesDir();
  const data = {
    name: template.name,
    type: template.type,
    inputs: template.inputs,
    outputs: template.outputs,
  };

  // Find a unique filename — avoid overwriting a saved template with a different name
  let filename = assertSafeFileId(template.id);
  let n = 2;
  while (true) {
    const filePath = await join(dir, `${filename}.json`);
    if (!(await exists(filePath))) break;
    const existing = JSON.parse(await readTextFile(filePath));
    if (existing.name === template.name) break; // same template, overwrite is fine
    filename = `${template.id}_${n}`;
    n++;
  }

  await writeTextFile(await join(dir, `${filename}.json`), JSON.stringify(data, null, 2));
}

export async function deleteSavedTemplate(id: string): Promise<void> {
  const dir = await templatesPath();
  const path = await join(dir, `${assertSafeFileId(id)}.json`);
  if (await exists(path)) {
    await remove(path);
  }
}
