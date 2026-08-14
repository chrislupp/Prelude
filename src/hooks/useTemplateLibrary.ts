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
