// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useEffect, useSyncExternalStore } from "react";
import { groupCatalog } from "../application/catalog";
import type { SavedGroup } from "../utils/savedGroups";

const refreshGroups = async () => (await groupCatalog.refresh()).groups;

/**
 * The user's saved groups, alphabetical.
 *
 * Shared by the Library screen and the diagram's add menu so the two always
 * offer the same set. There is no built-in half the way there is for element
 * types: a group is only ever something a user made. Outside a host with file
 * storage the list is empty.
 */
export function useGroupLibrary() {
  const { data, status, error, revision } = useSyncExternalStore(groupCatalog.subscribe, groupCatalog.getSnapshot);

  useEffect(() => {
    void groupCatalog.load();
  }, []);

  return { groups: data.groups, diagnostics: data.diagnostics, status, error, revision, refresh: refreshGroups };
}

/** Narrows the library to a name or description query. */
export function filterGroups(groups: readonly SavedGroup[], search: string): SavedGroup[] {
  const query = search.trim().toLowerCase();
  if (!query) return [...groups];
  return groups.filter(
    (g) => g.name.toLowerCase().includes(query) || g.description.toLowerCase().includes(query),
  );
}
