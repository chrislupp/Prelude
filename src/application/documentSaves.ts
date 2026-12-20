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
