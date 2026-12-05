// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useSyncExternalStore } from "react";

export type PointerKind = "touch" | "mouse";

/**
 * The input last used, for wording a hint: "long-press" for a finger or pen,
 * the modifier-click for a mouse or trackpad. Taken from the events
 * themselves, not a media query, so an iPad with a trackpad is told about
 * the shortcut and a touchscreen Mac about the press. Until the first event
 * the primary pointer decides.
 */
let last: PointerKind | null = null;
const listeners = new Set<() => void>();

function onPointer(e: PointerEvent) {
  const kind: PointerKind = e.pointerType === "mouse" ? "mouse" : "touch";
  if (kind === last) return;
  last = kind;
  listeners.forEach((l) => l());
}

function subscribe(onChange: () => void): () => void {
  if (listeners.size === 0) {
    window.addEventListener("pointerdown", onPointer, true);
    window.addEventListener("pointermove", onPointer, true);
  }
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
    if (listeners.size === 0) {
      window.removeEventListener("pointerdown", onPointer, true);
      window.removeEventListener("pointermove", onPointer, true);
    }
  };
}

function snapshot(): PointerKind {
  if (last) return last;
  const coarse = typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
  return coarse ? "touch" : "mouse";
}

export function usePointerKind(): PointerKind {
  return useSyncExternalStore(subscribe, snapshot, () => "mouse");
}

/** Forgets the last input; for tests only. */
export function resetPointerKind() {
  last = null;
}
