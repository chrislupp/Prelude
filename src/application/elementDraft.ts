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

import type { N2Template } from "mdo-n2";
import { affectedConnections, managesInterface, overridesOf } from "../utils/configuredElements";
import { compatibleChoices, optionField, resolveConfiguration } from "../utils/configuration";
import type { Choices } from "../utils/configuration";
import { slugify } from "../utils/elementNaming";
import { CONTAINER_TYPES, walkElements } from "../utils/elementTree";
import { definitionFor, versionOf } from "../utils/templateMetadata";
import { elementVersion } from "../utils/elementVersion";
import { draftSession, initialMeta, elements, resolveElement, exact, string, kind, bool } from "./editorDraft";
import type { DraftController, DraftDependencies, DraftMeta } from "./editorDraft";

export const ELEMENT_TYPES = [
  { value: "explicit", label: "Explicit Discipline" }, { value: "implicit", label: "Implicit Discipline" },
  { value: "solver", label: "Solver" }, { value: "driver", label: "Driver" },
  { value: "datablock", label: "Datablock" }, { value: "group", label: "Group" }, { value: "partition", label: "Partition" },
] as const;
export type ElementKind = typeof ELEMENT_TYPES[number]["value"];
export interface DraftItem { id: string; name: string }
export interface ElementDraftSnapshot extends DraftMeta {
  mode: "add" | "edit";
  elementId: string | null;
  /** `version` is the version of its type a linked element chose; "" follows the type's default. */
  values: { name: string; id: string; type: string; inputs: string[]; outputs: string[]; parentId: string | null; version: string; choices?: Choices };
  configuration?: { fields: ReturnType<typeof optionField>[]; error: string; warning: string; shapes: Record<string, number[]> };
  idManuallyEdited: boolean;
  inputText: string; outputText: string; memberToAdd: string;
  linkedType: DraftItem | null;
  legalKinds: ElementKind[];
  parents: DraftItem[]; members: DraftItem[]; addableMembers: DraftItem[];
  supportsIO: boolean; isContainer: boolean;
  fieldErrors: Partial<Record<"name" | "id" | "type" | "parentId" | "document", string>>;
  canCommit: boolean;
}
export type ElementDraftCommand =
  | { kind: "setName" | "setId" | "setInputText" | "setOutputText" | "setMemberToAdd"; value: string }
  | { kind: "setKind"; value: ElementKind }
  | { kind: "setOption"; name: string; value: string }
  | { kind: "setVersion"; value: string }
  | { kind: "setParent"; parentId: string | null }
  | { kind: "addPort" | "removePort"; side: "input" | "output"; name: string }
  | { kind: "moveMember"; memberId: string; intoContainer: boolean }
  | { kind: "unlink" | "commit" | "cancel" };
export type ElementDraftTarget = { elementId: string } | { index?: number; parentId?: string | null; template?: N2Template; id?: string; version?: string };
export interface ElementDraftController extends DraftController<ElementDraftSnapshot, ElementDraftCommand> {
  begin(target: ElementDraftTarget): boolean;
  hasChanges(): boolean;
}
export const isElementDraftCommand = (command: unknown) => {
  const k = (command as { kind?: string } | null)?.kind;
  if (["unlink", "commit", "cancel"].includes(k ?? "")) return exact(command, { kind: kind(k!) });
  if (["setName", "setId", "setInputText", "setOutputText", "setMemberToAdd", "setVersion"].includes(k ?? "")) return exact(command, { kind: kind(k!), value: string });
  if (k === "setOption") return exact(command, { kind: kind(k), name: string, value: string });
  if (k === "setKind") return exact(command, { kind: kind(k), value: kind(...ELEMENT_TYPES.map(t => t.value)) });
  if (k === "setParent") return exact(command, { kind: kind(k), parentId: v => v === null || string(v) });
  if (k === "addPort" || k === "removePort") return exact(command, { kind: kind(k), side: kind("input", "output"), name: string });
  return k === "moveMember" && exact(command, { kind: kind(k), memberId: string, intoContainer: bool });
};
const empty = (): ElementDraftSnapshot => ({ ...initialMeta(), mode: "add", elementId: null,
  values: { name: "", id: "", type: "explicit", inputs: [], outputs: [], parentId: null, version: "" },
  idManuallyEdited: false, inputText: "", outputText: "", memberToAdd: "", linkedType: null,
  legalKinds: [], parents: [], members: [], addableMembers: [], supportsIO: true, isContainer: false, fieldErrors: {}, canCommit: false,
});
const uniqueId = (base: string, ids: string[]) => {
  let result = base; let n = 2;
  while (ids.includes(result)) result = `${base}_${n++}`;
  return result;
};
function withPort(names: string[], pending: string) {
  const name = pending.trim();
  return name && !names.includes(name) ? [...names, name] : [...names];
}

export function createElementDraft(deps: DraftDependencies): ElementDraftController {
  let baseline = "";
  // Keep unfinished edits when previewing another version and switching back.
  // Only the selected version's choices are committed.
  const versionChoices = new Map<string, Choices>();
  let pending: N2Template | undefined;
  let insertion: { index?: number; parentId?: string | null } = {};
  const derive = (s: ElementDraftSnapshot) => {
    const rows = elements(deps);
    const self = s.elementId ? resolveElement(deps, s.elementId)?.el : null;
    const excluded = new Set(self ? [self.id, ...walkElements(self.children).map(r => r.el.id)] : []);
    s.parents = rows.filter(r => CONTAINER_TYPES.has(r.el.type) && !excluded.has(r.el.id) && resolveElement(deps, r.el.id)).map(r => ({ id: r.el.id, name: r.el.name }));
    s.members = self?.children.map(el => ({ id: el.id, name: el.name })) ?? [];
    // Follow only unambiguous current parents; malformed duplicate IDs cannot make a loop.
    const ancestors = new Set<string>();
    let parent = s.elementId ? resolveElement(deps, s.elementId)?.parentId : null;
    while (parent && !ancestors.has(parent)) { ancestors.add(parent); parent = resolveElement(deps, parent)?.parentId; }
    s.addableMembers = rows.filter(r => !excluded.has(r.el.id) && !ancestors.has(r.el.id) && resolveElement(deps, r.el.id)).map(r => ({ id: r.el.id, name: r.el.name }));
    s.isContainer = !!self && CONTAINER_TYPES.has(self.type);
    s.legalKinds = ELEMENT_TYPES.map(t => t.value).filter(t => (!self?.children.length || CONTAINER_TYPES.has(t)) && (!self?.templateId || t === self.type));
    s.supportsIO = !CONTAINER_TYPES.has(s.values.type);
    const data = deps.getCurrentModel();
    const template = s.mode === "add" ? pending : data?.templates.find(t => t.id === self?.templateId);
    s.linkedType = template ? { id: template.id, name: template.name }
      : self?.templateId ? { id: self.templateId, name: self.templateId } : null;
    if (template && managesInterface(template)) {
      const definition = definitionFor(template, s.values.version);
      const chosen = s.values.choices ??= {};
      const result = resolveConfiguration(definition, chosen);
      s.values.inputs = result.inputs;
      s.values.outputs = result.outputs;
      const affected = self && data && !result.errors.length ? affectedConnections(data, new Map([[self.id, result]])) : [];
      s.configuration = {
        fields: definition.configuration?.options.map(o => optionField(o, chosen, result)) ?? [],
        shapes: result.shapes,
        error: result.errors.join(" "),
        warning: affected.length ? "Saving will pause " + affected.join(", ") + "." : "",
      };
    } else {
      delete s.configuration;
      delete s.values.choices;
    }
    const errors: ElementDraftSnapshot["fieldErrors"] = {};
    if (!s.values.name.trim()) errors.name = "Enter an element name";
    if (!s.values.id.trim()) errors.id = "Enter an element ID";
    else if (rows.some(r => r.el.id === s.values.id.trim() && r.el !== self)) errors.id = "An element with this ID already exists";
    if (!s.legalKinds.includes(s.values.type as ElementKind)) errors.type = "A populated container must remain a group or partition";
    if (s.values.parentId !== null && !s.parents.some(p => p.id === s.values.parentId)) errors.parentId = "Choose an available parent container";
    if (s.stale) errors.document = "The document changed. Close and reopen this form.";
    s.fieldErrors = errors; s.canCommit = !s.configuration?.error && s.open && !s.stale && Object.keys(errors).length === 0;
  };
  const session = draftSession<ElementDraftSnapshot, ElementDraftCommand>(empty(), deps, derive, isElementDraftCommand, (s, c) => {
    const v = s.values;
    switch (c.kind) {
      case "setOption":
        if (!v.choices || !s.configuration?.fields.some(f => f.name === c.name)) return { status: "invalid" };
        if (c.value === "") delete v.choices[c.name];
        else v.choices[c.name] = c.value;
        break;
      case "setName": v.name = c.value; if (!s.idManuallyEdited) v.id = uniqueId(slugify(c.value), elements(deps).map(r => r.el.id)); break;
      case "setId": v.id = c.value; s.idManuallyEdited = true; break;
      case "setKind": if (s.linkedType || !s.legalKinds.includes(c.value)) return { status: "invalid" }; v.type = c.value; break;
      case "setParent": if (c.parentId !== null && !s.parents.some(p => p.id === c.parentId)) return { status: "invalid" }; v.parentId = c.parentId; break;
      // Only a linked element has a type, so only it has a version to choose.
      case "setVersion": {
        if (!s.linkedType) return { status: "invalid" };
        const template = s.mode === "add" ? pending : deps.getCurrentModel()?.templates.find(t => t.id === s.linkedType?.id);
        if (template && v.choices) {
          const from = versionOf(template, v.version);
          const to = versionOf(template, c.value);
          if (from !== to) {
            versionChoices.set(from, v.choices);
            v.choices = versionChoices.get(to) ?? compatibleChoices(v.choices,
              definitionFor(template, from).configuration, definitionFor(template, to).configuration);
          }
        }
        v.version = c.value;
        break;
      }
      case "setInputText": if (s.linkedType || !s.supportsIO) return { status: "invalid" }; s.inputText = c.value; break;
      case "setOutputText": if (s.linkedType || !s.supportsIO) return { status: "invalid" }; s.outputText = c.value; break;
      case "setMemberToAdd": s.memberToAdd = c.value; break;
      case "addPort": case "removePort": {
        if (s.linkedType || !s.supportsIO) return { status: "invalid" };
        const key = c.side === "input" ? "inputs" : "outputs";
        const name = c.name.trim();
        v[key] = c.kind === "removePort" ? v[key].filter(p => p !== c.name) : withPort(v[key], name);
        if (c.kind === "addPort") { if (c.side === "input") s.inputText = ""; else s.outputText = ""; }
        break;
      }
      case "unlink":
        if (!s.elementId || !s.linkedType || !resolveElement(deps, s.elementId)) return { status: "invalid" };
        const current = resolveElement(deps, s.elementId)!.el;
        v.inputs = [...current.inputs]; v.outputs = [...current.outputs];
        deps.unlinkElement(s.elementId); return { status: "applied", live: true };
      case "moveMember": {
        if (!s.isContainer || !s.elementId || !resolveElement(deps, c.memberId)) return { status: "invalid" };
        const allowed = c.intoContainer ? s.addableMembers : s.members;
        if (!allowed.some(m => m.id === c.memberId)) return { status: "invalid" };
        const parent = resolveElement(deps, s.elementId)!.parentId;
        if (!c.intoContainer && parent && !resolveElement(deps, parent)) return { status: "invalid" };
        deps.moveElement(c.memberId, c.intoContainer ? s.elementId : parent);
        s.memberToAdd = ""; return { status: "applied", live: true };
      }
      case "commit": {
        derive(s); if (!s.canCommit) return { status: "invalid" };
        // A final typed name belongs to the element even without a separate + click.
        const inputs = s.supportsIO ? withPort(v.inputs, s.inputText) : [];
        const outputs = s.supportsIO ? withPort(v.outputs, s.outputText) : [];
        if (s.mode === "edit") {
          const self = s.elementId && resolveElement(deps, s.elementId);
          if (!self) return { status: "stale" };
          const changedPorts = !s.configuration && (JSON.stringify(v.inputs) !== JSON.stringify(self.el.inputs)
            || JSON.stringify(v.outputs) !== JSON.stringify(self.el.outputs));
          if (self.el.templateId && (v.type !== self.el.type || changedPorts)) return { status: "invalid" };
          // An unlinked element has no type, so no version of one.
          deps.updateElementById(self.el.id, v.name.trim(), v.id.trim(), v.type, inputs, outputs, v.parentId, s.linkedType ? v.version : "", v.choices);
          s.elementId = v.id.trim();
        } else {
          const index = v.parentId === (insertion.parentId ?? null) ? insertion.index : undefined;
          if (pending) deps.addElement(v.name.trim(), v.id.trim(), v.type, index, inputs, outputs, pending, v.parentId ?? undefined, v.version, v.choices);
          else deps.addElement(v.name.trim(), v.id.trim(), v.type, index, inputs, outputs, undefined, v.parentId ?? undefined);
          s.elementId = v.id.trim();
        }
        s.open = false; return { status: "applied", live: true };
      }
    }
    return { status: "applied" };
  });
  const hasChanges = () => {
    const s = session.getSnapshot();
    return s.open && (JSON.stringify(s.values) !== baseline || !!s.inputText.trim() || !!s.outputText.trim());
  };
  return { ...session, hasChanges, begin: target => {
    const s = empty();
    if ("elementId" in target) {
      const row = resolveElement(deps, target.elementId); if (!row) return false;
      const el = row.el; s.mode = "edit"; s.elementId = el.id; s.idManuallyEdited = true;
      s.values = { name: el.name, id: el.id, type: el.type, inputs: [...el.inputs], outputs: [...el.outputs], parentId: row.parentId, version: elementVersion(el) };
      if (managesInterface(deps.getCurrentModel()?.templates.find(t => t.id === el.templateId))) s.values.choices = overridesOf(el);
    } else {
      if (target.index !== undefined && (!Number.isSafeInteger(target.index) || target.index < 0)) return false;
      if (target.parentId && !CONTAINER_TYPES.has(resolveElement(deps, target.parentId)?.el.type ?? "")) return false;
      pending = undefined;
      if (target.template && target.id) {
        pending = target.template;
        s.values = { ...s.values, name: pending.name, type: pending.type, id: target.id, version: target.version ?? "", choices: {} };
        s.idManuallyEdited = true;
        derive(s);
      }
      insertion = { ...target }; s.values.parentId = target.parentId ?? null;
    }
    versionChoices.clear();
    baseline = JSON.stringify(s.values);
    return session.begin(s);
  } };
}
