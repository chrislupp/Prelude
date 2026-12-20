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

import { exact, string, index, bool, kind } from "../application/editorDraft";
import { isEditorIntent } from "../application/editor";
import type { EditorIntent, EditorSnapshot } from "../application/editor";
import type { DocumentVersion } from "../application/document";
export interface EditorCanvasGeometry {
  width: number; height: number;
  strip: { side: "left" | "right"; top: number; bottom: number } | null;
  anchors: { id: string; x: number; y: number; label: string; kind: "insert" | "delete" | "saveGroup" | "collapse" }[];
  inspections: { sourceId: string; targetId: string; x: number; y: number; originX: number; originY: number; pinned: boolean }[];
  connection: { x: number; y: number } | null;
  popup: { x: number; y: number } | null;
}
export interface NativeEditorState {
  canvas: EditorCanvasGeometry;
  surfaceId: string; revision: number; appearance: "light" | "dark" | "system";
  editor: EditorSnapshot;
  views: { id: string; name: string }[];
  problems: { key: string; source: "model" | "open"; removal: boolean; severity: "error" | "warning" | "note"; text: string; detail: string; fix: string | null; open: boolean }[];
  activeProblem: string | null;
  tools: {
    elements: { id: string; name: string; container: boolean; collapsed: boolean }[];
    insertion: { choices: { id: string; name: string; kind: "custom" | "template" | "group"; detail: string }[] } | null;
    deletion: { id: string; name: string; count: number } | null;
    group: { id: string; name: string; elements: number; connections: number; dropped: number; preview: string | null; error: string | null } | null;
    inspections: { sourceId: string; targetId: string; title: string; lines: string[] }[];
  };
  exporting: { available: boolean; width: number; height: number; unit: "in" | "mm" | "cm"; format: "svg" | "pdf"; scale: number; font: number; linked: boolean; busy: boolean; error: string | null };
}
export type EditorSurfaceAction =
  | { kind: "canvasAction"; id: string }
  | { kind: "moveInspection"; sourceId: string; targetId: string; dx: number; dy: number }
  | { kind: "pinInspection"; sourceId: string; targetId: string }
  | { kind: "editor"; intent: EditorIntent }
  | { kind: "insert"; targetId: string | null; placement: "end" | "before" | "after" | "inside" }
  | { kind: "chooseInsert"; id: string; choice: "custom" | "template" | "group" }
  | { kind: "cancelTool" }
  | { kind: "element"; id: string; action: "edit" | "delete" | "collapse" | "saveGroup" }
  | { kind: "confirmDelete"; id: string; keepContents: boolean }
  | { kind: "captureGroup" | "editGroup"; name: string; description: string }
  | { kind: "closeInspection"; sourceId: string; targetId: string }
  | { kind: "captureView" | "homeView" | "fitView" | "dismissOpened" | "alignH" | "alignV" | "export" }
  | { kind: "loadView" | "recaptureView" | "deleteView"; id: string }
  | { kind: "renameView"; id: string; name: string }
  | { kind: "zoom"; value: number }
  | { kind: "problem"; key: string; action: "reveal" | "expand" | "open" | "fix" }
  | { kind: "exportSize"; width: number; height: number; unit: "in" | "mm" | "cm" }
  | { kind: "exportFormat"; format: "svg" | "pdf" }
  | { kind: "exportScale" | "exportFont"; value: number }
  | { kind: "exportLinked"; value: boolean };
export interface EditorSurfaceCommand { surfaceId: string; revision: number; document: DocumentVersion; action: EditorSurfaceAction }
export interface EditorPresentation { ownerId: string; revision: number; surfaceId: string; active: boolean; insets: { top: number; right: number; bottom: number; left: number } }
export interface EditorMutation { ownerId: string; revision: number; state: NativeEditorState }
export interface EditorRequest { ownerId: string; requestId: string; command: EditorSurfaceCommand }
export interface EditorSurfaceResult { status: "applied" | "unchanged" | "blocked" | "stale" | "cancelled" | "failed" | "invalid"; error: string | null; state: NativeEditorState }
export interface EditorCompletion { ownerId: string; requestId: string; result: EditorSurfaceResult }
export interface NativeEditorSession { presentation: EditorPresentation; update(state: NativeEditorState): Promise<EditorPresentation>; dispose(): Promise<void> }
export type MountNativeEditor = (state: NativeEditorState, callbacks: { onPresentation(value: EditorPresentation): void; onCommand(command: EditorSurfaceCommand): Promise<EditorSurfaceResult> }) => Promise<NativeEditorSession | null>;
type Check = (v: unknown) => boolean;
const shape = (fields: Record<string, Check>): Check => v => exact(v, fields);
const nullable = (check: Check): Check => v => v === null || check(v);
const array = (check: Check): Check => v => Array.isArray(v) && v.length <= 10000 && Array.from(v).every(check);
const num = (min: number, max: number): Check => v => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
export const editorUUID: Check = v => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
const document = shape({ documentId: string, revision: index });
const item = shape({ id: string, name: string });
const snapshot = shape({ schemaVersion: v => v === 1, stateRevision: index, document: nullable(shape({ documentId: string, revision: index, label: string, dirty: bool, savedRevision: nullable(index) })), mode: kind("pan", "select", "connections", "processes", "export"), enabled: bool, canvasAttached: bool, modal: bool, busy: bool, error: nullable(string), canSave: bool, canSaveAs: bool, canUndo: bool, canRedo: bool, canSetMode: bool, canNavigate: bool, selection: array(item), canWrapGroup: bool, canWrapPartition: bool, savableGroupId: nullable(string), canSaveGroup: bool, processDraft: shape({ steps: array(shape({ id: string, name: string, occurrence: index })), arrowheads: bool, canCommit: bool }), problems: shape({ open: bool, counts: shape({ error: index, warning: index, note: index }), canToggle: bool }), views: shape({ open: bool, canToggle: bool }), canvas: shape({ zoom: nullable(num(0, 1e6)), activeViewId: nullable(string) }) });
const point = shape({ x: num(-1e7, 1e7), y: num(-1e7, 1e7) });
const canvas = shape({ width: num(0, 10000), height: num(0, 10000), strip: nullable(shape({ side: kind("left", "right"), top: num(0, 10000), bottom: num(0, 10000) })), anchors: array(shape({ id: string, x: num(-1e7, 1e7), y: num(-1e7, 1e7), label: string, kind: kind("insert", "delete", "saveGroup", "collapse") })), inspections: array(shape({ sourceId: string, targetId: string, x: num(-1e7, 1e7), y: num(-1e7, 1e7), originX: num(-1e7, 1e7), originY: num(-1e7, 1e7), pinned: bool })), connection: nullable(point), popup: nullable(point) });
export const isNativeEditorState = (v: unknown): v is NativeEditorState => shape({ canvas, surfaceId: string, revision: index, appearance: kind("light", "dark", "system"), editor: snapshot, views: array(item), problems: array(shape({ key: string, source: kind("model", "open"), removal: bool, severity: kind("error", "warning", "note"), text: string, detail: string, fix: nullable(string), open: bool })), activeProblem: nullable(string), tools: shape({ elements: array(shape({ id: string, name: string, container: bool, collapsed: bool })), insertion: nullable(shape({ choices: array(shape({ id: string, name: string, kind: kind("custom", "template", "group"), detail: string })) })), deletion: nullable(shape({ id: string, name: string, count: index })), group: nullable(shape({ id: string, name: string, elements: index, connections: index, dropped: index, preview: nullable(v => typeof v === "string" && v.length <= 2_000_000 && /^[A-Za-z0-9+/=]+$/.test(v)), error: nullable(string) })), inspections: array(shape({ sourceId: string, targetId: string, title: string, lines: array(string) })) }), exporting: shape({ available: bool, width: num(0.01, 100000), height: num(0.01, 100000), unit: kind("in", "mm", "cm"), format: kind("svg", "pdf"), scale: num(0.1, 2), font: num(0.01, 100000), linked: bool, busy: bool, error: nullable(string) }) })(v) && JSON.stringify(v).length <= 4_000_000;
export function isEditorSurfaceAction(v: unknown): v is EditorSurfaceAction {
  const k = (v as EditorSurfaceAction | null)?.kind;
  if (!k) return false;
  const base = { kind: kind(k) };
  switch (k) {
    case "canvasAction": return shape({ ...base, id: string })(v);
    case "pinInspection": return shape({ ...base, sourceId: string, targetId: string })(v);
    case "moveInspection": return shape({ ...base, sourceId: string, targetId: string, dx: num(-1e7, 1e7), dy: num(-1e7, 1e7) })(v);
    case "insert": return shape({ ...base, targetId: nullable(string), placement: kind("end", "before", "after", "inside") })(v);
    case "chooseInsert": return shape({ ...base, id: string, choice: kind("custom", "template", "group") })(v);
    case "cancelTool": return shape(base)(v);
    case "element": return shape({ ...base, id: string, action: kind("edit", "delete", "collapse", "saveGroup") })(v);
    case "confirmDelete": return shape({ ...base, id: string, keepContents: bool })(v);
    case "captureGroup": case "editGroup": return shape({ ...base, name: string, description: string })(v);
    case "closeInspection": return shape({ ...base, sourceId: string, targetId: string })(v);
    case "editor": return shape({ ...base, intent: isEditorIntent })(v);
    case "captureView": case "homeView": case "fitView": case "dismissOpened": case "alignH": case "alignV": case "export": return shape(base)(v);
    case "loadView": case "recaptureView": case "deleteView": return shape({ ...base, id: string })(v);
    case "renameView": return shape({ ...base, id: string, name: v => string(v) && !!v.trim() })(v);
    case "zoom": return shape({ ...base, value: num(0.3, 5) })(v);
    case "problem": return shape({ ...base, key: string, action: kind("reveal", "expand", "open", "fix") })(v);
    case "exportSize": return shape({ ...base, width: num(0.01, 100000), height: num(0.01, 100000), unit: kind("in", "mm", "cm") })(v);
    case "exportFormat": return shape({ ...base, format: kind("svg", "pdf") })(v);
    case "exportScale": return shape({ ...base, value: num(0.1, 2) })(v);
    case "exportFont": return shape({ ...base, value: num(4, 100000) })(v);
    case "exportLinked": return shape({ ...base, value: bool })(v);
  }
}
export const isEditorSurfaceCommand = (v: unknown): v is EditorSurfaceCommand => shape({ surfaceId: string, revision: index, document, action: isEditorSurfaceAction })(v);
export const isEditorPresentation = (v: unknown): v is EditorPresentation => shape({ ownerId: editorUUID, revision: v => index(v) && v > 0, surfaceId: string, active: bool, insets: shape({ top: num(0, 10000), right: num(0, 10000), bottom: num(0, 10000), left: num(0, 10000) }) })(v);
export const isEditorRequest = (v: unknown): v is EditorRequest => shape({ ownerId: editorUUID, requestId: editorUUID, command: isEditorSurfaceCommand })(v);
export const isEditorSurfaceResult = (v: unknown): v is EditorSurfaceResult => shape({ status: kind("applied", "unchanged", "blocked", "stale", "cancelled", "failed", "invalid"), error: nullable(string), state: isNativeEditorState })(v);
