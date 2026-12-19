// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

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
  readonly dirty: boolean;
  readonly savedRevision: number | null;
}

/** Detached JSON text: no mutable N2Data, style, view or history references escape. */
export interface DocumentSnapshot extends DocumentVersion {
  readonly filePath: string | null;
  readonly content: string;
}

export type SaveAcknowledgment = "saved" | "newer-changes" | "document-replaced" | "obsolete-save";

/** A completed write and acknowledgment; cancellation returns null instead. */
export interface DocumentSaveResult {
  readonly snapshot: DocumentSnapshot;
  readonly path: string;
  readonly acknowledgment: SaveAcknowledgment;
}
