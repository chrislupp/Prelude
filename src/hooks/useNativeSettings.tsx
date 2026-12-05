// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp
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
