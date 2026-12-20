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
import type { DraftIntent, DraftMeta, DraftStatus } from "../application/editorDraft";
import { isElementDraftCommand } from "../application/elementDraft";
import type { ElementDraftSnapshot, ElementDraftCommand } from "../application/elementDraft";
import { isConnectionDraftCommand } from "../application/connectionDraft";
import type { ConnectionDraftSnapshot, ConnectionDraftCommand } from "../application/connectionDraft";
import { isProcessDraftCommand } from "../application/processDraft";
import type { ProcessDraftSnapshot, ProcessDraftCommand } from "../application/processDraft";
export type EditorForm = "element" | "connection" | "process";
/**
 * The element draft as the native form sees it. The native form has no version
 * picker, so the version a linked element chose stays in the controller: it is
 * projected out here, and a native commit keeps the element's version as begun.
 */
export type NativeElementDraft = Omit<ElementDraftSnapshot, "values" | "configuration"> & { values: Omit<ElementDraftSnapshot["values"], "version" | "choices"> };
export const nativeElementDraft = (draft: ElementDraftSnapshot): NativeElementDraft => {
  const { configuration: _configuration, values: fields, ...rest } = draft;
  const { version: _version, choices: _choices, ...values } = fields;
  return { ...rest, values };
};
export type NativeEditorFormsState = { appearance: "light" | "dark" | "system" } & (
  | { form: "element"; draft: NativeElementDraft }
  | { form: "connection"; draft: ConnectionDraftSnapshot }
  | { form: "process"; draft: ProcessDraftSnapshot });
export type EditorFormsCommand =
  | { form: "element"; intent: DraftIntent<ElementDraftCommand> }
  | { form: "connection"; intent: DraftIntent<ConnectionDraftCommand> }
  | { form: "process"; intent: DraftIntent<ProcessDraftCommand> };
/**
 * `sheet` is how far up from the foot of the window the presented sheet reaches, in
 * points: 0 until it is on screen, and again when it is put away. The canvas keeps the
 * form's subject in the part above it.
 */
export interface EditorFormsPresentation { ownerId: string; revision: number; draftId: string; active: boolean; sheet: number }
export interface EditorFormsMutation { ownerId: string; revision: number; state: NativeEditorFormsState }
export interface EditorFormsRequest { ownerId: string; requestId: string; command: EditorFormsCommand }
export interface EditorFormsResult { status: DraftStatus | "failed"; state: NativeEditorFormsState; error: string | null }
export interface EditorFormsCompletion { ownerId: string; requestId: string; result: EditorFormsResult }
export interface NativeEditorFormsSession { presentation: EditorFormsPresentation; update(state: NativeEditorFormsState): Promise<EditorFormsPresentation>; dispose(): Promise<void> }
export interface EditorFormsCallbacks { onPresentation(value: EditorFormsPresentation): void; onCommand(command: EditorFormsCommand): Promise<EditorFormsResult> }
export type MountNativeEditorForms = (state: NativeEditorFormsState, callbacks: EditorFormsCallbacks) => Promise<NativeEditorFormsSession | null>;
type Check = (v: unknown) => boolean;
const nullable = (check: Check): Check => v => v === null || check(v);
const array = (check: Check): Check => v => Array.isArray(v) && v.length <= 10000 && Array.from(v).every(check);
const shape = (fields: Record<string, Check>): Check => v => exact(v, fields);
export const editorFormsUUID: Check = v => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
const document = nullable(shape({ documentId: string, revision: index }));
const meta = { schemaVersion: (v: unknown) => v === 1, draftId: string, draftRevision: index, document, open: bool, stale: bool };
const item = shape({ id: string, name: string });
const errors = (...keys: string[]): Check => v => !!v && typeof v === "object" && !Array.isArray(v) && Object.entries(v).length <= keys.length && Object.entries(v).every(([k, v]) => keys.includes(k) && string(v));
const kinds = kind("explicit", "implicit", "solver", "driver", "datablock", "group", "partition");
const element = shape({ ...meta, mode: kind("add", "edit"), elementId: nullable(string), values: shape({ name: string, id: string, type: string, inputs: array(string), outputs: array(string), parentId: nullable(string) }), idManuallyEdited: bool, inputText: string, outputText: string, memberToAdd: string, linkedType: nullable(item), legalKinds: array(kinds), parents: array(item), members: array(item), addableMembers: array(item), supportsIO: bool, isContainer: bool, fieldErrors: errors("name", "id", "type", "parentId", "document"), canCommit: bool });
const port = shape({ name: string, undeclared: bool, wireCount: index, armed: bool });
const connection = shape({ ...meta, source: nullable(shape({ id: string, name: string, type: string })), target: nullable(shape({ id: string, name: string, type: string })), driverSide: nullable(kind("out", "in")), outputs: array(port), inputs: array(port), connections: array(shape({ outputName: string, inputName: string })), selected: nullable(shape({ side: kind("out", "in"), name: string })), fieldErrors: errors("document", "target", "port") });
const process = shape({ ...meta, processId: nullable(string), steps: array(string), arrow: bool, choices: array(item), rows: array(shape({ id: string, issue: nullable(kind("empty", "missing", "container", "adjacent-repeat")), container: nullable(shape({ id: string, name: string, type: string, memberCount: index })) })), fieldErrors: errors("steps", "document"), canCommit: bool });
const snapshots = { element, connection, process };
// The native form has no version picker, so `setVersion` is not a command the wire accepts.
const commands = { element: (v: unknown) => isElementDraftCommand(v) && !["setVersion", "setOption"].includes((v as ElementDraftCommand).kind), connection: isConnectionDraftCommand, process: isProcessDraftCommand };
export function isEditorFormsState(v: unknown): v is NativeEditorFormsState {
  const form = (v as NativeEditorFormsState | null)?.form;
  return !!form && Object.prototype.hasOwnProperty.call(snapshots, form) && shape({ appearance: kind("light", "dark", "system"), form: kind(form), draft: snapshots[form] })(v) &&
    // A total serialized bound prevents a legal array of maximum strings exhausting the bridge.
    JSON.stringify(v).length <= 4_000_000 && (form !== "process" || (v as { draft: ProcessDraftSnapshot }).draft.rows.length === (v as { draft: ProcessDraftSnapshot }).draft.steps.length);
}
export function isEditorFormsCommand(v: unknown): v is EditorFormsCommand {
  const form = (v as EditorFormsCommand | null)?.form;
  return !!form && Object.prototype.hasOwnProperty.call(commands, form) && shape({ form: kind(form), intent: shape({ draftId: string, draftRevision: index, document, command: commands[form] }) })(v);
}
export const isEditorFormsPresentation = (v: unknown): v is EditorFormsPresentation => shape({ ownerId: editorFormsUUID, revision: v => index(v) && v > 0, draftId: string, active: bool, sheet: v => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 10000 })(v);
export const isEditorFormsRequest = (v: unknown): v is EditorFormsRequest => shape({ ownerId: editorFormsUUID, requestId: editorFormsUUID, command: isEditorFormsCommand })(v);
export const isEditorFormsResult = (v: unknown): v is EditorFormsResult => shape({ status: kind("applied", "unchanged", "cancelled", "invalid", "stale", "failed"), state: isEditorFormsState, error: nullable(string) })(v);
export const editorFormIdentity = (s: { form: EditorForm; draft: DraftMeta }) => JSON.stringify([s.form, s.draft.draftId, s.draft.document?.documentId]);
