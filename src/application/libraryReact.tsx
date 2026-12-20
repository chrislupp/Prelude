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
