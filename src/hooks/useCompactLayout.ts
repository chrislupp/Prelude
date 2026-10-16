// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useSyncExternalStore } from "react";

/**
 * A touch screen too small to edit on: the folded iPhone Duo's outer display
 * (466×678 pt), an iPhone, or iPadOS Slide Over. Either edge under 600 pt
 * counts, so the outer screen stays compact in landscape and the inner one
 * (669×951 pt) never is.
 *
 * Gated on a coarse pointer so a small desktop window keeps every tool: a
 * mouse can hit the dense controls, and nothing about the window says it is a
 * phone.
 */
export const COMPACT_QUERY = "(pointer: coarse) and (max-width: 599px), (pointer: coarse) and (max-height: 599px)";

function subscribe(onChange: () => void): () => void {
  if (typeof window.matchMedia !== "function") return () => {};
  const list = window.matchMedia(COMPACT_QUERY);
  list.addEventListener("change", onChange);
  return () => list.removeEventListener("change", onChange);
}

function snapshot(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia(COMPACT_QUERY).matches;
}

/** True while the screen is compact; flips live as the iPhone Duo folds and unfolds. */
export function useCompactLayout(): boolean {
  return useSyncExternalStore(subscribe, snapshot, () => false);
}
