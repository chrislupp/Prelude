// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useState, useEffect, useMemo, useCallback } from "react";
import type { N2Template } from "mdo-n2";
import { loadSavedTemplates } from "../utils/savedTemplates";
import { BUILTIN_ELEMENT_TEMPLATES } from "../utils/builtinTemplates";

export type LibrarySource = "saved" | "builtin";
export type LibraryEntry = { template: N2Template; source: LibrarySource };

/**
 * The element type catalog: the user's saved types merged with the shipped
 * built-ins into one alphabetical list, each tagged with where it came from.
 *
 * Shared by the Element Types screen and the Element Library so the two always
 * present the same catalog. Outside Electron the saved half is empty.
 */
export function useTemplateLibrary() {
  const [savedTemplates, setSavedTemplates] = useState<N2Template[]>([]);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());

  const refresh = useCallback(async () => {
    try {
      const templates = await loadSavedTemplates();
      setSavedTemplates(templates);
      setSavedIds(new Set(templates.map((t) => t.id)));
      return templates;
    } catch (e) {
      console.error("Failed to load saved templates:", e);
      return [];
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const library = useMemo<LibraryEntry[]>(() => {
    const entries: LibraryEntry[] = [
      ...savedTemplates.map((template) => ({ template, source: "saved" as const })),
      ...BUILTIN_ELEMENT_TEMPLATES.map((template) => ({ template, source: "builtin" as const })),
    ];
    return entries.sort(
      (a, b) =>
        a.template.name.localeCompare(b.template.name) || a.template.id.localeCompare(b.template.id),
    );
  }, [savedTemplates]);

  return { savedTemplates, savedIds, library, refresh };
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
