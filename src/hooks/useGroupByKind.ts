// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useCallback, useState } from "react";

const STORAGE_KEY = "prelude-library-group-by-kind";

function readStored(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

/**
 * Whether the Library's type tables are grouped under kind headings. It is a
 * way of reading the list, not a property of any one tab, so both type tabs
 * share it and it is remembered between visits.
 */
export function useGroupByKind(): [boolean, () => void] {
  const [grouped, setGrouped] = useState(readStored);
  const toggle = useCallback(() => {
    setGrouped((current) => {
      const next = !current;
      try {
        localStorage.setItem(STORAGE_KEY, String(next));
      } catch {
        // localStorage unavailable — the choice still holds for the session
      }
      return next;
    });
  }, []);
  return [grouped, toggle];
}
