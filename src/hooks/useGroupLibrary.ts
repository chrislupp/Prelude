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
