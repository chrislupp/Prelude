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

import { parseGroupFile } from "../utils/groupSnapshot";
import type { GroupFileJSON } from "../utils/groupSnapshot";
import { templateCatalog, groupCatalog, templateDTO, templateFromDTO } from "./catalog";
import type { TemplateDTO, GroupDTO } from "./catalog";
import { validateTemplateValues } from "./templateValues";
import type { TemplateEditValues } from "./templateValues";
import { hasFileStorage } from "../utils/desktop";
import { isSafeFileId } from "../utils/safeFileId";
import { saveTemplate, createSavedTemplate, updateSavedTemplate, deleteSavedTemplate } from "../utils/savedTemplates";
import { createSavedGroup, updateSavedGroupMeta, deleteSavedGroup, isDuplicateGroupName } from "../utils/savedGroups";

export type LibraryCatalogs = { templateCatalog: typeof templateCatalog; groupCatalog: typeof groupCatalog };
export type LibraryTarget = { source: "saved" | "builtin"; id: string; revision: string };
/** Content revisions survive refreshes and refer to one target, never an array position. */
export const libraryTargetRevision = (value: TemplateDTO | GroupDTO): string => JSON.stringify(value);
export type LibraryMutation =
  | { kind: "createType"; values: TemplateEditValues }
  | { kind: "storeDiagramType"; template: TemplateDTO }
  | { kind: "captureGroup"; json: GroupFileJSON; name: string; description: string }
  | { kind: "saveType"; target: LibraryTarget; values: TemplateEditValues }
  | { kind: "duplicateType"; target: LibraryTarget }
  | { kind: "deleteType"; target: LibraryTarget }
  | { kind: "saveGroup"; target: LibraryTarget; values: { name: string; description: string } }
  | { kind: "deleteGroup"; target: LibraryTarget };
export type LibraryWriteOutcome =
  | { status: "written" | "written-refresh-failed"; entity: TemplateDTO | GroupDTO | null; error: string | null }
  | { status: "invalid" | "stale" | "unsupported" | "catalog-error" | "persistence-failed"; error: string };

// Metadata included, so a write that goes through here keeps a type's origin and versions.
const plainType = templateDTO;
const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
export const defaultLibraryStorage = { saveTemplate, createSavedGroup, createSavedTemplate, updateSavedTemplate, deleteSavedTemplate, updateSavedGroupMeta, deleteSavedGroup };

/** One queue per injected scope; the exported singleton is the renderer's write → refresh boundary. */
export function createLibraryMutations(deps: {
  catalogs: LibraryCatalogs;
  writable: () => boolean;
  storage: typeof defaultLibraryStorage;
}) {
  let tail: Promise<unknown> = Promise.resolve();
  const execute = async (command: LibraryMutation, current: () => boolean): Promise<LibraryWriteOutcome> => {
    if (!current()) return { status: "stale", error: "The draft changed before execution" };
    if (!deps.writable()) return { status: "unsupported", error: "Your library needs file storage" };
    const isGroup = command.kind === "captureGroup" || command.kind === "saveGroup" || command.kind === "deleteGroup";
    const catalog = isGroup ? deps.catalogs.groupCatalog : deps.catalogs.templateCatalog;
    // Read inside the serialized boundary, including before name/ID allocation.
    await catalog.refresh();
    if (!current()) return { status: "stale", error: "The draft changed before execution" };
    if (!deps.writable()) return { status: "unsupported", error: "Your library needs file storage" };
    if (catalog.getSnapshot().status !== "ready") return { status: "catalog-error", error: catalog.getSnapshot().error ?? "Catalog is unavailable" };
    const types = deps.catalogs.templateCatalog.getDTOSnapshot().data;
    const groups = deps.catalogs.groupCatalog.getDTOSnapshot().data.groups;
    let target: TemplateDTO | GroupDTO | undefined;
    if ("target" in command) {
      if (!isSafeFileId(command.target.id)) return { status: "invalid", error: "Invalid library ID" };
      target = isGroup
        ? groups.find((g) => g.id === command.target.id)
        : types.library.find((e) => e.source === command.target.source && e.template.id === command.target.id)?.template;
      if (!target || libraryTargetRevision(target) !== command.target.revision) return { status: "stale", error: "The library entry changed; reopen it before saving" };
      if (command.kind !== "duplicateType" && command.target.source !== "saved") return { status: "invalid", error: "Built-in entries are read-only" };
    }
    let entity: TemplateDTO | GroupDTO | null = null;
    try {
      switch (command.kind) {
        case "captureGroup": {
          const json = parseGroupFile(JSON.stringify(command.json));
          if (!json || !command.name.trim() || isDuplicateGroupName(command.name, groups)) return { status: "invalid", error: "Use a valid group and a unique nonempty name" };
          entity = copy(await deps.storage.createSavedGroup(json, command.name.trim(), command.description.trim(), groups));
          break;
        }
        case "storeDiagramType": {
          const t = command.template, errors = validateTemplateValues(t, []);
          if (!isSafeFileId(t.id) || errors.length) return { status: "invalid", error: errors.join(". ") || "Invalid type ID" };
          const template = templateFromDTO({ ...t, name: t.name.trim() });
          await deps.storage.saveTemplate(template); entity = plainType(template); break;
        }
        case "createType":
        case "saveType": {
          const values = copy(command.values);
          const errors = validateTemplateValues(values, types.savedTemplates.filter((t) => command.kind === "createType" || t.id !== command.target.id).map((t) => t.name.trim()));
          if (errors.length) return { status: "invalid", error: errors.join(". ") };
          values.name = values.name.trim();
          if (command.kind === "createType") entity = plainType(await deps.storage.createSavedTemplate(values, types.savedTemplates));
          else {
            // Over the stored entry: a field the values clear is cleared in the file, and
            // one they do not carry (a caller that knows only the ports) is kept.
            const template = templateFromDTO({ ...(target as TemplateDTO), ...values, id: command.target.id });
            await deps.storage.updateSavedTemplate(template);
            entity = plainType(template);
          }
          break;
        }
        case "duplicateType": {
          const source = target as TemplateDTO;
          let name = source.name; let n = 2;
          const names = types.savedTemplates.map((t) => t.name.trim().toLowerCase());
          while (names.includes(name.trim().toLowerCase())) name = `${source.name} (${n++})`;
          const values = { ...source, name };
          const errors = validateTemplateValues(values, []);
          if (errors.length) return { status: "invalid", error: errors.join(". ") };
          entity = plainType(await deps.storage.createSavedTemplate(values, types.savedTemplates));
          break;
        }
        case "deleteType": await deps.storage.deleteSavedTemplate(command.target.id); break;
        case "saveGroup": {
          const { name, description } = command.values;
          if (typeof name !== "string" || !name.trim() || typeof description !== "string" || isDuplicateGroupName(name, groups, command.target.id)) return { status: "invalid", error: "Use a nonempty unique group name and text description" };
          entity = copy(await deps.storage.updateSavedGroupMeta(target as GroupDTO, name.trim(), description.trim()));
          break;
        }
        case "deleteGroup": await deps.storage.deleteSavedGroup(command.target.id); break;
      }
    } catch (error) {
      return { status: "persistence-failed", error: String(error instanceof Error ? error.message : error) };
    }
    await catalog.refresh();
    const refreshed = catalog.getSnapshot();
    return { status: refreshed.status === "ready" ? "written" : "written-refresh-failed", entity: copy(entity), error: refreshed.status === "ready" ? null : refreshed.error ?? "Written, but catalog refresh failed" };
  };
  return {
    execute(command: LibraryMutation, current: () => boolean = () => true): Promise<LibraryWriteOutcome> {
      const captured = copy(command);
      const work = tail.then(() => execute(captured, current));
      tail = work.catch(() => {});
      return work;
    },
  };
}
export const libraryMutations = createLibraryMutations({ catalogs: { templateCatalog, groupCatalog }, writable: hasFileStorage, storage: defaultLibraryStorage });
export type LibraryMutations = ReturnType<typeof createLibraryMutations>;
