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

import { isProcessStep, memberSteps, mergeRepeats } from "../utils/processSteps";
import { draftSession, initialMeta, elements, resolveElement, exact, string, kind, index, bool, current } from "./editorDraft";
import type { DraftController, DraftDependencies, DraftMeta } from "./editorDraft";
import type { DocumentVersion } from "./document";
import type { DraftItem } from "./elementDraft";
export interface ProcessTarget { document: DocumentVersion; index: number }
export interface ProcessStepDTO {
  id: string;
  issue: "empty" | "missing" | "container" | "adjacent-repeat" | null;
  container: (DraftItem & { type: string; memberCount: number }) | null;
}
export interface ProcessDraftSnapshot extends DraftMeta {
  /** Opaque identity for this process at this exact document version. Never submit an array index. */
  processId: string | null;
  steps: string[]; arrow: boolean;
  choices: DraftItem[]; rows: ProcessStepDTO[];
  fieldErrors: Partial<Record<"steps" | "document", string>>;
  canCommit: boolean;
}
export type ProcessDraftCommand =
  | { kind: "setStep"; occurrence: number; elementId: string }
  | { kind: "moveStep"; occurrence: number; to: number }
  | { kind: "removeStep" | "expandStep"; occurrence: number }
  | { kind: "setArrow"; value: boolean }
  | { kind: "addStep" | "commit" | "delete" | "cancel" };
export interface ProcessDraftController extends DraftController<ProcessDraftSnapshot, ProcessDraftCommand> {
  begin(target: ProcessTarget): boolean;
}
const empty = (): ProcessDraftSnapshot => ({ ...initialMeta(), processId: null, steps: ["", ""], arrow: true, choices: [], rows: [], fieldErrors: {}, canCommit: false });
export const isProcessDraftCommand = (c: unknown) => {
  const k = (c as { kind?: string } | null)?.kind;
  if (["addStep", "commit", "delete", "cancel"].includes(k ?? "")) return exact(c, { kind: kind(k!) });
  if (k === "moveStep") return exact(c, { kind: kind(k), occurrence: index, to: index });
  if (k === "setArrow") return exact(c, { kind: kind(k), value: bool });
  if (k === "setStep") return exact(c, { kind: kind(k), occurrence: index, elementId: string });
  return (k === "removeStep" || k === "expandStep") && exact(c, { kind: kind(k), occurrence: index });
};
export function createProcessDraft(deps: DraftDependencies): ProcessDraftController {
  let targetIndex = -1;
  const derive = (s: ProcessDraftSnapshot) => {
    s.choices = elements(deps).filter(r => isProcessStep(r.el) && resolveElement(deps, r.el.id)).map(r => ({ id: r.el.id, name: r.el.name }));
    s.rows = s.steps.map((id, i) => {
      const el = resolveElement(deps, id)?.el;
      const container = el && !isProcessStep(el) ? { id: el.id, name: el.name, type: el.type, memberCount: memberSteps(el).length } : null;
      return { id, container, issue: !id ? "empty" : !el ? "missing" : container ? "container" : i > 0 && s.steps[i - 1] === id ? "adjacent-repeat" : null };
    });
    s.fieldErrors = {};
    if (s.steps.length < 2) s.fieldErrors.steps = "A process needs at least two steps";
    else if (s.rows.some(r => r.issue)) s.fieldErrors.steps = "Choose an available element for every step; adjacent repeats are not a sequence";
    if (s.stale) s.fieldErrors.document = "The document changed. Close and reopen this process.";
    s.canCommit = s.open && !s.stale && Object.keys(s.fieldErrors).length === 0;
  };
  const session = draftSession<ProcessDraftSnapshot, ProcessDraftCommand>(empty(), deps, derive, isProcessDraftCommand, (s, c) => {
    switch (c.kind) {
      case "setArrow": s.arrow = c.value; break;
      case "addStep": s.steps.push(""); break;
      case "setStep":
        if (c.occurrence >= s.steps.length || (c.elementId !== "" && !s.choices.some(e => e.id === c.elementId))) return { status: "invalid" };
        s.steps[c.occurrence] = c.elementId; break;
      case "moveStep":
        if (c.occurrence >= s.steps.length || c.to >= s.steps.length) return { status: "invalid" };
        s.steps.splice(c.to, 0, s.steps.splice(c.occurrence, 1)[0]); break;
      case "removeStep":
        if (s.steps.length <= 2 || c.occurrence >= s.steps.length) return { status: "invalid" };
        s.steps.splice(c.occurrence, 1); break;
      case "expandStep": {
        const row = s.rows[c.occurrence]; const el = row?.container && resolveElement(deps, row.id)?.el;
        if (!el) return { status: "invalid" };
        s.steps = mergeRepeats([...s.steps.slice(0, c.occurrence), ...memberSteps(el), ...s.steps.slice(c.occurrence + 1)]); break;
      }
      case "commit": case "delete":
        derive(s);
        if (!deps.getCurrentModel()?.processes[targetIndex]) return { status: "stale" };
        if (c.kind === "commit") {
          if (!s.canCommit) return { status: "invalid" };
          deps.updateProcess(targetIndex, [...s.steps], s.arrow);
        } else deps.removeProcess(targetIndex);
        s.open = false; return { status: "applied", live: true };
    }
    return { status: "applied" };
  });
  return { ...session, begin: target => {
    if (!exact(target, { document: v => exact(v, { documentId: string, revision: index }), index }) || !current(deps, target.document)) return false;
    const process = deps.getCurrentModel()?.processes[target.index]; if (!process) return false;
    targetIndex = target.index;
    const s = empty(); s.steps = [...process.steps]; s.arrow = process.arrow !== false;
    s.processId = `${target.document.documentId}:${target.document.revision}:process:${target.index}`;
    return session.begin(s);
  } };
}
