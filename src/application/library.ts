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

import { templateCatalog, groupCatalog } from "./catalog";
import type { TemplateDTO, GroupDTO, CatalogSnapshot, TemplateCatalogDTO, LibrarySource } from "./catalog";
import type { NavigationLocation, NavigationService } from "./navigation";
import { BUILTIN_ELEMENT_TYPES } from "../utils/builtinTemplates";
import { hasFileStorage } from "../utils/desktop";
import { isDuplicateGroupName } from "../utils/savedGroups";
import { EMPTY_TEMPLATE_VALUES, isDuplicateTemplateName, mergeTemplateValues, sameTemplateValues, validateTemplateValues } from "./templateValues";
import type { TemplateEditValues, TemplateFormValues } from "./templateValues";
import { createLibraryMutations, defaultLibraryStorage, libraryMutations, libraryTargetRevision } from "./libraryMutations";
import type { LibraryCatalogs, LibraryMutations, LibraryMutation, LibraryTarget, LibraryWriteOutcome } from "./libraryMutations";
export { createLibraryMutations, libraryMutations, libraryTargetRevision } from "./libraryMutations";
export type { LibraryMutation, LibraryTarget, LibraryWriteOutcome } from "./libraryMutations";

export type LibraryTypeFilter = "all" | (typeof BUILTIN_ELEMENT_TYPES)[number];
export type LibrarySection = "types" | "groups";
export type LibrarySelection = { kind: LibrarySource; id: string } | { kind: "new" } | null;
export type GroupValues = { name: string; description: string };
export interface LibraryDraft<T> {
  readonly id: string;
  readonly revision: number;
  readonly targetRevision: string | null;
  readonly values: T;
  readonly baseline: T;
  readonly dirty: boolean;
  readonly errors: string[];
  readonly duplicateName: boolean;
}
export type LibraryTransition =
  | { kind: "section"; section: LibrarySection }
  | { kind: "selectType"; target: LibraryTarget }
  | { kind: "selectGroup"; target: LibraryTarget }
  | { kind: "newType" }
  | { kind: "closeType" }
  | { kind: "closeGroup" };
export interface LibraryDecision {
  readonly id: string;
  readonly kind: "discard" | "delete";
  readonly section: LibrarySection;
  readonly name: string;
  readonly draftId: string | null;
  readonly draftRevision: number | null;
  readonly intent: LibraryTransition | { kind: "routeExit" } | LibraryMutation;
}
export interface LibrarySnapshot {
  readonly revision: number;
  /** Changes synchronously for relevant draft/selection edits, independent of render. */
  readonly intentRevision: number;
  readonly section: LibrarySection;
  readonly writable: boolean;
  readonly typeFilter: LibraryTypeFilter;
  readonly typeSearch: string;
  readonly groupSearch: string;
  readonly types: CatalogSnapshot<TemplateCatalogDTO>;
  readonly groups: CatalogSnapshot<{ groups: GroupDTO[]; diagnostics: string[] }>;
  readonly visibleTypes: TemplateCatalogDTO["library"];
  readonly visibleGroups: GroupDTO[];
  readonly selection: LibrarySelection;
  readonly groupSelection: string | null;
  /** Last selected content stays available for recovering dirty drafts after catalog removal. */
  readonly selectedGroup: GroupDTO | null;
  readonly typeDraft: LibraryDraft<TemplateFormValues> | null;
  readonly groupDraft: LibraryDraft<GroupValues> | null;
  readonly pendingOperations: readonly { id: string; section: LibrarySection; draftId: string | null; kind: LibraryMutation["kind"] }[];
  readonly decision: LibraryDecision | null;
  readonly error: string | null;
  readonly lastWrite: LibraryWriteOutcome | null;
  readonly canSaveType: boolean;
  readonly canSaveGroup: boolean;
}
export type LibraryCommand =
  | { kind: "transition"; expectedRevision: number; intent: LibraryTransition }
  /** Fields of the form the values do not carry keep what the draft holds. */
  | { kind: "editType"; draftId: string; expectedRevision: number; values: TemplateEditValues }
  | { kind: "editGroup"; draftId: string; expectedRevision: number; values: GroupValues }
  | { kind: "filterTypes"; filter: LibraryTypeFilter; search: string }
  | { kind: "searchGroups"; search: string }
  | { kind: "revert" | "save" | "delete" | "duplicate"; section: LibrarySection; draftId: string; expectedRevision: number }
  | { kind: "resolveDecision"; decisionId: string; approve: boolean };
export type LibraryCommandOutcome =
  | { status: "applied" | "blocked" | "stale" | "invalid" | "cancelled" | "decision" }
  | LibraryWriteOutcome;

const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
function freeze<T>(value: T): T {
  if (value && typeof value === "object") {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
}
const emptyType = (): TemplateFormValues => copy(EMPTY_TEMPLATE_VALUES);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const typeValues = (t: TemplateDTO): TemplateFormValues => mergeTemplateValues(EMPTY_TEMPLATE_VALUES, t);

/** Plain TS authority. connect() belongs to the root adapter, never a detail pane. */
export function createLibraryService(deps: {
  catalogs?: LibraryCatalogs;
  mutations?: LibraryMutations;
  writable?: () => boolean;
  navigation?: NavigationService;
} = {}) {
  const catalogs = deps.catalogs ?? { templateCatalog, groupCatalog };
  const writable = deps.writable ?? hasFileStorage;
  const mutations = deps.mutations ?? (deps.catalogs || deps.writable
    ? createLibraryMutations({ catalogs, writable, storage: defaultLibraryStorage }) : libraryMutations);
  let section: LibrarySection = "types";
  let selection: LibrarySelection = null;
  let groupSelection: string | null = null;
  let selectedGroup: GroupDTO | null = null;
  let typeDraft: LibraryDraft<TemplateFormValues> | null = null;
  let groupDraft: LibraryDraft<GroupValues> | null = null;
  let typeFilter: LibraryTypeFilter = "all";
  let typeSearch = "", groupSearch = "";
  let revision = 0, intentRevision = 0, sequence = 0, lifetime = 0;
  let connected = false;
  let decision: LibraryDecision | null = null;
  let decisionOwner: { revision: number; current: () => boolean; settle?: (approved: boolean) => void; visit?: NavigationLocation } | null = null;
  let operations: LibrarySnapshot["pendingOperations"][number][] = [];
  let error: string | null = null;
  let lastWrite: LibraryWriteOutcome | null = null;
  const listeners = new Set<() => void>();
  const id = () => `library-${++sequence}`;
  const draft = <T,>(values: T, targetRevision: string | null): LibraryDraft<T> => ({ id: id(), revision: 0, targetRevision, values: copy(values), baseline: copy(values), dirty: false, duplicateName: false, errors: [] });
  const activeDraft = () => section === "types" ? typeDraft : groupDraft;
  const typeTarget = (): LibraryTarget | null => selection && selection.kind !== "new" && typeDraft?.targetRevision
    ? { source: selection.kind, id: selection.id, revision: typeDraft.targetRevision } : null;
  const groupTarget = (): LibraryTarget | null => groupSelection && groupDraft?.targetRevision
    ? { source: "saved", id: groupSelection, revision: groupDraft.targetRevision } : null;
  const blocked = () => operations.length > 0 || decision !== null || !!deps.navigation?.getSnapshot().busy;
  const build = (): LibrarySnapshot => {
    const types = catalogs.templateCatalog.getDTOSnapshot();
    const groups = catalogs.groupCatalog.getDTOSnapshot();
    if (typeDraft) {
      const names = types.data.savedTemplates.filter((t) => selection?.kind !== "saved" || t.id !== selection.id).map((t) => t.name.trim());
      typeDraft = { ...typeDraft, dirty: !sameTemplateValues(typeDraft.values, typeDraft.baseline), duplicateName: isDuplicateTemplateName(typeDraft.values.name, names), errors: validateTemplateValues(typeDraft.values, names) };
    }
    if (groupDraft) {
      const duplicateName = isDuplicateGroupName(groupDraft.values.name, groups.data.groups, groupSelection ?? undefined);
      groupDraft = { ...groupDraft, dirty: !same(groupDraft.values, groupDraft.baseline), duplicateName, errors: !groupDraft.values.name.trim() ? ["Name is required"] : duplicateName ? ["Another group already goes by that name"] : [] };
    }
    const typeExists = selection?.kind === "new" || types.data.library.some((e) => e.source === selection?.kind && e.template.id === (selection && "id" in selection ? selection.id : null));
    return freeze(copy({ revision: ++revision, intentRevision, section, writable: writable(), typeFilter, typeSearch, groupSearch, types, groups,
      visibleTypes: types.data.library.filter(({ template: t }) => (typeFilter === "all" || t.type === typeFilter) && t.name.toLowerCase().includes(typeSearch.trim().toLowerCase())),
      visibleGroups: groups.data.groups.filter((g) => `${g.name}\n${g.description}`.toLowerCase().includes(groupSearch.trim().toLowerCase())),
      selection, groupSelection, selectedGroup: groups.data.groups.find((g) => g.id === groupSelection) ?? selectedGroup, typeDraft, groupDraft, pendingOperations: operations, decision, error, lastWrite,
      canSaveType: writable() && !blocked() && types.status === "ready" && typeExists && selection?.kind !== "builtin" && !!typeDraft?.dirty && !typeDraft.errors.length,
      canSaveGroup: writable() && !blocked() && groups.status === "ready" && groups.data.groups.some((g) => g.id === groupSelection) && !!groupDraft?.dirty && !groupDraft.errors.length,
    }));
  };
  let snapshot = build();
  const publish = () => { snapshot = build(); listeners.forEach((listener) => listener()); };
  const touch = () => { ++intentRevision; error = null; };
  const discard = () => {
    if (section === "types" && typeDraft) typeDraft = { ...typeDraft, revision: typeDraft.revision + 1, values: copy(typeDraft.baseline) };
    if (section === "groups" && groupDraft) groupDraft = { ...groupDraft, revision: groupDraft.revision + 1, values: copy(groupDraft.baseline) };
  };
  const validTransition = (intent: LibraryTransition): boolean => {
    if (intent.kind === "selectType") return catalogs.templateCatalog.getSnapshot().status === "ready" && catalogs.templateCatalog.getDTOSnapshot().data.library.some((e) => e.source === intent.target.source && e.template.id === intent.target.id && libraryTargetRevision(e.template) === intent.target.revision);
    if (intent.kind === "selectGroup") return intent.target.source === "saved" && catalogs.groupCatalog.getSnapshot().status === "ready" && catalogs.groupCatalog.getDTOSnapshot().data.groups.some((g) => g.id === intent.target.id && libraryTargetRevision(g) === intent.target.revision);
    return intent.kind !== "newType" || writable();
  };
  const transition = (intent: LibraryTransition): LibraryCommandOutcome => {
    if (!validTransition(intent)) return { status: "stale" };
    switch (intent.kind) {
      case "section": section = intent.section; break;
      case "newType": selection = { kind: "new" }; typeDraft = draft(emptyType(), null); break;
      case "closeType": selection = null; typeDraft = null; break;
      case "closeGroup": groupSelection = null; selectedGroup = null; groupDraft = null; break;
      case "selectType": {
        const entry = catalogs.templateCatalog.getDTOSnapshot().data.library.find((e) => e.source === intent.target.source && e.template.id === intent.target.id)!;
        selection = { kind: entry.source, id: entry.template.id }; typeDraft = draft(typeValues(entry.template), intent.target.revision); break;
      }
      case "selectGroup": {
        const group = catalogs.groupCatalog.getDTOSnapshot().data.groups.find((g) => g.id === intent.target.id)!;
        groupSelection = group.id; selectedGroup = copy(group); groupDraft = draft({ name: group.name, description: group.description }, intent.target.revision); break;
      }
    }
    touch(); publish(); return { status: "applied" };
  };
  const ask = (kind: LibraryDecision["kind"], intent: LibraryDecision["intent"], current: () => boolean = () => true, settle?: (approved: boolean) => void) => {
    const d = activeDraft();
    decision = { id: id(), kind, section, name: d?.baseline.name ?? "", draftId: d?.id ?? null, draftRevision: d?.revision ?? null, intent };
    decisionOwner = { revision: intentRevision, current, settle, visit: intent.kind === "routeExit" ? deps.navigation?.getSnapshot() : undefined };
    publish();
    return { status: "decision" } as const;
  };
  const run = async (command: LibraryMutation, which: LibrarySection): Promise<LibraryWriteOutcome> => {
    const captured = which === "types" ? typeDraft : groupDraft;
    const capturedLifetime = lifetime;
    const operation = { id: id(), section: which, draftId: captured?.id ?? null, kind: command.kind };
    operations = [...operations, operation]; error = null; publish();
    const owns = () => lifetime === capturedLifetime && (which === "types" ? typeDraft : groupDraft)?.id === captured?.id;
    const outcome = await mutations.execute(command, () => owns() && (which === "types" ? typeDraft : groupDraft)?.revision === captured?.revision);
    operations = operations.filter((op) => op.id !== operation.id);
    // Ownership, not unchanged draft revision, controls failure reporting (review P2).
    if (owns()) {
      lastWrite = outcome;
      if (outcome.status === "written" || outcome.status === "written-refresh-failed") {
        if (command.kind === "deleteType") { selection = null; typeDraft = null; touch(); }
        else if (command.kind === "deleteGroup") { groupSelection = null; selectedGroup = null; groupDraft = null; touch(); }
        else if (outcome.entity && captured) {
          const sameRevision = (which === "types" ? typeDraft : groupDraft)?.revision === captured.revision;
          if (which === "types") {
            const values = typeValues(outcome.entity as TemplateDTO);
            // Bind new identity only for the exact captured draft; retain newer New edits.
            if (command.kind === "saveType" || sameRevision) {
              selection = { kind: "saved", id: outcome.entity.id };
              typeDraft = command.kind === "saveType"
                ? { ...typeDraft!, revision: typeDraft!.revision + 1, baseline: values, values: sameRevision ? values : typeDraft!.values, targetRevision: libraryTargetRevision(outcome.entity) }
                : draft(values, libraryTargetRevision(outcome.entity));
              touch();
            }
          } else {
            const entity = outcome.entity as GroupDTO;
            selectedGroup = copy(entity);
            const values = { name: entity.name, description: entity.description };
            groupDraft = { ...groupDraft!, revision: groupDraft!.revision + 1, baseline: values, values: sameRevision ? values : groupDraft!.values, targetRevision: libraryTargetRevision(entity) };
            touch();
          }
        }
        error = outcome.status === "written-refresh-failed" ? `Changes were written, but the library could not refresh: ${outcome.error}` : null;
      } else error = outcome.status === "persistence-failed"
        ? `Could not ${command.kind.startsWith("delete") ? "remove" : "write"} the ${which === "types" ? "type" : "group"} ${command.kind.startsWith("delete") ? "from" : "to"} your library. ${outcome.error}` : outcome.error;
    }
    publish(); return outcome;
  };
  const service = {
    getSnapshot: () => snapshot,
    /** Detached JSON, including draft/operation/decision identity; never class instances or closures. */
    getDTOSnapshot: () => copy(snapshot),
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    async load() { await Promise.all([catalogs.templateCatalog.load(), catalogs.groupCatalog.load()]); },
    /** Root lifetime adapter. Cleanup cancels decisions and suppresses late operation UI. */
    connect() {
      if (connected) throw new Error("Library service already connected");
      connected = true; ++lifetime;
      let ownsConnection = true;
      const catalogChanged = () => {
        const types = catalogs.templateCatalog.getDTOSnapshot();
        const groups = catalogs.groupCatalog.getDTOSnapshot();
        // A dirty orphan remains recoverable; its mutation will reject the missing target.
        if (!operations.length) {
          if (selection && selection.kind !== "new" && types.status === "ready") {
            const entry = types.data.library.find((e) => e.source === selection?.kind && e.template.id === (selection && "id" in selection ? selection.id : null));
            if (!entry && !typeDraft?.dirty) { selection = null; typeDraft = null; touch(); }
          }
          if (groupSelection && groups.status === "ready" && !groups.data.groups.some((g) => g.id === groupSelection) && !groupDraft?.dirty) { groupSelection = null; selectedGroup = null; groupDraft = null; touch(); }
        }
        publish();
      };
      const cleanup = [catalogs.templateCatalog.subscribe(catalogChanged), catalogs.groupCatalog.subscribe(catalogChanged)];
      let visited = deps.navigation?.getSnapshot().route === "/library";
      const navigationChanged = () => {
        const location = deps.navigation!.getSnapshot();
        const owner = decisionOwner, visit = owner?.visit;
        const left = visited && location.route !== "/library";
        visited = location.route === "/library";
        // Only actual visit changes cancel a route question; busy publications are not exits.
        if (visit && (location.key !== visit.key || location.route !== visit.route || location.settingsOrigin !== visit.settingsOrigin)) {
          // Release ownership before publication: a subscriber may create a newer decision.
          decision = null; decisionOwner = null;
          owner.settle?.(false);
        }
        // Each visit to the Library starts on its list, as it does where the screen
        // holds this state itself and is unmounted on the way out. Unsaved edits are
        // the exception: a guarded exit has already discarded them, so any that are
        // still here left by raw history, and they wait for the next visit.
        if (left && !operations.length && !decision && !typeDraft?.dirty && !groupDraft?.dirty) {
          section = "types"; selection = null; typeDraft = null;
          groupSelection = null; selectedGroup = null; groupDraft = null;
          typeFilter = "all"; typeSearch = ""; groupSearch = "";
          touch();
        }
        publish();
      };
      if (deps.navigation) cleanup.push(deps.navigation.subscribe(navigationChanged), deps.navigation.registerGuard("library", {
        revision: () => intentRevision,
        blocked: () => deps.navigation!.getSnapshot().route === "/library" && (operations.length > 0 || decision !== null),
        decide: ({ from, isCurrent }) => {
          if (from !== "/library" || !activeDraft()?.dirty) return true;
          return new Promise<boolean>((settle) => { ask("discard", { kind: "routeExit" }, isCurrent, settle); });
        },
      }));
      catalogChanged();
      return () => {
        if (!ownsConnection) return;
        ownsConnection = false; connected = false; ++lifetime; ++intentRevision;
        cleanup.forEach((fn) => fn());
        const owner = decisionOwner; decision = null; decisionOwner = null;
        owner?.settle?.(false); publish();
      };
    },
    command(command: LibraryCommand): LibraryCommandOutcome | Promise<LibraryCommandOutcome> {
      if (!connected) return { status: "blocked" };
      if (command.kind === "resolveDecision") {
        if (!decision || decision.id !== command.decisionId) return { status: "stale" };
        const captured = decision, owner = decisionOwner!;
        const current = owner.revision === intentRevision && owner.current();
        decision = null; decisionOwner = null;
        if (!command.approve || !current) { owner.settle?.(false); publish(); return { status: current ? "cancelled" : "stale" }; }
        if (captured.intent.kind === "routeExit") {
          // Do not advance guard revision before NavigationService commits its captured decision.
          discard(); error = null; publish(); owner.settle?.(true); return { status: "applied" };
        }
        if (captured.kind === "delete") return run(captured.intent as LibraryMutation, captured.section);
        if (!validTransition(captured.intent as LibraryTransition)) { publish(); return { status: "stale" }; }
        discard(); return transition(captured.intent as LibraryTransition);
      }
      if (command.kind === "filterTypes") { typeFilter = command.filter; typeSearch = command.search; publish(); return { status: "applied" }; }
      if (command.kind === "searchGroups") { groupSearch = command.search; publish(); return { status: "applied" }; }
      if (command.kind === "transition") {
        if (command.expectedRevision !== intentRevision) return { status: "stale" };
        if (blocked()) return { status: "blocked" };
        if (!validTransition(command.intent)) return { status: "stale" };
        return activeDraft()?.dirty ? ask("discard", command.intent) : transition(command.intent);
      }
      const which = command.kind === "editType" ? "types" : command.kind === "editGroup" ? "groups" : command.section;
      const d = which === "types" ? typeDraft : groupDraft;
      if (which !== section || !d || d.id !== command.draftId || d.revision !== command.expectedRevision) return { status: "stale" };
      if (command.kind === "editType" || command.kind === "editGroup") {
        if (!writable() || which === "types" && selection?.kind === "builtin") return { status: "invalid" };
        // Editing is allowed during I/O and decisions; synchronous revision invalidates old intents.
        if (command.kind === "editType") typeDraft = { ...typeDraft!, values: mergeTemplateValues(typeDraft!.values, copy(command.values)), revision: d.revision + 1 };
        else groupDraft = { ...groupDraft!, values: copy(command.values), revision: d.revision + 1 };
        touch(); publish(); return { status: "applied" };
      }
      if (blocked()) return { status: "blocked" };
      if (command.kind === "revert") { discard(); touch(); publish(); return { status: "applied" }; }
      if (!writable()) return { status: "invalid" };
      const target = which === "types" ? typeTarget() : groupTarget();
      if (command.kind === "save") {
        if (which === "types") {
          if (!snapshot.canSaveType) return { status: "invalid" };
          return run(target ? { kind: "saveType", target, values: typeDraft!.values } : { kind: "createType", values: typeDraft!.values }, which);
        }
        if (!snapshot.canSaveGroup || !target) return { status: "invalid" };
        return run({ kind: "saveGroup", target, values: groupDraft!.values }, which);
      }
      if (!target) return { status: "invalid" };
      if (command.kind === "duplicate") {
        if (which !== "types") return { status: "invalid" };
        return d.dirty ? { status: "blocked" } : run({ kind: "duplicateType", target }, which);
      }
      if (target.source !== "saved") return { status: "invalid" };
      return ask("delete", { kind: which === "types" ? "deleteType" : "deleteGroup", target });
    },
  };
  return service;
}
export type LibraryService = ReturnType<typeof createLibraryService>;
