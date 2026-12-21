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

import type { DiagramContextValue } from "../context/DiagramContext";
import type { DocumentVersion } from "./document";
import { walkElements } from "../utils/elementTree";

/** Private synchronous dependency port. Models never appear in published DTOs. */
export type DraftDependencies = Pick<DiagramContextValue,
  "getCurrentModel" | "getDocumentState" | "isDocumentCurrent" | "addElement" |
  "updateElementById" | "moveElement" | "unlinkElement" | "addConnectionAutoVars" |
  "removeConnections" | "updateProcess" | "removeProcess">;
export interface DraftMeta {
  schemaVersion: 1;
  draftId: string;
  draftRevision: number;
  document: DocumentVersion | null;
  open: boolean;
  stale: boolean;
}
export interface DraftIntent<C> {
  draftId: string;
  draftRevision: number;
  document: DocumentVersion | null;
  command: C;
}
export type DraftStatus = "applied" | "unchanged" | "cancelled" | "invalid" | "stale";
export interface DraftOutcome<S> { status: DraftStatus; state: S }
export interface DraftController<S extends DraftMeta, C> {
  getSnapshot(): S;
  subscribe(listener: () => void): () => void;
  intent(command: C): DraftIntent<C>;
  dispatch(intent: DraftIntent<C>): DraftOutcome<S>;
  refresh(): void;
  dispose(): void;
}
export const version = (deps: DraftDependencies): DocumentVersion | null => {
  const state = deps.getDocumentState();
  return state ? { documentId: state.documentId, revision: state.revision } : null;
};
export const sameVersion = (a: DocumentVersion | null, b: DocumentVersion | null) =>
  a === null ? b === null : b !== null && a.documentId === b.documentId && a.revision === b.revision;
export const current = (deps: DraftDependencies, expected: DocumentVersion | null) =>
  expected === null ? deps.getDocumentState() === null : deps.isDocumentCurrent(expected);
export const elements = (deps: DraftDependencies) => walkElements(deps.getCurrentModel()?.disciplines ?? []);
export const resolveElement = (deps: DraftDependencies, id: string) => {
  const matches = elements(deps).filter(row => row.el.id === id);
  return matches.length === 1 ? matches[0] : null;
};
export function exact(value: unknown, fields: Record<string, (value: unknown) => boolean>): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return Object.keys(record).length === Object.keys(fields).length && Object.entries(fields).every(([key, check]) => Object.prototype.hasOwnProperty.call(record, key) && check(record[key]));
}
export const string = (value: unknown): value is string => typeof value === "string" && value.length <= 10000;
export const index = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
export const bool = (value: unknown): value is boolean => typeof value === "boolean";
export const kind = (...values: string[]) => (value: unknown) => typeof value === "string" && values.includes(value);
function frozen<T>(value: T): T {
  if (value && typeof value === "object") {
    Object.values(value).forEach(frozen);
    Object.freeze(value);
  }
  return value;
}
let serial = 0;
export const initialMeta = (): DraftMeta => ({ schemaVersion: 1, draftId: "", draftRevision: 0, document: null, open: false, stale: false });

/** JSON copies here are DTO copies only; never serialize/normalize an N2 model. */
export function draftSession<S extends DraftMeta, C>(
  initial: S, deps: DraftDependencies, derive: (state: S) => void,
  validate: (command: unknown) => boolean,
  apply: (state: S, command: C) => { status: DraftStatus; live?: boolean },
  applyLocal?: (state: S, command: C) => { status: DraftStatus } | null,
) {
  let state = frozen(initial);
  let disposed = false;
  const listeners = new Set<() => void>();
  const clone = () => JSON.parse(JSON.stringify(state)) as S;
  const publish = (next: S) => {
    derive(next);
    if (JSON.stringify(next) === JSON.stringify(state)) return;
    next.draftRevision = state.draftRevision + 1;
    state = frozen(next);
    listeners.forEach(listener => listener());
  };
  const refresh = () => {
    if (disposed || !state.open || current(deps, state.document)) return;
    const next = clone();
    next.stale = true;
    if (version(deps)?.documentId !== state.document?.documentId) next.open = false;
    publish(next);
  };
  const api: DraftController<S, C> = {
    getSnapshot: () => state,
    subscribe: listener => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    intent: command => ({ draftId: state.draftId, draftRevision: state.draftRevision, document: state.document, command }),
    dispatch: intent => {
      const result = (status: DraftStatus) => ({ status, state });
      if (disposed || !exact(intent, { draftId: string, draftRevision: index, document: value => value === null || exact(value, { documentId: string, revision: index }), command: validate })) return result("invalid");
      if (!state.open || intent.draftId !== state.draftId || intent.draftRevision !== state.draftRevision || !sameVersion(intent.document, state.document)) return result("stale");
      // Cancel closes a stale session too; it never restores a captured document.
      if ((intent.command as { kind: string }).kind === "cancel") {
        const next = clone(); next.open = false; publish(next); return result("cancelled");
      }
      // Local dismissal still validates the presented session, but needs no live target.
      const next = clone();
      const local = applyLocal?.(next, intent.command);
      if (local) {
        next.stale ||= !current(deps, state.document);
        publish(next); return result(local.status);
      }
      if (state.stale || !current(deps, state.document)) { refresh(); return result("stale"); }
      const outcome = apply(next, intent.command);
      if (outcome.live) next.document = version(deps);
      publish(next);
      return result(outcome.status);
    },
    refresh,
    dispose: () => { disposed = true; listeners.clear(); },
  };
  return { ...api, begin: (next: S) => {
    if (disposed) return false;
    next.document = version(deps); next.open = true; next.stale = false;
    next.draftId = `draft-${++serial}`;
    publish(next); return true;
  } };
}
