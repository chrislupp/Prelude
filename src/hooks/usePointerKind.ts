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
