// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { createContext, useContext, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import { UNSAFE_NavigationContext, useLocation, useNavigate } from "react-router";
import { createNavigationService, isNavigationRoute } from "../application/navigation";
import type { NavigationGuard, NavigationService } from "../application/navigation";
import { useDiagram } from "./DiagramContext";

const NavigationContext = createContext<NavigationService | null>(null);

/** Mount outside Routes so future native presentation can replace route DOM. */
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

/** Root document guard survives removal of diagram DOM; synchronous context metadata is authoritative. */
export function NavigationDocumentGuard() {
  const { getDocumentState, hasPendingDocumentSaves } = useDiagram();
  const navigation = useNavigation();
  useNavigationGuard("document", {
    revision: () => JSON.stringify(getDocumentState()),
    blocked: () => hasPendingDocumentSaves(),
    // The Library opened from a diagram keeps that diagram open, as Settings does.
    decide: ({ from, to }) =>
      !(from === "/diagram" || from === "/types" || from === "/settings" && navigation.getSnapshot().settingsOrigin === "/diagram" ||
        from === "/library" && navigation.getSnapshot().libraryOrigin === "/diagram") ||
      to === "/diagram" || to === "/settings" || to === "/types" || to === "/library" || !getDocumentState()?.dirty ||
      window.confirm("You have unsaved changes. Leave anyway?"),
  });
  return null;
}
