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
import { useLibraryController } from "../application/libraryReact";
import { useNavigation } from "../context/NavigationContext";
import { useTheme } from "../context/ThemeContext";
import { useDiagramStyle } from "../context/DiagramStyleContext";
import { canMountLibrary, mountLibrary } from "../utils/desktop";
import { createNativeLibraryAdapter } from "../platform/preludeLibraryAdapter";
import { renderLibraryPNG } from "../platform/preludeLibraryPreview";
import type { NativeLibrarySession } from "../platform/preludeLibraryContract";

const NativeLibraryContext = createContext(false);
export const useNativeLibraryActive = () => useContext(NativeLibraryContext);

/** Root-owned presentation; service/guard lifetime is independent of native or route DOM. */
export function NativeLibraryProvider({ children }: { children: ReactNode }) {
  const { service } = useLibraryController();
  const navigation = useNavigation();
  const { route, libraryOrigin } = useSyncExternalStore(navigation.subscribe, navigation.getSnapshot);
  // Opened from a diagram, the phone shows the diagram-types screen instead
  // (LibraryEditor mounts it); presenting this one too would stack both.
  const presents = route === "/library" && libraryOrigin !== "/diagram";
  const { appearanceMode, theme, tokens } = useTheme();
  const { styleInput, boundary } = useDiagramStyle();
  const options = useMemo(() => ({ style: styleInput, container: { groupStroke: boundary.groupStroke, groupDash: boundary.groupDash }, background: tokens.chrome[950], dark: theme === "dark" }), [styleInput, boundary, tokens, theme]);
  const previewKey = JSON.stringify([options, 640, 480, "renderer-v1"]);
  const current = useRef({ appearance: appearanceMode, key: previewKey, options });
  current.current = { appearance: appearanceMode, key: previewKey, options };
  const adapterRef = useRef<ReturnType<typeof createNativeLibraryAdapter> | null>(null);
  const [active, setActive] = useState(false);
  useLayoutEffect(() => {
    adapterRef.current?.setPresentation({ appearance: appearanceMode, key: previewKey });
  }, [appearanceMode, previewKey]);
  useLayoutEffect(() => {
    setActive(false);
    if (!presents || !canMountLibrary() || typeof crypto.randomUUID !== "function") return;
    let live = true;
    let session: NativeLibrarySession | null = null;
    let pumping = false, dirty = false;
    const cache = new Map<string, Promise<string | null>>();
    const adapter = createNativeLibraryAdapter({ library: service, navigation, presentation: current.current,
      preview(group) {
        const { key, options } = current.current;
        const cacheKey = JSON.stringify([key, group.content]);
        let pending = cache.get(cacheKey);
        if (!pending) {
          pending = renderLibraryPNG(group.content, options);
          cache.set(cacheKey, pending);
          if (cache.size > 64) cache.delete(cache.keys().next().value!);
        }
        return pending;
      },
    });
    adapterRef.current = adapter;
    const pump = async () => {
      dirty = true;
      if (!session || pumping) return;
      pumping = true;
      try {
        while (live && dirty) {
          dirty = false;
          const ack = await session.update(adapter.getSnapshot());
          if (live) setActive(ack.active);
        }
      } catch {
        if (live) setActive(false);
        const failed = session; session = null;
        await failed?.dispose().catch(() => {});
      }
      finally { pumping = false; }
    };
    const off = adapter.subscribe(() => { void pump(); });
    void mountLibrary(adapter.getSnapshot(), {
      onPresentation: value => { if (live) setActive(value.active); },
      onCommand: command => live ? adapter.dispatch(command) : Promise.resolve({ status: "stale", error: null, preview: null }),
    }).then(acquired => {
      if (!live) { void acquired?.dispose().catch(() => {}); return; }
      session = acquired;
      setActive(acquired?.presentation.active ?? false);
      if (dirty) void pump();
    }).catch(() => { if (live) setActive(false); });
    return () => {
      live = false; off(); adapter.dispose(); cache.clear();
      if (adapterRef.current === adapter) adapterRef.current = null;
      void session?.dispose().catch(() => {});
    };
  }, [presents, service, navigation]);
  // A route change restores DOM immediately, including before layout cleanup.
  return <NativeLibraryContext.Provider value={presents && active}>{children}</NativeLibraryContext.Provider>;
}
