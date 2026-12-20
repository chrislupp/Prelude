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

export type NavigationRoute = "/" | "/diagram" | "/types" | "/library" | "/settings";
export type NavigationIntent =
  | { readonly kind: "route"; readonly to: NavigationRoute }
  | { readonly kind: "back" };
export interface NavigationLocation {
  /** Null means the router is at an unsupported path, not at Home. */
  readonly route: NavigationRoute | null;
  readonly settingsOrigin: "/diagram" | null;
  /** Set when the Library was opened from a diagram, which stays open behind it. */
  readonly libraryOrigin?: "/diagram" | null;
  readonly key: string;
}
export interface NavigationSnapshot extends NavigationLocation {
  readonly returnRoute: NavigationRoute;
  readonly busy: boolean;
  readonly transitionId: number | null;
}
export type NavigationResult = "committed" | "unchanged" | "blocked" | "cancelled" | "stale" | "failed";
export interface NavigationDecision {
  readonly intent: NavigationIntent;
  readonly from: NavigationRoute | null;
  readonly to: NavigationRoute;
  /** Check before any delayed side effect as well as before resolving approval. */
  readonly isCurrent: () => boolean;
  /** Defer cleanup until every guard has approved this specific transition. */
  readonly onCommit: (cleanup: () => void) => void;
}
export interface NavigationGuard {
  /** Primitive or stable identity; must change for every relevant draft/document edit. */
  readonly revision: () => unknown;
  /** Synchronous operation/modal guard, checked before decisions and again at commit. */
  readonly blocked?: () => boolean;
  readonly decide?: (decision: NavigationDecision) => boolean | Promise<boolean>;
}
export interface NavigationService {
  readonly getSnapshot: () => NavigationSnapshot;
  readonly subscribe: (listener: () => void) => () => void;
  readonly request: (intent: NavigationIntent) => Promise<NavigationResult>;
  /** Each registration owns its cleanup; replacing a slot invalidates old decisions. */
  readonly registerGuard: (slot: string, guard: NavigationGuard) => () => void;
  /** Router adapter only. Actual route/origin always come from React Router. */
  readonly observe: (location: NavigationLocation) => void;
}

export function isNavigationRoute(path: string): path is NavigationRoute {
  return ["/", "/diagram", "/types", "/library", "/settings"].includes(path);
}

const returnRoute = (location: NavigationLocation): NavigationRoute =>
  location.route === "/settings" && location.settingsOrigin === "/diagram" ||
  location.route === "/library" && location.libraryOrigin === "/diagram" || location.route === "/types"
    ? "/diagram" : "/";

/** Decision authority, independent of React and native transport. Never owns a route stack. */
export function createNavigationService(
  initial: NavigationLocation,
  commit: (to: NavigationRoute, state: { from: NavigationRoute } | null) => void,
): NavigationService {
  let snapshot: NavigationSnapshot = Object.freeze({ ...initial, returnRoute: returnRoute(initial), busy: false, transitionId: null });
  const listeners = new Set<() => void>();
  const guards = new Map<string, { owner: symbol; guard: NavigationGuard }>();
  let sequence = 0;
  let active: number | null = null;
  const publish = (next: NavigationSnapshot) => {
    snapshot = Object.freeze(next);
    listeners.forEach((listener) => listener());
  };
  const finish = (id: number) => {
    if (active !== id) return;
    active = null;
    if (snapshot.transitionId === id) publish({ ...snapshot, busy: false, transitionId: null });
  };

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    registerGuard(slot, guard) {
      const entry = { owner: Symbol(slot), guard };
      guards.set(slot, entry);
      return () => { if (guards.get(slot)?.owner === entry.owner) guards.delete(slot); };
    },
    observe(location) {
      if (location.key === snapshot.key && location.route === snapshot.route && location.settingsOrigin === snapshot.settingsOrigin &&
        (location.libraryOrigin ?? null) === (snapshot.libraryOrigin ?? null)) return;
      active = null;
      publish({ ...location, returnRoute: returnRoute(location), busy: false, transitionId: null });
    },
    async request(intent) {
      if (active !== null) return "blocked";
      const to = intent.kind === "back" ? snapshot.returnRoute : intent.to;
      if (to === snapshot.route) return "unchanged";
      const id = ++sequence;
      const from = snapshot.route;
      const locationKey = snapshot.key;
      active = id;
      try {
        const entries = [...guards.entries()].map(([slot, entry]) => ({ slot, entry, revision: entry.guard.revision() }));
        if (entries.some(({ entry }) => entry.guard.blocked?.())) { finish(id); return "blocked"; }
        const isCurrent = () => active === id && snapshot.key === locationKey && guards.size === entries.length &&
          entries.every(({ slot, entry, revision }) => guards.get(slot) === entry && Object.is(entry.guard.revision(), revision));
        publish({ ...snapshot, busy: true, transitionId: id });
        const cleanups: Array<() => void> = [];
        const onCommit = (cleanup: () => void) => { cleanups.push(cleanup); };
        for (const { entry } of entries) {
          if (!isCurrent()) { finish(id); return "stale"; }
          const decision = entry.guard.decide?.({ intent, from, to, isCurrent, onCommit }) ?? true;
          // Keep purely synchronous decisions and the router commit in this event turn.
          const allowed = typeof decision === "boolean" ? decision : await decision;
          if (!isCurrent()) { finish(id); return "stale"; }
          if (!allowed) { finish(id); return "cancelled"; }
        }
        if (entries.some(({ entry }) => entry.guard.blocked?.())) { finish(id); return "blocked"; }
        if (!isCurrent()) { finish(id); return "stale"; }
        // The Library reads its origin to offer "This Diagram" and the way back to it.
        commit(to, from === null ? null : to === "/settings" ? { from }
          : to === "/library" ? { from: from === "/types" ? "/diagram" : from } : null);
        for (const cleanup of cleanups) cleanup();
        // Keep the lock until the router acknowledges, including same-tick callers.
        return "committed";
      } catch {
        finish(id);
        return "failed";
      }
    },
  };
}
