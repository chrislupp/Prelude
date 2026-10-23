// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useCallback, useEffect, useRef } from "react";
import { useDiagram } from "../context/DiagramContext";
import { onCloseRequested, setDocumentState } from "../utils/desktop";
import { diagramFileLabel } from "../utils/diagramFile";
import { saveDocumentSnapshot } from "../application/documentFiles";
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
  const { n2Data, dirty, filePath, revision, getDocumentState, captureDocumentSnapshot, markSaved } = useDiagram();
  const closePending = useRef(false);

  // Writes and removals run one after another, so a removal can never land
  // before a write that started earlier and leave a stale snapshot behind.
  const queue = useRef<Promise<void>>(Promise.resolve());
  const written = useRef(false);
  const enqueue = useCallback((op: () => Promise<void>) => {
    queue.current = queue.current.then(op).catch((err) => console.warn("Recovery snapshot failed:", err));
    return queue.current;
  }, []);

  const flush = useCallback(() => {
    const state = getDocumentState();
    const snapshot = state?.dirty ? captureDocumentSnapshot() : null;
    if (snapshot) {
      written.current = true;
      return enqueue(() => writeRecovery(JSON.parse(snapshot.content), snapshot.filePath));
    }
    if (!written.current) return queue.current;
    written.current = false;
    return enqueue(async () => {
      // A queued removal must not erase edits committed since it was requested.
      if (getDocumentState()?.dirty) {
        written.current = true;
        return;
      }
      await clearRecovery();
    });
  }, [enqueue, getDocumentState, captureDocumentSnapshot]);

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
  }, [edited, n2Data, revision, filePath, flush]);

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
        if (closePending.current) return false;
        closePending.current = true;
        try {
          if (choice === "save") {
            const snapshot = captureDocumentSnapshot();
            if (!snapshot) return !getDocumentState()?.dirty;
            try {
              const saved = await saveDocumentSnapshot(snapshot);
              if (!saved) return false;
              if (markSaved(snapshot, saved) !== "saved") {
                await flush();
                return false;
              }
            } catch (err) {
              alert(`Failed to save: ${(err as Error).message ?? err}`);
              return false;
            }
            await enqueue(async () => {
              const state = getDocumentState();
              if (state?.documentId !== snapshot.documentId || state.dirty) return;
              written.current = false;
              await clearRecovery();
            });
            // Recovery I/O is asynchronous too: an edit or replacement while it
            // drains keeps the window open and gets a fresh recovery snapshot.
            const state = getDocumentState();
            if (state?.documentId !== snapshot.documentId || state.dirty) {
              await flush();
              return false;
            }
            return true;
          }
          written.current = false;
          await enqueue(clearRecovery);
          return true;
        } finally {
          closePending.current = false;
        }
      }),
    [enqueue, getDocumentState, captureDocumentSnapshot, markSaved, flush],
  );

  return null;
}
