// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useCallback, useEffect, useRef } from "react";
import { useDiagram } from "../context/DiagramContext";
import { onCloseRequested, setDocumentState } from "../utils/desktop";
import { diagramFileLabel, saveDiagramFile, serializeN2Data } from "../utils/diagramFile";
import { clearRecovery, writeRecovery } from "../utils/recovery";

/** How long editing has to pause before the recovery snapshot is rewritten. */
export const RECOVERY_DELAY_MS = 1000;

/**
 * Keeps unsaved changes from being lost, wherever in the app they are. Mounted
 * once, above the routes, because the diagram outlives the editor page — a
 * trip to Settings leaves it in context, still unsaved.
 *
 * - Tells the host whether to hold a close or quit, and carries out the
 *   user's Save or Don't Save once it has asked.
 * - Keeps a recovery snapshot of the unsaved diagram, rewritten shortly after
 *   each change and at once when the app is hidden — the last moment iPadOS
 *   promises before it may end a suspended app — and removed as soon as there
 *   is nothing unsaved left to recover.
 *
 * Renders nothing.
 */
export default function DocumentGuard() {
  const { n2Data, dirty, filePath, setFilePath, markSaved } = useDiagram();
  const latest = useRef({ n2Data, dirty, filePath });
  latest.current = { n2Data, dirty, filePath };

  // Writes and removals run one after another, so a removal can never land
  // before a write that started earlier and leave a stale snapshot behind.
  const queue = useRef<Promise<void>>(Promise.resolve());
  const written = useRef(false);
  const enqueue = useCallback((op: () => Promise<void>) => {
    queue.current = queue.current.then(op).catch((err) => console.warn("Recovery snapshot failed:", err));
    return queue.current;
  }, []);

  const flush = useCallback(() => {
    const { n2Data, dirty, filePath } = latest.current;
    if (dirty && n2Data) {
      written.current = true;
      const diagram = serializeN2Data(n2Data);
      return enqueue(() => writeRecovery(diagram, filePath));
    }
    if (!written.current) return queue.current;
    written.current = false;
    return enqueue(clearRecovery);
  }, [enqueue]);

  const edited = dirty && !!n2Data;
  const name = filePath ? diagramFileLabel(filePath).name : "Untitled";
  useEffect(() => setDocumentState(edited, name), [edited, name]);
  useEffect(() => () => setDocumentState(false, ""), []);

  useEffect(() => {
    if (!edited) {
      void flush();
      return;
    }
    const timer = setTimeout(() => void flush(), RECOVERY_DELAY_MS);
    return () => clearTimeout(timer);
  }, [edited, n2Data, filePath, flush]);

  useEffect(() => {
    const onHidden = () => {
      if (document.visibilityState === "hidden") void flush();
    };
    const onPageHide = () => void flush();
    document.addEventListener("visibilitychange", onHidden);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      document.removeEventListener("visibilitychange", onHidden);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [flush]);

  useEffect(
    () =>
      onCloseRequested(async (choice) => {
        const { n2Data, filePath } = latest.current;
        if (choice === "save" && n2Data) {
          try {
            const saved = await saveDiagramFile(n2Data, filePath);
            if (!saved) return false;
            setFilePath(saved);
            markSaved();
          } catch (err) {
            alert(`Failed to save: ${(err as Error).message ?? err}`);
            return false;
          }
        }
        written.current = false;
        await enqueue(clearRecovery);
        return true;
      }),
    [enqueue, setFilePath, markSaved],
  );

  return null;
}
