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

import { describe, expect, it, vi } from "vitest";
import { N2Template } from "mdo-n2";
import { createLibraryCatalogs } from "./catalog";
import { createLibraryService, createLibraryMutations, libraryTargetRevision } from "./library";
import type { LibraryService, LibraryTransition, LibrarySection, LibraryTarget, LibraryCommand } from "./library";
import type { TemplateValues } from "./templateValues";
import type { SavedGroup } from "../utils/savedGroups";
import { slugTemplateId } from "../utils/templateNaming";
import contract from "../../docs/plans/fixtures/native-library.json";
import { createNavigationService } from "./navigation";

const type = (id: string, name: string) => new N2Template(id, name, "explicit");
const values = (name: string): TemplateValues => ({ name, type: "explicit", inputs: ["x"], outputs: [] });
const group = (id: string, name: string): SavedGroup => {
  const json: SavedGroup["json"] = { prelude: { kind: "group", version: 1 }, disciplines: [{ id, name, type: "group" }] };
  return { id, name, description: "", elementCount: 1, json, content: JSON.stringify(json) };
};
function deferred<T = void>() {
  let resolve!: (value: T) => void, reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
async function fixture() {
  let types = [type("a", "Alpha"), type("b", "Beta")];
  let groups = [group("g", "Group"), group("h", "Other")];
  let failTypes = false, failGroups = false, writable = true;
  const catalogs = createLibraryCatalogs({
    templates: async () => { if (failTypes) throw Error("type read denied"); return types; },
    groups: async () => { if (failGroups) throw Error("group read denied"); return groups; },
    builtins: [type("builtin", "Built in")],
  });
  const storage = {
    saveTemplate: vi.fn(async (t: N2Template) => { types = [...types.filter(old => old.id !== t.id), t]; }),
    createSavedGroup: vi.fn(async (json: SavedGroup["json"], name: string, description: string, existing: readonly SavedGroup[]) => { const g = { ...group(slugTemplateId(name, existing.map(g => g.id)), name), json, description }; groups = [...groups, g]; return g; }),
    createSavedTemplate: vi.fn(async (v: TemplateValues, existing: readonly N2Template[]) => {
      const t = type(slugTemplateId(v.name, existing.map((t) => t.id)), v.name);
      t.type = v.type; t.inputs = [...v.inputs]; t.outputs = [...v.outputs]; types = [...types, t]; return t;
    }),
    updateSavedTemplate: vi.fn(async (t: N2Template) => { types = types.map((old) => old.id === t.id ? t : old); }),
    deleteSavedTemplate: vi.fn(async (id: string) => { types = types.filter((t) => t.id !== id); }),
    updateSavedGroupMeta: vi.fn(async (g: SavedGroup, name: string, description: string) => {
      const next = { ...g, name, description }; groups = groups.map((old) => old.id === g.id ? next : old); return next;
    }),
    deleteSavedGroup: vi.fn(async (id: string) => { groups = groups.filter((g) => g.id !== id); }),
  };
  const mutations = createLibraryMutations({ catalogs, storage, writable: () => writable });
  const commit = vi.fn();
  const navigation = createNavigationService({ route: "/library", settingsOrigin: null, key: "library" }, commit);
  const service = createLibraryService({ catalogs, mutations, writable: () => writable, navigation });
  const disconnect = service.connect();
  await service.load();
  const target = (section: LibrarySection, id: string): LibraryTarget => {
    const entry = section === "types" ? catalogs.templateCatalog.getDTOSnapshot().data.library.find((e) => e.template.id === id) : null;
    const entity = entry?.template ?? catalogs.groupCatalog.getDTOSnapshot().data.groups.find((g) => g.id === id)!;
    return { id, source: entry?.source ?? "saved", revision: libraryTargetRevision(entity) };
  };
  return { service, mutations, catalogs, storage, navigation, commit, disconnect, target,
    setTypes: (next: N2Template[]) => { types = next; }, setGroups: (next: SavedGroup[]) => { groups = next; },
    failTypes: () => { failTypes = true; }, failGroups: () => { failGroups = true; }, readOnly: () => { writable = false; },
  };
}
const transition = (s: LibraryService, intent: LibraryTransition) => s.command({ kind: "transition", expectedRevision: s.getSnapshot().intentRevision, intent });
function edit(s: LibraryService, section: LibrarySection, name: string) {
  const d = section === "types" ? s.getSnapshot().typeDraft! : s.getSnapshot().groupDraft!;
  return section === "types"
    ? s.command({ kind: "editType", draftId: d.id, expectedRevision: d.revision, values: { ...s.getSnapshot().typeDraft!.values, name } })
    : s.command({ kind: "editGroup", draftId: d.id, expectedRevision: d.revision, values: { ...s.getSnapshot().groupDraft!.values, name } });
}
function action(s: LibraryService, section: LibrarySection, kind: "save" | "delete" | "duplicate" | "revert") {
  const d = section === "types" ? s.getSnapshot().typeDraft! : s.getSnapshot().groupDraft!;
  return s.command({ kind, section, draftId: d.id, expectedRevision: d.revision });
}
const answer = (s: LibraryService, approve: boolean) => s.command({ kind: "resolveDecision", decisionId: s.getSnapshot().decision!.id, approve });

async function open(f: Awaited<ReturnType<typeof fixture>>, section: LibrarySection) {
  transition(f.service, { kind: "section", section });
  transition(f.service, { kind: section === "types" ? "selectType" : "selectGroup", target: f.target(section, section === "types" ? "a" : "g") });
}

describe("Library mutation boundary", () => {
  it("checks duplicate names against storage at execution, including competing serialized creates", async () => {
    const f = await fixture();
    f.setTypes([type("external", "External")]);
    expect(await f.mutations.execute({ kind: "createType", values: values(" external ") })).toMatchObject({ status: "invalid" });
    const gate = deferred();
    const write = f.storage.createSavedTemplate.getMockImplementation()!;
    f.storage.createSavedTemplate.mockImplementationOnce(async (...args) => { await gate.promise; return write(...args); });
    const first = f.mutations.execute({ kind: "createType", values: values("Competing") });
    const second = f.mutations.execute({ kind: "createType", values: values("COMPETING") });
    await vi.waitFor(() => expect(f.storage.createSavedTemplate).toHaveBeenCalledOnce());
    gate.resolve();
    expect(await first).toMatchObject({ status: "written" });
    expect(await second).toMatchObject({ status: "invalid" });
    expect(f.storage.createSavedTemplate).toHaveBeenCalledOnce();
    f.disconnect();
  });

  it("serializes type writes, their refresh, and group writes in the same boundary", async () => {
    const f = await fixture(); const gate = deferred();
    f.storage.updateSavedTemplate.mockImplementationOnce(async () => { await gate.promise; });
    const first = f.mutations.execute({ kind: "saveType", target: f.target("types", "a"), values: values("Changed") });
    const second = f.mutations.execute({ kind: "saveGroup", target: f.target("groups", "g"), values: { name: "Changed group", description: "" } });
    await vi.waitFor(() => expect(f.storage.updateSavedTemplate).toHaveBeenCalledOnce());
    expect(f.storage.updateSavedGroupMeta).not.toHaveBeenCalled();
    gate.resolve(); await first; await second;
    expect(f.storage.updateSavedGroupMeta).toHaveBeenCalledOnce(); f.disconnect();
  });

  it("re-resolves target IDs and rejects changed revisions, built-ins, unsafe IDs, and missing capability", async () => {
    const f = await fixture(); const target = f.target("types", "a");
    f.setTypes([type("b", "Beta"), type("a", "Changed externally")]);
    expect(await f.mutations.execute({ kind: "saveType", target, values: values("New") })).toMatchObject({ status: "stale" });
    expect(await f.mutations.execute({ kind: "deleteType", target: f.target("types", "builtin") })).toMatchObject({ status: "invalid" });
    expect(await f.mutations.execute({ kind: "deleteType", target: { ...target, id: "../bad" } })).toMatchObject({ status: "invalid" });
    f.readOnly();
    expect(await f.mutations.execute({ kind: "createType", values: values("No") })).toMatchObject({ status: "unsupported" });
    expect(f.storage.updateSavedTemplate).not.toHaveBeenCalled(); f.disconnect();
  });

  it("retains last good catalogs and refuses writes when a preflight read fails", async () => {
    const f = await fixture(); f.failTypes();
    expect(await f.mutations.execute({ kind: "createType", values: values("No") })).toMatchObject({ status: "catalog-error" });
    expect(f.service.getSnapshot().types).toMatchObject({ status: "error", error: "type read denied" });
    expect(f.service.getSnapshot().visibleTypes).toHaveLength(3);
    expect(f.storage.createSavedTemplate).not.toHaveBeenCalled(); f.disconnect();
  });
});

describe("Library controller", () => {
  it("executes the frozen JSON type/group command fixtures", async () => {
    const typeFixture = await fixture();
    for (const command of contract.typeFlow) expect(await typeFixture.service.command(command as LibraryCommand)).toMatchObject({ status: command.kind === "save" ? "written" : "applied" });
    expect(typeFixture.service.getSnapshot()).toMatchObject({ selection: { kind: "saved", id: "a" }, typeDraft: { values: { name: "Renamed" }, dirty: false } });
    typeFixture.disconnect();
    const groupFixture = await fixture();
    for (const command of contract.groupFlow) {
      const result = await groupFixture.service.command(command as LibraryCommand);
      expect(result.status).toBe(command.kind === "resolveDecision" ? "cancelled" : command.kind === "transition" && command.intent?.kind === "closeGroup" ? "decision" : "applied");
    }
    expect(groupFixture.service.getSnapshot()).toMatchObject({ groupSelection: "g", groupDraft: { values: { name: "Group renamed" }, dirty: true } });
    groupFixture.disconnect();
  });

  it("rejects commands after teardown and keeps a later connection owned", async () => {
    const f = await fixture(); f.disconnect();
    expect(transition(f.service, { kind: "newType" })).toEqual({ status: "blocked" });
    const reconnect = f.service.connect(); f.disconnect();
    expect(transition(f.service, { kind: "newType" })).toEqual({ status: "applied" });
    reconnect();
  });

  it("publishes stable deeply frozen state and detached plain JSON, with shared filters", async () => {
    const f = await fixture(); const initial = f.service.getSnapshot();
    expect(f.service.getSnapshot()).toBe(initial);
    expect(Object.isFrozen(initial.types.data.library[0]!.template.inputs)).toBe(true);
    const dto = f.service.getDTOSnapshot(); dto.types.data.library[0]!.template.name = "tampered";
    expect(f.service.getSnapshot()).toBe(initial);
    f.service.command({ kind: "filterTypes", filter: "explicit", search: "beta" });
    expect(f.service.getSnapshot().visibleTypes.map((e) => e.template.name)).toEqual(["Beta"]);
    expect(JSON.parse(JSON.stringify(f.service.getDTOSnapshot()))).toEqual(f.service.getDTOSnapshot()); f.disconnect();
  });

  it("rejects stale catalog selections and stale draft edit intents", async () => {
    const f = await fixture(); const target = f.target("types", "a");
    f.setTypes([type("a", "Updated")]); await f.catalogs.templateCatalog.refresh();
    expect(transition(f.service, { kind: "selectType", target })).toEqual({ status: "stale" });
    await open(f, "types"); const d = f.service.getSnapshot().typeDraft!;
    edit(f.service, "types", "First");
    expect(f.service.command({ kind: "editType", draftId: d.id, expectedRevision: d.revision, values: values("Stale") })).toEqual({ status: "stale" });
    expect(f.service.getSnapshot().typeDraft?.values.name).toBe("First"); f.disconnect();
  });

  it.each(["types", "groups"] as const)("preserves newer %s edits when captured save succeeds", async (section) => {
    const f = await fixture(); await open(f, section); const gate = deferred();
    const write = section === "types" ? f.storage.updateSavedTemplate : f.storage.updateSavedGroupMeta;
    const original = write.getMockImplementation()!;
    // Different storage signatures are deliberately selected by section.
    if (section === "types") f.storage.updateSavedTemplate.mockImplementationOnce(async (...args) => { await gate.promise; return (original as typeof f.storage.updateSavedTemplate)(...args); });
    else f.storage.updateSavedGroupMeta.mockImplementationOnce(async (...args) => { await gate.promise; return (original as typeof f.storage.updateSavedGroupMeta)(...args); });
    edit(f.service, section, "Captured"); const saving = action(f.service, section, "save");
    await vi.waitFor(() => expect(write).toHaveBeenCalledOnce());
    expect(await f.navigation.request({ kind: "back" })).toBe("blocked");
    edit(f.service, section, "Newer"); gate.resolve(); await saving;
    const d = section === "types" ? f.service.getSnapshot().typeDraft : f.service.getSnapshot().groupDraft;
    expect(d).toMatchObject({ values: { name: "Newer" }, baseline: { name: "Captured" }, dirty: true }); f.disconnect();
  });

  it.each(["types", "groups"] as const)("reports deferred %s save rejection after newer same-selection edits (review P2)", async (section) => {
    const f = await fixture(); await open(f, section); const gate = deferred();
    if (section === "types") f.storage.updateSavedTemplate.mockImplementationOnce(() => gate.promise);
    else f.storage.updateSavedGroupMeta.mockImplementationOnce(async () => { await gate.promise; return group("g", "unused"); });
    edit(f.service, section, "Captured"); const saving = action(f.service, section, "save");
    await vi.waitFor(() => expect(section === "types" ? f.storage.updateSavedTemplate : f.storage.updateSavedGroupMeta).toHaveBeenCalledOnce());
    edit(f.service, section, "Newer"); gate.reject(Error("disk full"));
    expect(await saving).toMatchObject({ status: "persistence-failed" });
    expect(f.service.getSnapshot().error).toContain(`Could not write the ${section === "types" ? "type" : "group"}`);
    expect(section === "types" ? f.service.getSnapshot().typeDraft : f.service.getSnapshot().groupDraft).toMatchObject({ values: { name: "Newer" }, dirty: true }); f.disconnect();
  });

  it.each(["types", "groups"] as const)("blocks selection replacement during %s save and suppresses errors after teardown", async (section) => {
    const f = await fixture(); await open(f, section); const gate = deferred();
    if (section === "types") f.storage.updateSavedTemplate.mockImplementationOnce(() => gate.promise);
    else f.storage.updateSavedGroupMeta.mockImplementationOnce(async () => { await gate.promise; return group("g", "unused"); });
    edit(f.service, section, "Captured"); const saving = action(f.service, section, "save");
    await vi.waitFor(() => expect(section === "types" ? f.storage.updateSavedTemplate : f.storage.updateSavedGroupMeta).toHaveBeenCalledOnce());
    expect(transition(f.service, { kind: section === "types" ? "selectType" : "selectGroup", target: f.target(section, section === "types" ? "b" : "h") })).toEqual({ status: "blocked" });
    f.disconnect(); gate.reject(Error("late failure")); await saving;
    expect(f.service.getSnapshot().error).toBeNull();
  });

  it("coordinates group identity/revisions with route and selection discard decisions", async () => {
    const f = await fixture(); await open(f, "groups"); edit(f.service, "groups", "First edit");
    const oldDraft = f.service.getSnapshot().groupDraft!;
    const exit = f.navigation.request({ kind: "back" });
    expect(f.service.getSnapshot().decision).toMatchObject({ draftId: oldDraft.id, draftRevision: oldDraft.revision });
    edit(f.service, "groups", "New dirty revision");
    expect(answer(f.service, true)).toEqual({ status: "stale" }); expect(await exit).toBe("stale");
    expect(f.commit).not.toHaveBeenCalled();
    transition(f.service, { kind: "selectGroup", target: f.target("groups", "h") });
    answer(f.service, false); expect(f.service.getSnapshot().groupDraft?.values.name).toBe("New dirty revision");
    transition(f.service, { kind: "selectGroup", target: f.target("groups", "h") }); answer(f.service, true);
    expect(f.service.getSnapshot().groupSelection).toBe("h");
    expect(f.service.getSnapshot().groupDraft?.id).not.toBe(oldDraft.id);
    edit(f.service, "groups", "Other dirty");
    const nextExit = f.navigation.request({ kind: "back" }); answer(f.service, true);
    expect(await nextExit).toBe("committed"); expect(f.commit).toHaveBeenCalledOnce(); f.disconnect();
  });

  it("restores Save enablement after cancelling a route question", async () => {
    const f = await fixture(); await open(f, "types"); edit(f.service, "types", "Dirty");
    expect(f.service.getSnapshot().canSaveType).toBe(true);
    const exit = f.navigation.request({ kind: "back" }); answer(f.service, false);
    expect(await exit).toBe("cancelled"); expect(f.service.getSnapshot().canSaveType).toBe(true); f.disconnect();
  });

  it.each(["types", "groups"] as const)("settles an invalidated %s route question and guards a same-turn root revisit", async (section) => {
    const f = await fixture(); await open(f, section); edit(f.service, section, "Keep these edits");
    const before = f.service.getSnapshot();
    const exit = f.navigation.request({ kind: "back" });
    const oldDecision = f.service.getSnapshot().decision!;
    f.navigation.observe({ route: "/", settingsOrigin: null, key: "raw-home" });
    expect(f.service.getSnapshot()).toMatchObject({ decision: null, typeDraft: before.typeDraft, groupDraft: before.groupDraft });
    // Return before the invalidated request resumes: its completion must not clear a new question.
    const returning = f.navigation.request({ kind: "route", to: "/library" });
    f.navigation.observe({ route: "/library", settingsOrigin: null, key: "library-revisit" });
    const nextExit = f.navigation.request({ kind: "back" });
    const nextDecision = f.service.getSnapshot().decision!;
    expect(nextDecision).toMatchObject({ intent: { kind: "routeExit" } });
    expect(nextDecision.id).not.toBe(oldDecision.id);
    expect(f.service.command({ kind: "resolveDecision", decisionId: oldDecision.id, approve: true })).toEqual({ status: "stale" });
    expect(await exit).toBe("stale"); expect(await returning).toBe("committed");
    expect(f.service.getSnapshot().decision).toEqual(nextDecision);
    expect(answer(f.service, false)).toEqual({ status: "cancelled" });
    expect(await nextExit).toBe("cancelled");
    expect(f.service.getSnapshot()).toMatchObject({ typeDraft: before.typeDraft, groupDraft: before.groupDraft });
    const finalExit = f.navigation.request({ kind: "back" }); answer(f.service, true);
    expect(await finalExit).toBe("committed");
    expect(f.commit.mock.calls.map(([route]) => route)).toEqual(["/library", "/"]);
    f.disconnect();
  });

  it.each([true, false])("keeps a same-visit route question valid through publications (approve=%s)", async (approve) => {
    const f = await fixture(); await open(f, "types"); edit(f.service, "types", "Dirty");
    const exit = f.navigation.request({ kind: "back" });
    const question = f.service.getSnapshot().decision!;
    expect(f.navigation.getSnapshot().busy).toBe(true);
    f.navigation.observe({ route: "/library", settingsOrigin: null, key: "library" });
    f.service.command({ kind: "filterTypes", filter: "all", search: "Alpha" });
    await f.catalogs.templateCatalog.refresh();
    expect(f.service.getSnapshot().decision).toEqual(question);
    expect(answer(f.service, approve)).toEqual({ status: approve ? "applied" : "cancelled" });
    expect(await exit).toBe(approve ? "committed" : "cancelled");
    expect(f.service.getSnapshot().typeDraft?.dirty).toBe(!approve); f.disconnect();
  });

  it("cancels a route question when its first publication reentrantly changes only the location key", async () => {
    const f = await fixture(); await open(f, "types"); edit(f.service, "types", "Keep me");
    const unsubscribe = f.service.subscribe(() => {
      if (!f.service.getSnapshot().decision) return;
      f.navigation.observe({ route: "/library", settingsOrigin: null, key: "replaced-visit" });
    });
    expect(await f.navigation.request({ kind: "back" })).toBe("stale");
    expect(f.service.getSnapshot()).toMatchObject({ decision: null, canSaveType: true, typeDraft: { values: { name: "Keep me" }, dirty: true } });
    expect(f.commit).not.toHaveBeenCalled(); unsubscribe(); f.disconnect();
  });

  it("retains a newer route decision created reentrantly while publishing an invalidated question", async () => {
    const f = await fixture(); await open(f, "types"); edit(f.service, "types", "Keep me");
    const exit = f.navigation.request({ kind: "back" });
    const oldDecision = f.service.getSnapshot().decision!;
    let nextExit: ReturnType<typeof f.navigation.request> | undefined;
    const unsubscribe = f.service.subscribe(() => {
      if (f.service.getSnapshot().decision || nextExit) return;
      // Unsubscribe before asking so the subscriber only drives this one revisit.
      unsubscribe();
      f.navigation.observe({ route: "/library", settingsOrigin: null, key: "reentrant-library" });
      nextExit = f.navigation.request({ kind: "back" });
    });
    f.navigation.observe({ route: "/", settingsOrigin: null, key: "raw-home" });
    expect(nextExit).toBeDefined();
    const nextDecision = f.service.getSnapshot().decision!;
    expect(nextDecision.id).not.toBe(oldDecision.id);
    expect(await exit).toBe("stale");
    expect(f.service.getSnapshot().decision).toEqual(nextDecision);
    expect(f.service.getSnapshot().typeDraft).toMatchObject({ values: { name: "Keep me" }, dirty: true });
    f.disconnect();
    expect(await nextExit).toBe("stale");
    expect(f.service.getSnapshot().decision).toBeNull();
    expect(f.commit).not.toHaveBeenCalled();
  });

  it("rejects queued save when its draft changes before execution", async () => {
    const f = await fixture(); await open(f, "types"); const gate = deferred();
    const original = f.storage.createSavedTemplate.getMockImplementation()!;
    f.storage.createSavedTemplate.mockImplementationOnce(async (...args) => { await gate.promise; return original(...args); });
    const first = f.mutations.execute({ kind: "createType", values: values("Other writer") });
    await vi.waitFor(() => expect(f.storage.createSavedTemplate).toHaveBeenCalledOnce());
    edit(f.service, "types", "Queued"); const saving = action(f.service, "types", "save");
    edit(f.service, "types", "Newer"); gate.resolve(); await first;
    expect(await saving).toMatchObject({ status: "stale" });
    expect(f.storage.updateSavedTemplate).not.toHaveBeenCalled();
    expect(f.service.getSnapshot().typeDraft?.values.name).toBe("Newer"); f.disconnect();
  });

  it("invalidates old draft commands when duplication changes selected identity", async () => {
    const f = await fixture(); await open(f, "types"); const old = f.service.getSnapshot().typeDraft!;
    expect(await action(f.service, "types", "duplicate")).toMatchObject({ status: "written" });
    expect(f.service.getSnapshot().typeDraft?.id).not.toBe(old.id);
    expect(f.service.command({ kind: "delete", section: "types", draftId: old.id, expectedRevision: old.revision })).toEqual({ status: "stale" });
    expect(f.service.getSnapshot().decision).toBeNull(); f.disconnect();
  });

  it("blocks duplicating a dirty saved type without writing or replacing its draft", async () => {
    const f = await fixture(); await open(f, "types"); edit(f.service, "types", "Unsaved Alpha");
    const before = f.service.getSnapshot();
    expect(await action(f.service, "types", "duplicate")).toEqual({ status: "blocked" });
    expect(f.service.getSnapshot()).toBe(before);
    expect(f.storage.createSavedTemplate).not.toHaveBeenCalled();
    expect(f.storage.updateSavedTemplate).not.toHaveBeenCalled();
    expect(before).toMatchObject({ selection: { kind: "saved", id: "a" }, typeDraft: { values: { name: "Unsaved Alpha" }, baseline: { name: "Alpha" }, dirty: true }, decision: null });
    f.disconnect();
  });

  it.each(["a", "builtin"])("duplicates a clean source (%s) and selects its persisted copy", async (id) => {
    const f = await fixture(); transition(f.service, { kind: "selectType", target: f.target("types", id) });
    const before = f.service.getSnapshot().typeDraft!;
    const name = id === "builtin" ? before.values.name : `${before.values.name} (2)`;
    expect(await action(f.service, "types", "duplicate")).toMatchObject({ status: "written", entity: { name } });
    const after = f.service.getSnapshot();
    expect(after.selection).toMatchObject({ kind: "saved" });
    expect(after.selection).not.toEqual({ kind: "saved", id });
    expect(after.typeDraft).toMatchObject({ values: { ...before.values, name }, dirty: false });
    expect(after.typeDraft?.id).not.toBe(before.id);
    expect(f.storage.createSavedTemplate).toHaveBeenCalledOnce();
    expect(f.storage.updateSavedTemplate).not.toHaveBeenCalled(); f.disconnect();
  });

  it("rechecks the selection target when approving discard and cancels pending decisions on teardown", async () => {
    const f = await fixture(); await open(f, "types"); edit(f.service, "types", "Keep me");
    transition(f.service, { kind: "selectType", target: f.target("types", "b") });
    f.setTypes([type("a", "Alpha")]); await f.catalogs.templateCatalog.refresh();
    expect(answer(f.service, true)).toEqual({ status: "stale" });
    expect(f.service.getSnapshot().typeDraft?.values.name).toBe("Keep me");
    const exit = f.navigation.request({ kind: "back" }); f.disconnect();
    expect(await exit).toBe("stale"); expect(f.commit).not.toHaveBeenCalled();
  });

  it.each(["types", "groups"] as const)("acknowledges written %s data even if refresh fails", async (section) => {
    const f = await fixture(); await open(f, section); edit(f.service, section, "Written");
    if (section === "types") f.storage.updateSavedTemplate.mockImplementationOnce(async () => { f.failTypes(); });
    else f.storage.updateSavedGroupMeta.mockImplementationOnce(async (g, name, description) => { f.failGroups(); return { ...g, name, description }; });
    expect(await action(f.service, section, "save")).toMatchObject({ status: "written-refresh-failed" });
    const state = f.service.getSnapshot();
    expect(state.error).toContain("Changes were written");
    expect(section === "types" ? state.typeDraft : state.groupDraft).toMatchObject({ baseline: { name: "Written" }, dirty: false });
    expect(section === "types" ? state.types : state.groups).toMatchObject({ status: "error" }); f.disconnect();
  });

  it("closes vanished clean selection and retains recoverable orphan edits with Save disabled", async () => {
    const f = await fixture(); await open(f, "types"); f.setTypes([]); await f.catalogs.templateCatalog.refresh();
    expect(f.service.getSnapshot().selection).toBeNull();
    await open(f, "groups"); edit(f.service, "groups", "Recoverable"); f.setGroups([]); await f.catalogs.groupCatalog.refresh();
    expect(f.service.getSnapshot()).toMatchObject({ canSaveGroup: false, groupDraft: { values: { name: "Recoverable" }, dirty: true } }); f.disconnect();
  });

  it("does not retarget a newer New draft after a delayed create", async () => {
    const f = await fixture(); transition(f.service, { kind: "newType" }); edit(f.service, "types", "Captured");
    const gate = deferred(); const original = f.storage.createSavedTemplate.getMockImplementation()!;
    f.storage.createSavedTemplate.mockImplementationOnce(async (...args) => { await gate.promise; return original(...args); });
    const saving = action(f.service, "types", "save"); await vi.waitFor(() => expect(f.storage.createSavedTemplate).toHaveBeenCalledOnce());
    edit(f.service, "types", "Newer"); gate.resolve(); await saving;
    expect(f.service.getSnapshot()).toMatchObject({ selection: { kind: "new" }, typeDraft: { values: { name: "Newer" }, dirty: true }, lastWrite: { status: "written", entity: { name: "Captured" } } }); f.disconnect();
  });

  it("confirms deletion against its captured target and invalidates that decision on edit", async () => {
    const f = await fixture(); await open(f, "groups"); action(f.service, "groups", "delete");
    edit(f.service, "groups", "Newer"); expect(answer(f.service, true)).toEqual({ status: "stale" });
    expect(f.storage.deleteSavedGroup).not.toHaveBeenCalled();
    action(f.service, "groups", "delete"); expect(await answer(f.service, true)).toMatchObject({ status: "written" });
    expect(f.service.getSnapshot().groupSelection).toBeNull(); f.disconnect();
  });
});

describe("diagram-originated library writes", () => {
  it("serializes capture with catalog writes and checks names after the first write", async () => {
    const f = await fixture(), gate = deferred(), original = f.storage.createSavedGroup.getMockImplementation()!;
    f.storage.createSavedGroup.mockImplementationOnce(async (...args) => { await gate.promise; return original(...args); });
    const json = group("captured", "Captured").json;
    const first = f.mutations.execute({ kind: "captureGroup", json, name: "Captured", description: "One" });
    await vi.waitFor(() => expect(f.storage.createSavedGroup).toHaveBeenCalledTimes(1));
    const second = f.mutations.execute({ kind: "captureGroup", json, name: "Captured", description: "Two" });
    gate.resolve(); expect((await first).status).toBe("written"); expect((await second).status).toBe("invalid");
    expect(f.storage.createSavedGroup).toHaveBeenCalledTimes(1); f.disconnect();
  });
  it("captures diagram type values and rejects a queued operation whose source is obsolete", async () => {
    const f = await fixture(), gate = deferred(); let current = true;
    f.storage.saveTemplate.mockImplementationOnce(async () => { await gate.promise; });
    const template = { id: "diagram-type", ...values("Diagram type") };
    const first = f.mutations.execute({ kind: "storeDiagramType", template });
    await vi.waitFor(() => expect(f.storage.saveTemplate).toHaveBeenCalledTimes(1));
    const queued = f.mutations.execute({ kind: "captureGroup", json: group("c", "C").json, name: "C", description: "" }, () => current);
    template.name = "Newer draft"; current = false; gate.resolve();
    expect((await first).status).toBe("written"); expect(f.storage.saveTemplate.mock.calls[0][0].name).toBe("Diagram type");
    expect((await queued).status).toBe("stale"); expect(f.storage.createSavedGroup).not.toHaveBeenCalled(); f.disconnect();
  });
});
