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

/** Identity is replaced on new/open; revision advances on every model/history commit. */
export interface DocumentVersion {
  readonly documentId: string;
  readonly revision: number;
}

/** Synchronous metadata, independent of React's last rendered context value. */
export interface DocumentState extends DocumentVersion {
  /** Practice copies keep their history but never participate in document saves or recovery. */
  readonly isTutorial?: boolean;
  readonly filePath: string | null;
  readonly suggestedName?: string;
  readonly dirty: boolean;
  readonly savedRevision: number | null;
}

/** Detached JSON text: no mutable N2Data, style, view or history references escape. */
export interface DocumentSnapshot extends DocumentVersion {
  readonly filePath: string | null;
  readonly suggestedName?: string;
  readonly content: string;
}

export type SaveAcknowledgment = "saved" | "newer-changes" | "document-replaced" | "obsolete-save";

/** A completed write and acknowledgment; cancellation returns null instead. */
export interface DocumentSaveResult {
  readonly snapshot: DocumentSnapshot;
  readonly path: string;
  readonly acknowledgment: SaveAcknowledgment;
}
