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

import { createContext, useContext, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import { UNSAFE_NavigationContext, useLocation, useNavigate } from "react-router";
import { createNavigationService, isNavigationRoute } from "../application/navigation";
import type { NavigationDecision, NavigationGuard, NavigationService } from "../application/navigation";
import { askNativeDialog, canAskNativeDialog } from "../utils/desktop";
import { diagramFileLabel } from "../utils/diagramFile";
import { useDiagram } from "./DiagramContext";

const NavigationContext = createContext<NavigationService | null>(null);

/** Mount outside Routes, so the service outlives any one page. */
export function NavigationProvider({ children }: { children: ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const router = useContext(UNSAFE_NavigationContext);
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;
  const route = isNavigationRoute(location.pathname) ? location.pathname : null;
  const settingsOrigin = route === "/settings" && location.state?.from === "/diagram" ? "/diagram" : null;
  const libraryOrigin = route === "/library" && location.state?.from === "/diagram" ? "/diagram" : null;
  const [service] = useState(() => createNavigationService(
    { route, settingsOrigin, libraryOrigin, key: location.key },
    (to, state) => { void navigateRef.current(to, { state }); },
  ));
  useLayoutEffect(() => {
    service.observe({ route, settingsOrigin, libraryOrigin, key: location.key });
  }, [service, route, settingsOrigin, libraryOrigin, location.key]);
  // Include legacy useNavigate callers (currently Toolbar) in the same decision path.
  // The commit callback above retains the original router navigator.
  const guardedRouter = useMemo(() => ({ ...router, navigator: {
    ...router.navigator,
    push: (to: Parameters<typeof router.navigator.push>[0]) => {
      const path = typeof to === "string" ? to : to.pathname;
      if (path && isNavigationRoute(path)) void service.request({ kind: "route", to: path });
    },
    replace: (to: Parameters<typeof router.navigator.replace>[0]) => {
      const path = typeof to === "string" ? to : to.pathname;
      if (path && isNavigationRoute(path)) void service.request({ kind: "route", to: path });
    },
  } }), [router, service]);
  return <NavigationContext.Provider value={service}>
    <UNSAFE_NavigationContext.Provider value={guardedRouter}>{children}</UNSAFE_NavigationContext.Provider>
  </NavigationContext.Provider>;
}

export function useNavigation(): NavigationService {
  const service = useContext(NavigationContext);
  if (!service) throw new Error("useNavigation must be used within a NavigationProvider");
  return service;
}

export function useNavigationSnapshot() {
  const service = useNavigation();
  return useSyncExternalStore(service.subscribe, service.getSnapshot);
}

/** A registration stays owned by this mount, while callbacks read the latest controller. */
export function useNavigationGuard(slot: string, guard: NavigationGuard) {
  const service = useNavigation();
  const latest = useRef(guard);
  latest.current = guard;
  useLayoutEffect(() => service.registerGuard(slot, {
    revision: () => latest.current.revision(),
    blocked: () => latest.current.blocked?.() ?? false,
    decide: (decision) => latest.current.decide?.(decision) ?? true,
  }), [service, slot]);
}

const LEAVE_PROMPT = "You have unsaved changes. Leave anyway?";

/** The diagram's name as the shell's alert shows it: its file name without ".json", or "Untitled". */
export function documentDisplayName(filePath: string | null | undefined): string {
  if (!filePath) return "Untitled";
  const name = diagramFileLabel(filePath).name;
  return name.replace(/\.json$/i, "") || "Untitled";
}

/** Root document guard survives removal of diagram DOM; synchronous context metadata is authoritative. */
export function NavigationDocumentGuard() {
  const { setN2Data, setFilePath, getDocumentState, hasPendingDocumentSaves, saveDocument, waitForDocumentSaves } = useDiagram();
  const navigation = useNavigation();
  /**
   * Save, then leave only once the save has landed. A save changes the
   * document's revision, which makes this decision stale, so it answers no and
   * asks again for the same move once the save queue has settled; the second
   * request finds nothing unsaved and goes through.
   */
  const saveThenLeave = async (decision: NavigationDecision): Promise<boolean> => {
    if (!decision.isCurrent()) return false;
    try {
      const result = await saveDocument();
      if (result?.acknowledgment !== "saved") return false;
    } catch (err) {
      alert(`Failed to save: ${(err as Error)?.message ?? err}`);
      return false;
    }
    await waitForDocumentSaves();
    if (getDocumentState()?.dirty) return false;
    setTimeout(() => { void navigation.request(decision.intent); }, 0);
    return false;
  };
  const ask = async (decision: NavigationDecision): Promise<boolean> => {
    const state = getDocumentState();
    const choice = await askNativeDialog({ kind: "unsavedChanges", name: state?.suggestedName ?? documentDisplayName(state?.filePath) });
    if (choice === null) return window.confirm(LEAVE_PROMPT);
    if (choice === "discard") return true;
    if (choice === "save") return saveThenLeave(decision);
    return false;
  };
  useNavigationGuard("document", {
    revision: () => JSON.stringify(getDocumentState()),
    blocked: () => hasPendingDocumentSaves(),
    // The Library opened from a diagram keeps that diagram open, as Settings does.
    decide: (decision) => {
      const { from, to } = decision;
      const leaves = (from === "/diagram" || from === "/types" || from === "/settings" && navigation.getSnapshot().settingsOrigin === "/diagram" ||
        from === "/library" && navigation.getSnapshot().libraryOrigin === "/diagram") &&
        !(to === "/diagram" || to === "/settings" || to === "/types" || to === "/library");
      if (!leaves) return true;
      const state = getDocumentState();
      if (state?.isTutorial) {
        decision.onCommit(() => setN2Data(null));
        return true;
      }
      if (!state?.dirty) return true;
      // Only discard can commit this transition. Save retries with a clean
      // document. Cancel, a stale decision or another guard's veto does nothing.
      decision.onCommit(() => {
        setN2Data(null);
        setFilePath(null);
      });
      return canAskNativeDialog() ? ask(decision) : window.confirm(LEAVE_PROMPT);
    },
  });
  return null;
}
