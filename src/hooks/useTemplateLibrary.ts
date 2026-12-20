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

import { useEffect, useSyncExternalStore } from "react";
import type { N2Template } from "mdo-n2";
import { templateCatalog } from "../application/catalog";
import type { LibraryEntry, LibrarySource } from "../application/catalog";

export type { LibraryEntry, LibrarySource } from "../application/catalog";

const refreshTemplates = async () => (await templateCatalog.refresh()).savedTemplates;

/**
 * The element type catalog: the user's saved types merged with the shipped
 * built-ins into one alphabetical list, each tagged with where it came from.
 *
 * Shared by the Element Types screen and the Element Library so the two always
 * present the same catalog. Without host file storage the saved half is empty.
 */
export function useTemplateLibrary() {
  const { data, status, error, revision } = useSyncExternalStore(templateCatalog.subscribe, templateCatalog.getSnapshot);

  useEffect(() => {
    void templateCatalog.load();
  }, []);

  return { ...data, status, error, revision, refresh: refreshTemplates };
}

export type ElementTypeSource = "diagram" | LibrarySource;
export type ElementTypeChoice = { template: N2Template; source: ElementTypeSource };

/** Saved entries first among equals, so a user's edit shadows the shipped type. */
function savedFirst(a: LibraryEntry, b: LibraryEntry): number {
  return (
    a.template.name.localeCompare(b.template.name) ||
    (a.source === b.source ? 0 : a.source === "saved" ? -1 : 1)
  );
}

/**
 * Every element type a user can place: the ones this diagram already defines,
 * then the catalog. Placing a library type copies it into the diagram by name,
 * so a catalog entry the diagram already has a type for is dropped — offering
 * both would be two rows that do the same thing.
 */
export function elementTypeChoices(
  diagramTemplates: readonly N2Template[],
  library: readonly LibraryEntry[],
): ElementTypeChoice[] {
  const seen = new Set<string>();
  const choices: ElementTypeChoice[] = [];
  const take = (template: N2Template, source: ElementTypeSource) => {
    if (seen.has(template.name)) return;
    seen.add(template.name);
    choices.push({ template, source });
  };
  // Diagram types keep document order; the catalog is alphabetical.
  for (const template of diagramTemplates) take(template, "diagram");
  for (const { template, source } of [...library].sort(savedFirst)) take(template, source);
  return choices;
}

/** Narrows a catalog to one element type and a name query. */
export function filterLibrary(
  library: readonly LibraryEntry[],
  typeTab: string,
  search: string,
): LibraryEntry[] {
  const query = search.trim().toLowerCase();
  return library.filter(
    ({ template }) =>
      (typeTab === "all" || template.type === typeTab) &&
      (!query || template.name.toLowerCase().includes(query)),
  );
}
