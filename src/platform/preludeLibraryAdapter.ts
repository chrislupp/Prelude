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

import { libraryTargetRevision } from "../application/library";
import type { LibraryService, LibraryTarget, LibraryCommand } from "../application/library";
import type { NavigationService } from "../application/navigation";
import type { GroupDTO } from "../application/catalog";
import { wireTemplateValues } from "../application/templateValues";
import type { NativeLibraryCommand, NativeLibraryState, NativeLibraryResult, NativeLibraryGroupRow, LibraryKind } from "./preludeLibraryContract";
import { isNativeLibraryCommand } from "./preludeLibraryContract";

export interface LibraryPreviewPresentation { appearance: NativeLibraryState["appearance"]; key: string }
export function createNativeLibraryAdapter(deps: {
  library: LibraryService; navigation: NavigationService;
  presentation: LibraryPreviewPresentation;
  preview(group: GroupDTO): Promise<string | null>;
}) {
  const { library, navigation } = deps;
  let disposed = false, presentation = deps.presentation;
  let targets = new Map<string, { target: LibraryTarget; entity?: GroupDTO; identity: string; previewKey: string }>();
  const listeners = new Set<() => void>();
  let state: NativeLibraryState;
  const result = (status: NativeLibraryResult["status"], error: string | null = null): NativeLibraryResult => ({ status, error, preview: null });
  function build() {
    const s = library.getSnapshot(), n = navigation.getSnapshot();
    const next = new Map<string, typeof targets extends Map<string, infer T> ? T : never>();
    const rows = new Map<string, string>();
    const token = (target: LibraryTarget, entity?: GroupDTO) => {
      const identity = JSON.stringify([target, entity ? presentation.key : ""]);
      const previous = [...targets].find(([, value]) => value.identity === identity);
      const rowId = previous?.[0] ?? crypto.randomUUID();
      next.set(rowId, previous?.[1] ?? { target, entity, identity, previewKey: crypto.randomUUID() });
      rows.set(`${entity ? "group" : target.source}:${target.id}`, rowId);
      return rowId;
    };
    const types = s.types.data.library.map(e => ({ rowId: token({ source: e.source, id: e.template.id, revision: libraryTargetRevision(e.template) }), source: e.source, name: e.template.name, type: e.template.type as LibraryKind, inputCount: e.template.inputs.length, outputCount: e.template.outputs.length }));
    const groupRow = (g: GroupDTO): NativeLibraryGroupRow => {
      const rowId = rows.get(`group:${g.id}`) ?? token({ source: "saved", id: g.id, revision: libraryTargetRevision(g) }, g);
      return { rowId, name: g.name, description: g.description, elementCount: g.elementCount, connectionCount: g.json.connections?.length ?? 0, previewKey: next.get(rowId)!.previewKey };
    };
    const groups = s.groups.data.groups.map(groupRow);
    const selectedGroup = s.selectedGroup ? groupRow(s.selectedGroup) : null;
    const members: NativeLibraryState["members"] = [];
    const walk = (ds: GroupDTO["json"]["disciplines"], depth: number) => ds.forEach(d => { members.push({ name: d.name, type: d.type ?? "explicit", depth }); if (d.disciplines) walk(d.disciplines, depth + 1); });
    if (s.selectedGroup) walk(s.selectedGroup.json.disciplines, 0);
    const available = !s.pendingOperations.length && !s.decision && !n.busy;
    // The wire shape predates type provenance and versions: a draft goes out as its
    // name, kind and ports only. Native screens neither show nor edit the rest.
    state = {
      appearance: presentation.appearance, revision: s.revision, intentRevision: s.intentRevision, section: s.section, writable: s.writable, busy: !available,
      typeFilter: s.typeFilter, typeSearch: s.typeSearch, groupSearch: s.groupSearch, typeStatus: s.types.status, groupStatus: s.groups.status,
      messages: [...new Set([s.error, s.types.error, s.groups.error, ...s.groups.data.diagnostics].filter((m): m is string => !!m))],
      types: types.filter(t => s.visibleTypes.some(e => rows.get(`${e.source}:${e.template.id}`) === t.rowId)),
      groups: groups.filter(g => s.visibleGroups.some(e => rows.get(`group:${e.id}`) === g.rowId)),
      selectedType: s.selection && "id" in s.selection ? rows.get(`${s.selection.kind}:${s.selection.id}`) ?? null : null,
      selectedGroup,
      typeDraft: s.typeDraft ? { id: s.typeDraft.id, revision: s.typeDraft.revision, values: { ...wireTemplateValues(s.typeDraft.values), type: s.typeDraft.values.type as LibraryKind }, dirty: s.typeDraft.dirty, errors: [...s.typeDraft.errors], editable: s.writable && s.selection?.kind !== "builtin", canSave: s.canSaveType, canDelete: s.writable && available && s.selection?.kind === "saved", canDuplicate: s.writable && available && s.selection?.kind !== "new" && !s.typeDraft.dirty } : null,
      groupDraft: s.groupDraft ? { id: s.groupDraft.id, revision: s.groupDraft.revision, values: { ...s.groupDraft.values }, dirty: s.groupDraft.dirty, errors: [...s.groupDraft.errors], editable: s.writable, canSave: s.canSaveGroup, canDelete: s.writable && available, canDuplicate: false } : null,
      members, decision: s.decision ? { id: s.decision.id, kind: s.decision.kind, name: s.decision.name, section: s.decision.section } : null,
    };
    targets = next;
  }
  build();
  function changed() { if (!disposed) { build(); listeners.forEach(fn => fn()); } }
  const off = [library.subscribe(changed), navigation.subscribe(changed)];
  return {
    getSnapshot: () => state,
    subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    setPresentation(next: LibraryPreviewPresentation) { presentation = next; changed(); },
    dispose() { disposed = true; off.forEach(fn => fn()); listeners.clear(); targets.clear(); },
    async dispatch(raw: NativeLibraryCommand): Promise<NativeLibraryResult> {
      if (disposed || navigation.getSnapshot().route !== "/library") return result("stale");
      if (!isNativeLibraryCommand(raw)) return result("invalid");
      const c = raw;
      if (c.kind === "back") return result(await navigation.request({ kind: "back" }));
      if (c.kind === "preview") {
        const entry = targets.get(c.rowId);
        if (!entry?.entity || entry.previewKey !== c.key) return result("stale");
        try {
          const png = await deps.preview(entry.entity);
          if (disposed || navigation.getSnapshot().route !== "/library" || targets.get(c.rowId)?.previewKey !== c.key) return result("stale");
          return { status: "preview", error: png ? null : "Preview unavailable", preview: { rowId: c.rowId, key: c.key, png } };
        } catch (e) {
          if (disposed || navigation.getSnapshot().route !== "/library" || targets.get(c.rowId)?.previewKey !== c.key) return result("stale");
          return { status: "preview", error: String(e), preview: { rowId: c.rowId, key: c.key, png: null } };
        }
      }
      let command: LibraryCommand;
      if (c.kind === "section") command = { kind: "transition", expectedRevision: c.expectedRevision, intent: { kind: "section", section: c.section } };
      else if (c.kind === "selectType" || c.kind === "selectGroup") {
        const entry = targets.get(c.rowId);
        if (!entry || !!entry.entity !== (c.kind === "selectGroup")) return result("stale");
        command = { kind: "transition", expectedRevision: c.expectedRevision, intent: { kind: c.kind, target: entry.target } };
      } else if (c.kind === "newType" || c.kind === "closeType" || c.kind === "closeGroup") command = { kind: "transition", expectedRevision: c.expectedRevision, intent: { kind: c.kind } };
      // An editType carries the four fields the native form knows; the service lays
      // them over the draft, so the origin, authors, license and versions it holds stay.
      else command = c as LibraryCommand;
      const outcome = await library.command(command);
      return result(outcome.status, "error" in outcome ? outcome.error : null);
    },
  };
}
