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
import type { DocumentVersion } from "../application/document";
import type { TemplateValues } from "../application/templateValues";
import type { EditorPresentation } from "./preludeEditorContract";
export interface NativeTypesState {
  surfaceId: string; revision: number; document: DocumentVersion | null; appearance: "light" | "dark" | "system";
  templates: (TemplateValues & { id: string; instances: number; saved: boolean })[];
  detailId: string | null;
  form: { id: string | null; values: TemplateValues; errors: string[] } | null;
  deletion: { id: string; name: string; instanceCount: number } | null;
  busy: boolean; error: string | null;
}
export type TypesAction =
  | { kind: "back" | "add" | "cancel" | "commit" | "confirmDelete" }
  | { kind: "detail" | "edit" | "delete" | "save"; id: string }
  | { kind: "setValues"; values: TemplateValues };
export interface TypesCommand { surfaceId: string; revision: number; document: DocumentVersion; action: TypesAction }
export type TypesPresentation = EditorPresentation;
export interface TypesMutation { ownerId: string; revision: number; state: NativeTypesState }
export interface TypesRequest { ownerId: string; requestId: string; command: TypesCommand }
export interface TypesResult { status: "applied" | "unchanged" | "blocked" | "stale" | "cancelled" | "failed" | "invalid"; error: string | null; state: NativeTypesState }
export interface TypesCompletion { ownerId: string; requestId: string; result: TypesResult }
export interface NativeTypesSession { presentation: TypesPresentation; update(state: NativeTypesState): Promise<TypesPresentation>; dispose(): Promise<void> }
export type MountNativeTypes = (state: NativeTypesState, callbacks: { onPresentation(value: TypesPresentation): void; onCommand(command: TypesCommand): Promise<TypesResult> }) => Promise<NativeTypesSession | null>;
type Check = (v: unknown) => boolean;
const shape = (fields: Record<string, Check>): Check => v => exact(v, fields);
const nullable = (check: Check): Check => v => v === null || check(v);
const array = (check: Check): Check => v => Array.isArray(v) && v.length <= 10000 && Array.from(v).every(check);
const document = shape({ documentId: string, revision: index });
const fields = { name: string, type: kind("explicit", "implicit", "solver", "driver", "datablock"), inputs: array(string), outputs: array(string) };
export const isNativeTypesState = (v: unknown): v is NativeTypesState => shape({ surfaceId: string, revision: index, document: nullable(document), appearance: kind("light", "dark", "system"), templates: array(shape({ ...fields, id: string, instances: index, saved: bool })), detailId: nullable(string), form: nullable(shape({ id: nullable(string), values: shape(fields), errors: array(string) })), deletion: nullable(shape({ id: string, name: string, instanceCount: index })), busy: bool, error: nullable(string) })(v) && JSON.stringify(v).length <= 4_000_000;
export function isTypesAction(v: unknown): v is TypesAction {
  const k = (v as TypesAction | null)?.kind;
  if (!k) return false;
  if (["back", "add", "cancel", "commit", "confirmDelete"].includes(k)) return shape({ kind: kind(k) })(v);
  if (["detail", "edit", "delete", "save"].includes(k)) return shape({ kind: kind(k), id: string })(v);
  return k === "setValues" && shape({ kind: kind(k), values: shape(fields) })(v);
}
export const isTypesCommand = (v: unknown): v is TypesCommand => shape({ surfaceId: string, revision: index, document, action: isTypesAction })(v);
import { editorUUID, isEditorPresentation } from "./preludeEditorContract";
export const isTypesPresentation = isEditorPresentation;
export const isTypesRequest = (v: unknown): v is TypesRequest => shape({ ownerId: editorUUID, requestId: editorUUID, command: isTypesCommand })(v);
export const isTypesResult = (v: unknown): v is TypesResult => shape({ status: kind("applied", "unchanged", "blocked", "stale", "cancelled", "failed", "invalid"), error: nullable(string), state: isNativeTypesState })(v);
