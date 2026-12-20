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

/** Feature-specific JSON contract. Native never receives file IDs, paths, content or routes. */
export const libraryKinds = ["explicit", "implicit", "solver", "driver", "datablock"] as const;
export type LibraryKind = typeof libraryKinds[number];
export type NativeLibrarySection = "types" | "groups";
export interface NativeTypeValues { name: string; type: LibraryKind; inputs: string[]; outputs: string[] }
export interface NativeGroupValues { name: string; description: string }
export interface NativeLibraryDraft<T> {
  id: string; revision: number; values: T; dirty: boolean; errors: string[];
  editable: boolean; canSave: boolean; canDelete: boolean; canDuplicate: boolean;
}
export interface NativeLibraryTypeRow { rowId: string; source: "saved" | "builtin"; name: string; type: LibraryKind; inputCount: number; outputCount: number }
export interface NativeLibraryGroupRow { rowId: string; name: string; description: string; elementCount: number; connectionCount: number; previewKey: string }
export interface NativeLibraryState {
  appearance: "light" | "dark" | "system";
  revision: number; intentRevision: number; section: NativeLibrarySection; writable: boolean; busy: boolean;
  typeFilter: "all" | LibraryKind; typeSearch: string; groupSearch: string;
  typeStatus: "idle" | "loading" | "ready" | "error"; groupStatus: "idle" | "loading" | "ready" | "error";
  messages: string[]; types: NativeLibraryTypeRow[]; groups: NativeLibraryGroupRow[];
  selectedType: string | null; selectedGroup: NativeLibraryGroupRow | null;
  typeDraft: NativeLibraryDraft<NativeTypeValues> | null; groupDraft: NativeLibraryDraft<NativeGroupValues> | null;
  members: { name: string; type: string; depth: number }[];
  decision: { id: string; kind: "discard" | "delete"; name: string; section: NativeLibrarySection } | null;
}
export type NativeLibraryCommand =
  | { kind: "back" }
  | { kind: "section"; section: NativeLibrarySection; expectedRevision: number }
  | { kind: "selectType" | "selectGroup"; rowId: string; expectedRevision: number }
  | { kind: "newType" | "closeType" | "closeGroup"; expectedRevision: number }
  | { kind: "editType"; draftId: string; expectedRevision: number; values: NativeTypeValues }
  | { kind: "editGroup"; draftId: string; expectedRevision: number; values: NativeGroupValues }
  | { kind: "save" | "revert" | "delete" | "duplicate"; section: NativeLibrarySection; draftId: string; expectedRevision: number }
  | { kind: "filterTypes"; filter: "all" | LibraryKind; search: string }
  | { kind: "searchGroups"; search: string }
  | { kind: "resolveDecision"; decisionId: string; approve: boolean }
  | { kind: "preview"; rowId: string; key: string };
export const libraryResultStatuses = ["applied", "blocked", "stale", "invalid", "cancelled", "decision", "written", "written-refresh-failed", "persistence-failed", "unsupported", "catalog-error", "committed", "unchanged", "failed", "preview"] as const;
export interface NativeLibraryResult {
  status: typeof libraryResultStatuses[number]; error: string | null;
  preview: { rowId: string; key: string; png: string | null } | null;
}
export interface LibraryPresentation { ownerId: string; revision: number; active: boolean }
export interface LibraryMutation { ownerId: string; revision: number; state: NativeLibraryState }
export interface LibraryRequest { ownerId: string; requestId: string; command: NativeLibraryCommand }
export interface LibraryResultEnvelope { ownerId: string; requestId: string; result: NativeLibraryResult }
export interface NativeLibrarySession { presentation: LibraryPresentation; update(state: NativeLibraryState): Promise<LibraryPresentation>; dispose(): Promise<void> }
export interface NativeLibraryCallbacks { onPresentation(value: LibraryPresentation): void; onCommand(command: NativeLibraryCommand): Promise<NativeLibraryResult> }
export type MountNativeLibrary = (state: NativeLibraryState, callbacks: NativeLibraryCallbacks) => Promise<NativeLibrarySession | null>;

// Bounds are transport limits, not domain validation; exceeding them retains the web fallback.
type Check = (value: unknown) => boolean;
const str = (max: number): Check => v => typeof v === "string" && v.length <= max;
export const libraryUUID: Check = v => typeof v === "string" && v.length === 36 && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
const id: Check = v => typeof v === "string" && v.length >= 1 && v.length <= 80 && !/[^a-zA-Z0-9-]/.test(v);
const num: Check = v => Number.isSafeInteger(v) && (v as number) >= 0;
const bool: Check = v => typeof v === "boolean";
const one = (...values: readonly string[]): Check => v => typeof v === "string" && values.includes(v);
const nullable = (check: Check): Check => v => v === null || check(v);
const array = (check: Check, max: number): Check => v => Array.isArray(v) && v.length <= max && Array.from(v).every(check);
const shape = (fields: Record<string, Check>): Check => v => typeof v === "object" && v !== null && !Array.isArray(v) && Object.keys(v).length === Object.keys(fields).length && Object.entries(fields).every(([k, check]) => Object.prototype.hasOwnProperty.call(v, k) && check((v as Record<string, unknown>)[k]));
const section = one("types", "groups"), kind = one(...libraryKinds), filter = one("all", ...libraryKinds);
const typeValues = shape({ name: str(4096), type: kind, inputs: array(str(4096), 512), outputs: array(str(4096), 512) });
const groupValues = shape({ name: str(4096), description: str(65536) });
const draft = (values: Check) => shape({ id, revision: num, values, dirty: bool, errors: array(str(65536), 1024), editable: bool, canSave: bool, canDelete: bool, canDuplicate: bool });
const groupRow = shape({ rowId: libraryUUID, name: str(4096), description: str(65536), elementCount: num, connectionCount: num, previewKey: libraryUUID });
const state = shape({ appearance: one("light", "dark", "system"), revision: num, intentRevision: num, section, writable: bool, busy: bool, typeFilter: filter, typeSearch: str(4096), groupSearch: str(4096), typeStatus: one("idle", "loading", "ready", "error"), groupStatus: one("idle", "loading", "ready", "error"), messages: array(str(65536), 1024), types: array(shape({ rowId: libraryUUID, source: one("saved", "builtin"), name: str(4096), type: kind, inputCount: num, outputCount: num }), 10000), groups: array(groupRow, 10000), selectedType: nullable(libraryUUID), selectedGroup: nullable(groupRow), typeDraft: nullable(draft(typeValues)), groupDraft: nullable(draft(groupValues)), members: array(shape({ name: str(4096), type: str(4096), depth: num }), 10000), decision: nullable(shape({ id, kind: one("discard", "delete"), name: str(4096), section })) });
export function isNativeLibraryState(v: unknown): v is NativeLibraryState { return state(v); }
export function isLibraryPresentation(v: unknown): v is LibraryPresentation { return shape({ ownerId: libraryUUID, revision: v => num(v) && (v as number) > 0, active: bool })(v); }
export function isNativeLibraryCommand(v: unknown): v is NativeLibraryCommand {
  const k = (v as { kind?: string } | null)?.kind;
  const fields: Record<string, Check> = { kind: one(k ?? "") };
  switch (k) {
    case "back": break;
    case "section": Object.assign(fields, { section, expectedRevision: num }); break;
    case "selectType": case "selectGroup": Object.assign(fields, { rowId: libraryUUID, expectedRevision: num }); break;
    case "newType": case "closeType": case "closeGroup": Object.assign(fields, { expectedRevision: num }); break;
    case "editType": case "editGroup": Object.assign(fields, { draftId: id, expectedRevision: num, values: k === "editType" ? typeValues : groupValues }); break;
    case "save": case "revert": case "delete": case "duplicate": Object.assign(fields, { section, draftId: id, expectedRevision: num }); break;
    case "filterTypes": Object.assign(fields, { filter, search: str(4096) }); break;
    case "searchGroups": fields.search = str(4096); break;
    case "resolveDecision": Object.assign(fields, { decisionId: id, approve: bool }); break;
    case "preview": Object.assign(fields, { rowId: libraryUUID, key: libraryUUID }); break;
    default: return false;
  }
  return shape(fields)(v);
}
export function isLibraryRequest(v: unknown): v is LibraryRequest { return shape({ ownerId: libraryUUID, requestId: libraryUUID, command: isNativeLibraryCommand })(v); }
export function isNativeLibraryResult(v: unknown): v is NativeLibraryResult {
  return shape({ status: one(...libraryResultStatuses), error: nullable(str(65536)), preview: nullable(shape({ rowId: libraryUUID, key: libraryUUID, png: nullable(v => typeof v === "string" && v.length <= 2_000_000 && /^iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/.test(v)) })) })(v);
}
