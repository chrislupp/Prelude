// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import type { DocumentSaveResult, DocumentSnapshot, SaveAcknowledgment } from "./document";
import { saveDocumentSnapshot } from "./documentFiles";

/**
 * One queue per document owner, retained across document replacements. Each
 * captured request runs through the picker, write, recents AND acknowledgment
 * before the next starts. Rejections reach the caller without poisoning later
 * requests; cancellation never acknowledges a save.
 */
export function createDocumentSaveQueue(acknowledge: (snapshot: DocumentSnapshot, path: string) => SaveAcknowledgment) {
  let tail: Promise<void> = Promise.resolve();
  let pending = 0;
  return {
    save(snapshot: DocumentSnapshot, path: string | null): Promise<DocumentSaveResult | null> {
      const run = async () => {
        try {
          const saved = await saveDocumentSnapshot(snapshot, path);
          return saved ? { snapshot, path: saved, acknowledgment: acknowledge(snapshot, saved) } : null;
        } finally {
          pending--;
        }
      };
      // Start an idle queue immediately, including same-turn snapshot captures.
      const result = pending++ === 0 ? run() : tail.then(run);
      tail = result.then(() => {}, () => {});
      return result;
    },
    /** Also drains saves added while awaiting an earlier tail. Never rejects. */
    async drain(): Promise<void> {
      while (pending) await tail;
    },
    /** Synchronous final check after any other asynchronous close work. */
    hasPending: () => pending > 0,
  };
}
