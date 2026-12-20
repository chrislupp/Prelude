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

import { N2Template } from "mdo-n2";
import { BUILTIN_ELEMENT_TEMPLATES } from "../utils/builtinTemplates";
import { metadataFields, pickMetadata, setTemplateMetadata } from "../utils/templateMetadata";
import type { TemplateMetadataFields } from "../utils/templateMetadata";
import { loadSavedTemplates } from "../utils/savedTemplates";
import { loadSavedGroups } from "../utils/savedGroups";
import type { SavedGroup } from "../utils/savedGroups";

export type LibrarySource = "saved" | "builtin";
export type LibraryEntry = { template: N2Template; source: LibrarySource };

export interface CatalogSnapshot<T> {
  readonly revision: number;
  readonly status: "idle" | "loading" | "ready" | "error";
  /** A failed refresh retains data from the last successful load. */
  readonly error: string | null;
  readonly data: T;
}

export interface TemplateCatalogData {
  savedTemplates: N2Template[];
  savedIds: Set<string>;
  library: LibraryEntry[];
}

/**
 * A type as plain JSON. Where it comes from and its versions ride along as a
 * file stores them: only the fields that say something, so a type that records
 * none is the same five keys it always was.
 */
export interface TemplateDTO extends TemplateMetadataFields {
  id: string;
  name: string;
  type: string;
  inputs: string[];
  outputs: string[];
}

export interface TemplateCatalogDTO {
  savedTemplates: TemplateDTO[];
  savedIds: string[];
  library: { template: TemplateDTO; source: LibrarySource }[];
}

export interface GroupCatalogData {
  groups: SavedGroup[];
  diagnostics: string[];
}

/** SavedGroup contains JSON and text only; the DTO copies the nested JSON too. */
export type GroupDTO = SavedGroup;

/**
 * One renderer-session cache, independent of subscriber lifetime. Reading and
 * subscribing do not perform I/O. React mounts use load() to coalesce concurrent
 * initial reads; explicit refresh() always supersedes an older request.
 */
function createCatalog<T>(initial: () => T, load: () => Promise<T>) {
  let snapshot: CatalogSnapshot<T> = { revision: 0, status: "idle", error: null, data: initial() };
  let generation = 0;
  let pending: Promise<T> | null = null;
  const listeners = new Set<() => void>();

  const publish = (state: Omit<CatalogSnapshot<T>, "revision">) => {
    snapshot = { ...state, revision: snapshot.revision + 1 };
    for (const listener of [...listeners]) listener();
  };

  const refresh = (): Promise<T> => {
    const request = ++generation;
    // Schedule the loader after pending is assigned, including for synchronous
    // throws and reentrant subscribers. A stale success or error publishes nothing.
    pending = Promise.resolve().then(load).then(
      (data) => {
        if (request === generation) publish({ status: "ready", error: null, data });
        return snapshot.data;
      },
      (error: unknown) => {
        if (request === generation) {
          publish({ status: "error", error: String(error instanceof Error ? error.message : error), data: snapshot.data });
        }
        return snapshot.data;
      },
    ).finally(() => {
      if (request === generation) pending = null;
    });
    publish({ status: "loading", error: snapshot.error, data: snapshot.data });
    return pending;
  };

  return {
    /** Stable object until the next publication; React-only model representation. */
    getSnapshot: () => snapshot,
    /** Notifications carry no model objects; read the appropriate snapshot API. */
    subscribe(listener: () => void) {
      const notify = () => listener();
      listeners.add(notify);
      return () => { listeners.delete(notify); };
    },
    load: () => pending ?? refresh(),
    refresh,
    /** Tests must reset before using singleton hooks with new storage fixtures. */
    resetForTests() {
      ++generation;
      pending = null;
      listeners.clear();
      // Do not rewind revisions or let an earlier test's pending I/O repopulate us.
      publish({ status: "idle", error: null, data: initial() });
    },
  };
}

/** The type as detached plain JSON, its metadata included. */
export const templateDTO = (template: N2Template): TemplateDTO => ({
  id: template.id,
  name: template.name,
  type: template.type,
  inputs: [...template.inputs],
  outputs: [...template.outputs],
  ...metadataFields(template),
});

/** A mutable type built back from its plain JSON, for what draws or stores an `N2Template`. */
export function templateFromDTO(dto: TemplateDTO): N2Template {
  const template = new N2Template(dto.id, dto.name, dto.type);
  template.inputs = [...dto.inputs];
  template.outputs = [...dto.outputs];
  setTemplateMetadata(template, pickMetadata(dto));
  return template;
}

/**
 * Injectable loaders keep catalog tests detached from host storage. Application
 * consumers share templateCatalog/groupCatalog below, rather than create caches.
 */
export function createLibraryCatalogs(loaders: {
  templates: () => Promise<N2Template[]>;
  groups: () => Promise<SavedGroup[] | GroupCatalogData>;
  builtins: readonly N2Template[];
}) {
  const templateData = (savedTemplates: N2Template[]): TemplateCatalogData => ({
    savedTemplates,
    savedIds: new Set(savedTemplates.map((template) => template.id)),
    library: [
      ...savedTemplates.map((template): LibraryEntry => ({ template, source: "saved" })),
      ...loaders.builtins.map((template): LibraryEntry => ({ template, source: "builtin" })),
    ].sort((a, b) => a.template.name.localeCompare(b.template.name) || a.template.id.localeCompare(b.template.id)),
  });
  const templates = createCatalog(
    () => templateData([]),
    async () => templateData(await loaders.templates()),
  );
  const groups = createCatalog<GroupCatalogData>(
    () => ({ groups: [], diagnostics: [] }),
    async () => {
      const result = await loaders.groups();
      return Array.isArray(result) ? { groups: result, diagnostics: [] } : result;
    },
  );

  return {
    templateCatalog: {
      ...templates,
      /** Detached plain values for future native presentation, never N2Template/Set. */
      getDTOSnapshot(): CatalogSnapshot<TemplateCatalogDTO> {
        const { data, ...state } = templates.getSnapshot();
        return {
          ...state,
          data: {
            savedTemplates: data.savedTemplates.map(templateDTO),
            savedIds: [...data.savedIds],
            library: data.library.map(({ template, source }) => ({ template: templateDTO(template), source })),
          },
        };
      },
    },
    groupCatalog: {
      ...groups,
      /** Deep copy: mutating a native DTO cannot edit the cached group file. */
      getDTOSnapshot(): CatalogSnapshot<{ groups: GroupDTO[]; diagnostics: string[] }> {
        const { data, ...state } = groups.getSnapshot();
        return { ...state, data: { diagnostics: [...data.diagnostics], groups: data.groups.map((group) => ({
          id: group.id,
          name: group.name,
          description: group.description,
          elementCount: group.elementCount,
          json: JSON.parse(JSON.stringify(group.json)) as SavedGroup["json"],
          content: group.content,
        })) } };
      },
    },
  };
}

/**
 * Read cache only. Library mutations use libraryMutations.ts to serialize their
 * write/refresh operations. Other store callers must still refresh after writes.
 * Neither layer locks other scenes or watches external filesystem changes.
 *
 * Loader policy is unchanged: malformed saved types reject the load (observable
 * error with last-good data); saved groups skip invalid/unreadable entries and
 * expose partial-load diagnostics alongside the remaining entries.
 */
export const { templateCatalog, groupCatalog } = createLibraryCatalogs({
  templates: loadSavedTemplates,
  groups: async () => {
    const diagnostics: string[] = [];
    const groups = await loadSavedGroups((issue) => diagnostics.push(issue));
    return { groups, diagnostics };
  },
  builtins: BUILTIN_ELEMENT_TEMPLATES,
});
