// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { exists, hasFileStorage, mkdir, readDir, readTextFile, writeTextFile, remove, homeDir, join } from "./desktop";
import { N2Template } from "mdo-n2";
import { assertSafeFileId } from "./safeFileId";
import { slugTemplateId, uniqueTemplateName } from "./templateNaming";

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
  if (!hasFileStorage()) return [];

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

function serialize(template: N2Template): string {
  return JSON.stringify(
    {
      name: template.name,
      type: template.type,
      inputs: template.inputs,
      outputs: template.outputs,
    },
    null,
    2,
  );
}

/**
 * Overwrites the entry `template.id` already occupies, whatever its name.
 *
 * `saveTemplate` deliberately forks to `<id>_2.json` when the file it would
 * land on holds a differently named template, which protects the save-from-a-
 * diagram flow from clobbering an unrelated library entry. That is exactly
 * wrong for editing: renaming an entry would orphan the original and leave a
 * duplicate behind. Here the id is known to be this entry's own, so a plain
 * overwrite is correct and the name is free to change.
 */
export async function updateSavedTemplate(template: N2Template): Promise<void> {
  const dir = await ensureTemplatesDir();
  const filename = assertSafeFileId(template.id);
  await writeTextFile(await join(dir, `${filename}.json`), serialize(template));
}

/**
 * Writes a brand-new library entry, slugging an id that no existing entry uses.
 * Callers are responsible for rejecting a duplicate display name; ids only have
 * to be unique so one entry cannot overwrite another.
 */
export async function createSavedTemplate(
  values: { name: string; type: string; inputs: string[]; outputs: string[] },
  existing: readonly N2Template[],
): Promise<N2Template> {
  const template = new N2Template(
    slugTemplateId(values.name, existing.map((t) => t.id)),
    values.name,
    values.type,
  );
  template.inputs = [...values.inputs];
  template.outputs = [...values.outputs];
  await updateSavedTemplate(template);
  return template;
}

/**
 * Copies a template — typically a read-only built-in — into the user's library
 * under a fresh name and id, leaving any earlier copy untouched. Returns the
 * saved copy, or null outside Electron where there is nowhere to write it.
 *
 * The name and id are uniquified here rather than in `saveTemplate` so that
 * duplicating twice never takes that function's same-name overwrite branch and
 * clobbers a copy the user has since edited.
 */
export async function duplicateTemplateToLibrary(
  source: N2Template,
  existing: readonly N2Template[],
): Promise<N2Template | null> {
  if (!hasFileStorage()) return null;

  const name = uniqueTemplateName(
    source.name,
    existing.map((t) => t.name),
  );
  const id = slugTemplateId(
    name,
    existing.map((t) => t.id),
  );

  const copy = new N2Template(id, name, source.type);
  copy.inputs = [...source.inputs];
  copy.outputs = [...source.outputs];

  await saveTemplate(copy);
  return copy;
}

export async function deleteSavedTemplate(id: string): Promise<void> {
  const dir = await templatesPath();
  const path = await join(dir, `${assertSafeFileId(id)}.json`);
  if (await exists(path)) {
    await remove(path);
  }
}
