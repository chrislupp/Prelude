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

import { connectionError } from "../utils/configuredElements";
import { isDriverLike } from "../utils/elementTree";
import { draftSession, initialMeta, resolveElement, exact, string, kind } from "./editorDraft";
import type { DraftController, DraftDependencies, DraftMeta } from "./editorDraft";
import type { DraftItem } from "./elementDraft";
export interface PairConnection { outputName: string; inputName: string }
export type ConnectionSide = "out" | "in";
export const DRIVER_PORT = "\u0000driver";
export interface ConnectionPort { name: string; undeclared: boolean; wireCount: number; armed: boolean }
export interface ConnectionDraftSnapshot extends DraftMeta {
  source: (DraftItem & { type: string }) | null;
  target: (DraftItem & { type: string }) | null;
  driverSide: ConnectionSide | null;
  outputs: ConnectionPort[]; inputs: ConnectionPort[];
  connections: PairConnection[];
  selected: { side: ConnectionSide; name: string } | null;
  fieldErrors: Partial<Record<"document" | "target" | "port", string>>;
}
export type ConnectionDraftCommand =
  | { kind: "selectPort"; side: ConnectionSide; name: string }
  | { kind: "removePair"; outputName: string; inputName: string }
  | { kind: "escape" | "cancel" };
export interface ConnectionDraftController extends DraftController<ConnectionDraftSnapshot, ConnectionDraftCommand> {
  begin(sourceId: string, targetId: string): boolean;
}
export const isConnectionDraftCommand = (c: unknown) => {
  const k = (c as { kind?: string } | null)?.kind;
  if (k === "cancel" || k === "escape") return exact(c, { kind: kind(k) });
  if (k === "selectPort") return exact(c, { kind: kind(k), side: kind("out", "in"), name: string });
  return k === "removePair" && exact(c, { kind: kind(k), outputName: string, inputName: string });
};
const empty = (): ConnectionDraftSnapshot => ({ ...initialMeta(), source: null, target: null, driverSide: null, outputs: [], inputs: [], connections: [], selected: null, fieldErrors: {} });
export function createConnectionDraft(deps: DraftDependencies): ConnectionDraftController {
  const derive = (s: ConnectionDraftSnapshot) => {
    const source = s.source && resolveElement(deps, s.source.id)?.el;
    const target = s.target && resolveElement(deps, s.target.id)?.el;
    if (s.stale) s.fieldErrors = { document: "The document changed. Close and reopen this connection editor." };
    if (!source || !target) { if (s.open) s.fieldErrors.target = "The connection endpoints are unavailable"; return; }
    s.source = { id: source.id, name: source.name, type: source.type };
    s.target = { id: target.id, name: target.name, type: target.type };
    s.driverSide = isDriverLike(source) === isDriverLike(target) ? null : isDriverLike(source) ? "out" : "in";
    s.connections = source.conn.filter(c => c.targetElementId === target.id).map(c => ({ outputName: c.outputName, inputName: c.inputName }));
    const ports = (side: ConnectionSide, declared: string[]) => s.driverSide === side ? [] :
      [...new Set([...declared, ...s.connections.map(c => side === "out" ? c.outputName : c.inputName)])].map(name => ({
        name, undeclared: !declared.includes(name),
        wireCount: s.connections.filter(c => (side === "out" ? c.outputName : c.inputName) === name).length,
        armed: s.selected?.side === side && s.selected.name === name,
      }));
    s.outputs = ports("out", source.outputs); s.inputs = ports("in", target.inputs);
  };
  const session = draftSession<ConnectionDraftSnapshot, ConnectionDraftCommand>(empty(), deps, derive, isConnectionDraftCommand, (s, c) => {
    if (!s.source || !s.target || !resolveElement(deps, s.source.id) || !resolveElement(deps, s.target.id)) return { status: "stale" };
    delete s.fieldErrors.port;
    const add = (output: string, input: string) => {
      const source = resolveElement(deps, s.source!.id)!.el;
      const target = resolveElement(deps, s.target!.id)!.el;
      const error = connectionError(source, target, output, input);
      if (error) { s.fieldErrors.port = error; return { status: "invalid" } as const; }
      deps.addConnectionAutoVars(source.id, target.id, output, input);
      return { status: "applied", live: true } as const;
    };
    const remove = (pairs: PairConnection[]) => deps.removeConnections(s.source!.id, pairs.map(p => ({ ...p, targetId: s.target!.id })));
    switch (c.kind) {
      case "removePair": {
        const matches = s.connections.filter(p => p.outputName === c.outputName && p.inputName === c.inputName);
        if (!matches.length) return { status: "unchanged" };
        remove(matches); return { status: "applied", live: true };
      }
      case "selectPort": {
        const ports = c.side === "out" ? s.outputs : s.inputs;
        if (!ports.some(p => p.name === c.name)) return { status: "invalid" };
        if (s.driverSide) {
          const pairs = s.connections.filter(p => (s.driverSide === "out" ? p.inputName : p.outputName) === c.name);
          if (pairs.length) remove(pairs);
          else return add(c.name, c.name);
          return { status: "applied", live: true };
        }
        if (!s.selected || s.selected.side === c.side) {
          s.selected = s.selected?.name === c.name && s.selected.side === c.side ? null : { side: c.side, name: c.name };
          return { status: "applied" };
        }
        const out = c.side === "out" ? c.name : s.selected.name;
        const inp = c.side === "in" ? c.name : s.selected.name;
        const pairs = s.connections.filter(p => p.outputName === out && p.inputName === inp);
        if (pairs.length) remove(pairs);
        else return add(out, inp);
        return { status: "applied", live: true };
      }
    }
    return { status: "invalid" };
  }, (s, c) => {
    if (c.kind !== "escape") return null;
    if (s.selected) {
      s.selected = null;
      // Derivation cannot rebuild ports once an endpoint has been removed.
      [...s.outputs, ...s.inputs].forEach(port => { port.armed = false; });
    } else s.open = false;
    return { status: s.open ? "applied" : "cancelled" };
  });
  return { ...session, begin: (sourceId, targetId) => {
    const source = resolveElement(deps, sourceId)?.el, target = resolveElement(deps, targetId)?.el;
    if (!source || !target || source === target) return false;
    const s = empty(); s.source = { id: source.id, name: source.name, type: source.type }; s.target = { id: target.id, name: target.name, type: target.type };
    return session.begin(s);
  } };
}
