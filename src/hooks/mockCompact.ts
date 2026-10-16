// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { vi } from "vitest";
import { COMPACT_QUERY } from "./useCompactLayout";

/** A controllable matchMedia: `set` flips the match and fires `change`. */
export function mockCompact(initial: boolean) {
  let matches = initial;
  const listeners = new Set<() => void>();
  const original = window.matchMedia;
  window.matchMedia = vi.fn((query: string) => ({
    get matches() {
      return query === COMPACT_QUERY && matches;
    },
    media: query,
    onchange: null,
    addEventListener: (_: string, l: () => void) => listeners.add(l),
    removeEventListener: (_: string, l: () => void) => listeners.delete(l),
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  return {
    set(next: boolean) {
      matches = next;
      listeners.forEach((l) => l());
    },
    restore() {
      window.matchMedia = original;
    },
  };
}
