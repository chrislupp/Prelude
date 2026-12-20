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

import { createContext, useContext, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useSettingsController, useSettingsSnapshot } from "../context/SettingsContext";
import { useDiagramStyle } from "../context/DiagramStyleContext";
import { canMountSettings, mountSettings } from "../utils/desktop";
import { createSettingsPreviewProducer } from "../platform/preludeSettingsPreview";
import type { NativeSettingsSession } from "../platform/preludeSettingsContract";

const NativeSettingsContext = createContext(false);
export const useNativeSettingsActive = () => useContext(NativeSettingsContext);
/** One root controller survives route DOM replacement and every native modal. */
export function NativeSettingsProvider({ children }: { children: ReactNode }) {
  const controller = useSettingsController(), snapshot = useSettingsSnapshot();
  const { getCurrent } = useDiagramStyle();
  const latestStyle = useRef(getCurrent); latestStyle.current = getCurrent;
  const [active, setActive] = useState(false);
  useLayoutEffect(() => {
    setActive(false);
    if (!snapshot.active || !canMountSettings()) return;
    let live = true, pumping = false, dirty = false;
    let session: NativeSettingsSession | null = null;
    const previews = createSettingsPreviewProducer(controller, () => latestStyle.current());
    const pump = async () => {
      dirty = true;
      if (!session || pumping) return;
      pumping = true;
      try {
        while (live && dirty) {
          dirty = false;
          const ack = await session.update(controller.getSnapshot());
          if (live) setActive(ack.active);
        }
      } catch {
        if (live) setActive(false);
        const failed = session; session = null;
        await failed?.dispose().catch(() => {});
      } finally { pumping = false; }
    };
    const off = controller.subscribe(() => { void pump(); });
    void mountSettings(controller.getSnapshot(), {
      onPresentation: value => { if (live) setActive(value.active); },
      async onCommand(command) {
        if (!live || !controller.getSnapshot().active) return { outcome: { status: "stale", error: null, navigation: null }, snapshot: controller.getSnapshot(), preview: null };
        if (command.kind === "preview") {
          const preview = await previews.request(command);
          return { outcome: { status: preview ? "applied" : "stale", error: null, navigation: null }, snapshot: controller.getSnapshot(), preview };
        }
        const outcome = await controller.dispatch(command);
        return { outcome, snapshot: controller.getSnapshot(), preview: null };
      },
    }).then(acquired => {
      if (!live) { void acquired?.dispose().catch(() => {}); return; }
      session = acquired;
      setActive(acquired?.presentation.active ?? false);
      if (dirty) void pump();
    }).catch(() => { if (live) setActive(false); });
    return () => { live = false; off(); previews.dispose(); void session?.dispose().catch(() => {}); };
  }, [snapshot.active, controller]);
  return <NativeSettingsContext.Provider value={snapshot.active && active}>{children}</NativeSettingsContext.Provider>;
}
