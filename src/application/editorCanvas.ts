// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import type { SavedView } from "../utils/diagramFile";
import type { Problem } from "../utils/diagnostics";

/**
 * Private canvas seams, consumed by today's DOM controls. These functions are
 * deliberately NOT wire commands: Views/Problems/export still need their own
 * versioned controllers before a native presenter may invoke them.
 */
export interface EditorViewsCanvasAdapter {
  capture: () => void;
  load: (view: SavedView) => void;
  recapture: (id: string) => void;
  rename: (id: string, name: string) => void;
  remove: (id: string) => void;
  setZoom: (zoom: number) => void;
  home: () => void;
  fit: () => void;
}
export interface EditorProblemsCanvasAdapter {
  reveal: (problem: Problem, depth: "soft" | "full") => void;
  open: (problem: Problem) => void;
  fix: (problem: Problem) => void;
  dismissOpened: () => void;
}
export interface EditorExportCanvasAdapter {
  /** Existing fire-and-forget export; no success or completion is implied. */
  requestExport: () => void;
  resize: (width: number, height: number) => void;
}
export interface EditorSceneFormsAdapter {
  readonly blocked: () => boolean;
  readonly reset: () => void;
}
