// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useCallback, useEffect, useState } from "react";
import { loadSavedGroups } from "../utils/savedGroups";
import type { SavedGroup } from "../utils/savedGroups";

/**
 * The user's saved groups, alphabetical.
 *
 * Shared by the Library screen and the diagram's add menu so the two always
 * offer the same set. There is no built-in half the way there is for element
 * types: a group is only ever something a user made. Outside a host with file
 * storage the list is empty.
 */
export function useGroupLibrary() {
  const [groups, setGroups] = useState<SavedGroup[]>([]);

  const refresh = useCallback(async () => {
    try {
      const saved = await loadSavedGroups();
      setGroups(saved);
      return saved;
    } catch (e) {
      console.error("Failed to load saved groups:", e);
      return [];
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { groups, refresh };
}

/** Narrows the library to a name or description query. */
export function filterGroups(groups: readonly SavedGroup[], search: string): SavedGroup[] {
  const query = search.trim().toLowerCase();
  if (!query) return [...groups];
  return groups.filter(
    (g) => g.name.toLowerCase().includes(query) || g.description.toLowerCase().includes(query),
  );
}
