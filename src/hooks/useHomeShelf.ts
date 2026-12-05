// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp
import { useEffect, useMemo, useRef, useState } from "react";
import { useNativeHomeShelf } from "./useNativeHomeShelf";
import { canMountHomeShelf } from "../utils/desktop";
import { createIdentity } from "../utils/identity";
import { diagramFileLabel, peekDiagramFile } from "../utils/diagramFile";
import { recoveryName } from "../components/RecoveredDiagrams";
import { shortLocation } from "../components/RecentFiles";
import type { RecoveryEntry } from "../utils/recovery";
import { useTheme } from "../context/ThemeContext";
import { useDiagramStyle } from "../context/DiagramStyleContext";
import { renderLibraryPNG } from "../platform/preludeLibraryPreview";
import type { HomeShelfRow, NativeHomeShelfState } from "../platform/preludeHomeShelfContract";
/**
 * When a recovered diagram was saved, as the shelf is sent it: an ISO 8601 instant, which
 * the native shelf reads and words for its own locale ("Today, 5:10 PM"). A stamp that
 * names no instant goes as it came.
 */
export function recoveryDetail(savedAt: string): string {
  const time = new Date(savedAt);
  return Number.isNaN(time.getTime()) ? savedAt : time.toISOString();
}
export function useHomeShelf(enabled: boolean, paths: string[], recoveries: RecoveryEntry[], status: Pick<NativeHomeShelfState, "busy" | "loading" | "error">, handlers: {
  open(path: string): Promise<void>; restore(entry: RecoveryEntry): Promise<void>; discard(entry: RecoveryEntry): Promise<void>; dismiss(): void;
}) {
  const [surfaceId] = useState(createIdentity), identities = useRef(new Map<string, string>());
  const id = (key: string) => { if (!identities.current.has(key)) identities.current.set(key, createIdentity()); return identities.current.get(key)!; };
  const { appearanceMode, theme, tokens } = useTheme(), { styleInput, boundary } = useDiagramStyle();
  const recent = paths.slice(0, 6).map(path => { const label = diagramFileLabel(path); return { id: id(`recent:${path}`), path, name: label.name, detail: shortLocation(label.location) }; });
  const recovery = recoveries.map(entry => ({ id: id(`recovery:${entry.id}`), entry, name: recoveryName(entry), detail: recoveryDetail(entry.savedAt) }));
  const [previews, setPreviews] = useState<Record<string, Pick<HomeShelfRow, "status" | "preview">>>({});
  const options = useMemo(() => ({ style: styleInput, container: { groupStroke: boundary.groupStroke, groupDash: boundary.groupDash }, background: tokens.chrome[950], dark: theme === "dark" }), [styleInput, boundary, tokens, theme]);
  const key = JSON.stringify([recent.map(r => r.path), recoveries, options]);
  useEffect(() => {
    if (!enabled || !canMountHomeShelf()) return;
    let live = true; setPreviews({});
    void (async () => {
      const jobs = [...recovery.map(r => ({ id: r.id, content: async () => JSON.stringify(r.entry.diagram) })), ...recent.map(r => ({ id: r.id, content: async () => (await peekDiagramFile(r.path))?.content ?? null }))];
      for (const job of jobs) {
        if (!live) break;
        let value: Pick<HomeShelfRow, "status" | "preview">;
        try { const content = await job.content(); const png = content && live ? await renderLibraryPNG(content, options) : null; value = { status: content === null ? "missing" : png ? "ready" : "empty", preview: png }; }
        catch { value = { status: "missing", preview: null }; }
        if (live) setPreviews(old => ({ ...old, [job.id]: value }));
      }
    })();
    return () => { live = false; };
    // The serialized key identifies file contents, catalog entries and appearance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, key]);
  const row = (r: { id: string; name: string; detail: string }): HomeShelfRow => ({ id: r.id, name: r.name, detail: r.detail, ...(previews[r.id] ?? { status: "loading", preview: null }) });
  return useNativeHomeShelf(enabled, { surfaceId, crash: null, appearance: appearanceMode, recent: recent.map(row), recovery: recovery.map(row), ...status }, async ({ action }) => {
    if (action.kind === "dismissError") { handlers.dismiss(); return { status: "applied", error: null }; }
    if (!("id" in action)) return { status: "invalid", error: null };
    if (status.busy || status.error) return { status: "blocked", error: null };
    if (action.kind === "open") { const r = recent.find(r => r.id === action.id); if (!r) return { status: "stale", error: null }; await handlers.open(r.path); }
    else { const r = recovery.find(r => r.id === action.id); if (!r) return { status: "stale", error: null }; if (action.kind === "restore") await handlers.restore(r.entry); else await handlers.discard(r.entry); }
    return { status: "applied", error: null };
  });
}
