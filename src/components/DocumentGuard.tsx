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

import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { useOptionalEditorDrafts } from "../context/EditorDraftContext";
import { useDiagram } from "../context/DiagramContext";
import { onCloseRequested, setDocumentState } from "../utils/desktop";
import { diagramFileLabel } from "../utils/diagramFile";
import { clearRecovery, writeRecovery } from "../utils/recovery";

const noSubscription = () => () => {};
const noChanges = () => false;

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
  const { n2Data, isTutorial, dirty, filePath, revision, getDocumentState, captureDocumentSnapshot, saveDocument, waitForDocumentSaves, hasPendingDocumentSaves } = useDiagram();
  const element = useOptionalEditorDrafts()?.element;
  const draftDirty = useSyncExternalStore(element?.subscribe ?? noSubscription, element?.hasChanges ?? noChanges);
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
      return enqueue(() => writeRecovery(JSON.parse(snapshot.content), snapshot.filePath, snapshot.suggestedName));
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
  const name = filePath ? diagramFileLabel(filePath).name : getDocumentState()?.suggestedName ?? "Untitled";
  const needsPrompt = edited || (!isTutorial && draftDirty);
  useEffect(() => setDocumentState(needsPrompt, name), [needsPrompt, name]);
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
          if (getDocumentState()?.isTutorial) return !hasPendingDocumentSaves();
          if (choice === "save" && element?.hasChanges()) {
            if (element.dispatch(element.intent({ kind: "commit" })).status !== "applied") {
              alert("Finish or cancel the element edit before saving.");
              return false;
            }
          }
          const draft = element?.getSnapshot();
          const version = getDocumentState();
          // Check both identity and revision, even for Don't Save: the choice
          // never authorizes discarding edits made while asynchronous work runs.
          const canClose = () => {
            const state = getDocumentState();
            return element?.getSnapshot() === draft && state?.documentId === version?.documentId
              && state?.revision === version?.revision
              && (choice === "discard" || !state?.dirty)
              && !hasPendingDocumentSaves();
          };
          if (choice === "save" && version) {
            try {
              const result = await saveDocument();
              if (!result) return false;
              if (result.acknowledgment !== "saved") {
                await flush();
                return false;
              }
            } catch (err) {
              alert(`Failed to save: ${(err as Error).message ?? err}`);
              return false;
            }
          }
          await waitForDocumentSaves();
          if (!canClose()) {
            await flush();
            return false;
          }
          await enqueue(async () => {
            if (!canClose()) return;
            written.current = false;
            await clearRecovery();
          });
          // Editor saves may also start while recovery I/O is in flight.
          // Drain them before the final synchronous version/dirty/queue check.
          await waitForDocumentSaves();
          if (!canClose()) {
            await flush();
            return false;
          }
          return true;
        } finally {
          closePending.current = false;
        }
      }),
    [element, enqueue, getDocumentState, saveDocument, waitForDocumentSaves, hasPendingDocumentSaves, flush],
  );

  return null;
}
