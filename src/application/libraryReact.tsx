// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { createContext, useContext, useEffect, useLayoutEffect, useState, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import { useNavigation } from "../context/NavigationContext";
import type { NavigationService } from "./navigation";
import { createLibraryService } from "./library";
import type { LibraryService } from "./library";

const LibraryContext = createContext<LibraryService | null>(null);

/** Parent mounts inside NavigationProvider, outside route/native presentation lifetime. */
export function LibraryProvider({ children, service: injected }: { children: ReactNode; service?: LibraryService }) {
  const navigation = useNavigation();
  const [service] = useState(() => injected ?? createLibraryService({ navigation }));
  useLayoutEffect(() => service.connect(), [service]);
  useEffect(() => { void service.load(); }, [service]);
  return <LibraryContext.Provider value={service}>{children}</LibraryContext.Provider>;
}

/** A temporary route-owned fallback keeps existing App working until parent mounts the provider. */
export function useLibraryController(override?: LibraryService, navigation?: NavigationService) {
  const provided = useContext(LibraryContext);
  const [service] = useState(() => override ?? provided ?? createLibraryService({ navigation }));
  const ownsLifetime = !override && !provided;
  useLayoutEffect(() => ownsLifetime ? service.connect() : undefined, [service, ownsLifetime]);
  useEffect(() => { if (ownsLifetime) void service.load(); }, [service, ownsLifetime]);
  const state = useSyncExternalStore(service.subscribe, service.getSnapshot);
  return { service, state };
}
