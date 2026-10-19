// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useSyncExternalStore } from "react";
import { onVerticalBar, type VerticalBar } from "../utils/desktop";

/**
 * Where the editor's toolbar goes on a device that keeps toolbars in a strip
 * along one edge (iPhone Duo).
 *
 * `systemTop` and `systemBottom` are set while the system is showing that
 * strip: the toolbar sits in it, clear of the system's own items, which reach
 * that far in from the top and from the foot — the folded display keeps them
 * at the top in portrait and at the foot in landscape. Both are null where the
 * device has the strip but this pose doesn't — the inner display in portrait —
 * and the toolbar keeps to the same edge anyway, drawn by the app, so nothing
 * moves to a new place as the device turns.
 */
export interface BarStrip {
  side: "left" | "right";
  systemTop: number | null;
  systemBottom: number | null;
}

const STORAGE_KEY = "prelude.barStripSide";

let live: VerticalBar | null = null;
let strip: BarStrip | null = null;
let unsubscribe: (() => void) | null = null;
const listeners = new Set<() => void>();

/** The side last seen, remembered so a launch in portrait already knows it. */
function remembered(): "left" | "right" | null {
  try {
    const side = localStorage.getItem(STORAGE_KEY);
    return side === "left" || side === "right" ? side : null;
  } catch {
    return null;
  }
}

function remember(side: "left" | "right") {
  try {
    localStorage.setItem(STORAGE_KEY, side);
  } catch {
    // Unavailable storage only costs the first portrait launch its strip
  }
}

function derive(): BarStrip | null {
  if (live && live.side !== "none") return { side: live.side, systemTop: live.top, systemBottom: live.bottom };
  const side = remembered();
  return side ? { side, systemTop: null, systemBottom: null } : null;
}

const same = (a: BarStrip | null, b: BarStrip | null) =>
  a?.side === b?.side && a?.systemTop === b?.systemTop && a?.systemBottom === b?.systemBottom;

/** Replaces the snapshot only when it changed, so React sees a stable value. */
function refresh(): boolean {
  const next = derive();
  if (same(next, strip)) return false;
  strip = next;
  return true;
}

function receive(bar: VerticalBar) {
  live = bar;
  if (bar.side !== "none") remember(bar.side);
  if (refresh()) listeners.forEach((l) => l());
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  if (!unsubscribe) {
    refresh();
    unsubscribe = onVerticalBar(receive);
  }
  return () => {
    listeners.delete(onChange);
    if (listeners.size === 0) {
      unsubscribe?.();
      unsubscribe = null;
      // Nothing keeps it current now; the next subscriber asks again
      live = null;
    }
  };
}

function snapshot(): BarStrip | null {
  if (!unsubscribe) refresh();
  return strip;
}

export function useBarStrip(): BarStrip | null {
  return useSyncExternalStore(subscribe, snapshot, () => null);
}

/** Forgets what was seen; for tests only. */
export function resetBarStrip() {
  live = null;
  strip = null;
  unsubscribe?.();
  unsubscribe = null;
  listeners.clear();
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // nothing to forget
  }
}
