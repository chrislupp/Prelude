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
import { createLibraryCatalogs } from "../application/catalog";
import { createLibraryMutations, createLibraryService } from "../application/library";
import { createNavigationService } from "../application/navigation";
import { createNativeLibraryAdapter } from "./preludeLibraryAdapter";
import { isNativeLibraryState } from "./preludeLibraryContract";
import type { SavedGroup } from "../utils/savedGroups";
import { setTemplateMetadata, templateMetadata } from "../utils/templateMetadata";
async function fixture() {
  const groups: SavedGroup[] = [{ id: "private-file-stem", name: "Analysis", description: "Coupled", elementCount: 2, json: { prelude: { kind: "group", version: 1 }, disciplines: [{ id: "g", name: "Analysis", type: "group", disciplines: [{ id: "a", name: "Aero", type: "explicit" }] }] }, content: "private renderer content" }];
  const types = [new N2Template("private-type-stem", "Aero", "explicit")];
  const catalogs = createLibraryCatalogs({ templates: async () => types, groups: async () => groups, builtins: [] });
  const storage = { saveTemplate: vi.fn(async () => {}), createSavedGroup: vi.fn(async () => groups[0]), createSavedTemplate: vi.fn(async () => types[0]), updateSavedTemplate: vi.fn(async () => {}), deleteSavedTemplate: vi.fn(async () => {}), updateSavedGroupMeta: vi.fn(async () => groups[0]), deleteSavedGroup: vi.fn(async () => {}) };
  const mutations = createLibraryMutations({ catalogs, writable: () => true, storage });
  const commit = vi.fn();
  const navigation = createNavigationService({ route: "/library", key: "first", settingsOrigin: null }, commit);
  const library = createLibraryService({ catalogs, mutations, writable: () => true, navigation });
  const off = library.connect(); await library.load();
  const preview = vi.fn(async () => "PNG");
  const adapter = createNativeLibraryAdapter({ library, navigation, preview, presentation: { appearance: "system", key: "style1" } });
  const transition = (kind: "newType" | "section", section?: "groups") => adapter.dispatch(kind === "section" ? { kind, section: section!, expectedRevision: library.getSnapshot().intentRevision } : { kind, expectedRevision: library.getSnapshot().intentRevision });
  const edit = (name: string) => { const d = library.getSnapshot().typeDraft!; return adapter.dispatch({ kind: "editType", draftId: d.id, expectedRevision: d.revision, values: { ...adapter.getSnapshot().typeDraft!.values, name } }); };
  const close = () => { adapter.dispose(); off(); };
  return { adapter, library, navigation, commit, storage, preview, groups, types, catalogs, transition, edit, close };
}
describe("native Library root service adapter", () => {
  it("projects opaque display rows with no content, private file IDs or target revision strings", async () => {
    const h = await fixture(), s = h.adapter.getSnapshot();
    expect(isNativeLibraryState(s)).toBe(true); expect(JSON.stringify(s)).not.toContain("private-");
    const row = s.types.find(t => t.name === "Aero")!;
    await h.adapter.dispatch({ kind: "selectType", rowId: row.rowId, expectedRevision: s.intentRevision });
    expect(h.library.getSnapshot().selection).toEqual({ kind: "saved", id: "private-type-stem" });
    expect(h.adapter.getSnapshot().typeDraft?.values.name).toBe("Aero"); h.close();
  });
  it("sends a type's name, kind and ports only, and keeps its origin and versions through a native edit and save", async () => {
    const h = await fixture();
    setTemplateMetadata(h.types[0]!, { origin: "github.com/org/aero", authors: ["Ada Lovelace"], license: "MIT", versions: ["1.0", "2.0"], defaultVersion: "1.0" });
    await h.catalogs.templateCatalog.refresh();
    const s = h.adapter.getSnapshot();
    await h.adapter.dispatch({ kind: "selectType", rowId: s.types[0]!.rowId, expectedRevision: s.intentRevision });
    expect(isNativeLibraryState(h.adapter.getSnapshot())).toBe(true);
    expect(h.adapter.getSnapshot().typeDraft?.values).toEqual({ name: "Aero", type: "explicit", inputs: [], outputs: [] });
    expect((await h.edit("Aerodynamics")).status).toBe("applied");
    expect(h.library.getSnapshot().typeDraft?.values).toMatchObject({ name: "Aerodynamics", origin: "github.com/org/aero", versions: ["1.0", "2.0"], defaultVersion: "1.0" });
    const draft = h.library.getSnapshot().typeDraft!;
    expect((await h.adapter.dispatch({ kind: "save", section: "types", draftId: draft.id, expectedRevision: draft.revision })).status).toBe("written");
    const written = (h.storage.updateSavedTemplate.mock.calls[0] as unknown as [N2Template])[0];
    expect(written.name).toBe("Aerodynamics");
    expect(templateMetadata(written)).toEqual({ origin: "github.com/org/aero", authors: ["Ada Lovelace"], license: "MIT", versions: ["1.0", "2.0"], defaultVersion: "1.0" });
    h.close();
  });
  it("dispatches native edits and returns current validation, stale outcomes and actual persistence failures", async () => {
    const h = await fixture(); await h.transition("newType");
    const d = h.library.getSnapshot().typeDraft!;
    expect((await h.edit("Aero")).status).toBe("applied"); expect(h.adapter.getSnapshot().typeDraft?.errors.length).toBeGreaterThan(0);
    expect((await h.adapter.dispatch({ kind: "editType", draftId: d.id, expectedRevision: d.revision, values: { name: "Late", type: "explicit", inputs: [], outputs: [] } })).status).toBe("stale");
    await h.edit("New type"); h.storage.createSavedTemplate.mockRejectedValueOnce(new Error("disk full"));
    const draft = h.library.getSnapshot().typeDraft!;
    const outcome = await h.adapter.dispatch({ kind: "save", section: "types", draftId: draft.id, expectedRevision: draft.revision });
    expect(outcome.status).toBe("persistence-failed"); expect(outcome.error).toContain("disk full"); expect(h.adapter.getSnapshot().messages.join()).toContain("disk full"); expect(h.library.getSnapshot().typeDraft?.dirty).toBe(true); h.close();
  });
  it("keeps Back pending while native Cancel/Discard resolves the service decision", async () => {
    const h = await fixture(); await h.transition("newType"); await h.edit("Unsaved");
    const first = h.adapter.dispatch({ kind: "back" }); const decision = h.adapter.getSnapshot().decision!;
    expect(decision.kind).toBe("discard"); expect(h.commit).not.toHaveBeenCalled();
    await h.adapter.dispatch({ kind: "resolveDecision", decisionId: decision.id, approve: false }); expect((await first).status).toBe("cancelled"); expect(h.library.getSnapshot().typeDraft?.dirty).toBe(true);
    const second = h.adapter.dispatch({ kind: "back" }); await h.adapter.dispatch({ kind: "resolveDecision", decisionId: h.adapter.getSnapshot().decision!.id, approve: true });
    expect((await second).status).toBe("committed"); expect(h.commit).toHaveBeenCalledWith("/", null); expect(h.navigation.getSnapshot().route).toBe("/library"); h.close();
  });
  it("lists group members, edits metadata, and handles typed delete Cancel and approval", async () => {
    const h = await fixture(); await h.transition("section", "groups"); const s = h.adapter.getSnapshot();
    await h.adapter.dispatch({ kind: "selectGroup", rowId: s.groups[0].rowId, expectedRevision: s.intentRevision });
    expect(h.adapter.getSnapshot().members.map(m => m.name)).toEqual(["Analysis", "Aero"]);
    const d = h.library.getSnapshot().groupDraft!;
    await h.adapter.dispatch({ kind: "editGroup", draftId: d.id, expectedRevision: d.revision, values: { name: "Renamed", description: "Edited" } });
    expect(h.adapter.getSnapshot().groupDraft?.values.description).toBe("Edited");
    const draft = h.library.getSnapshot().groupDraft!;
    await h.adapter.dispatch({ kind: "delete", section: "groups", draftId: draft.id, expectedRevision: draft.revision });
    expect(h.storage.deleteSavedGroup).not.toHaveBeenCalled();
    await h.adapter.dispatch({ kind: "resolveDecision", decisionId: h.adapter.getSnapshot().decision!.id, approve: false });
    await h.adapter.dispatch({ kind: "delete", section: "groups", draftId: draft.id, expectedRevision: draft.revision });
    expect((await h.adapter.dispatch({ kind: "resolveDecision", decisionId: h.adapter.getSnapshot().decision!.id, approve: true })).status).toBe("written"); expect(h.storage.deleteSavedGroup).toHaveBeenCalledTimes(1); h.close();
  });
  it("discards preview completions after style/content changes, route exit and disposal", async () => {
    const h = await fixture(); let finish!: (v: string) => void; h.preview.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    const g = h.adapter.getSnapshot().groups[0]; const request = { kind: "preview" as const, rowId: g.rowId, key: g.previewKey };
    const pending = h.adapter.dispatch(request); h.adapter.setPresentation({ appearance: "dark", key: "style2" }); finish("old PNG"); expect((await pending).status).toBe("stale");
    expect((await h.adapter.dispatch(request)).status).toBe("stale");
    const next = h.adapter.getSnapshot().groups[0]; const later = h.adapter.dispatch({ kind: "preview", rowId: next.rowId, key: next.previewKey });
    h.navigation.observe({ route: "/", key: "exit", settingsOrigin: null }); finish("PNG"); expect((await later).status).toBe("stale");
    expect((await h.adapter.dispatch({ kind: "back" })).status).toBe("stale"); h.close();
  });
  it("rejects arbitrary targets and invalid feature commands before service dispatch", async () => {
    const h = await fixture(), command = vi.spyOn(h.library, "command");
    expect((await h.adapter.dispatch({ kind: "selectType", rowId: crypto.randomUUID(), expectedRevision: 0 })).status).toBe("stale");
    expect((await h.adapter.dispatch({ kind: "back", to: "/settings" } as never)).status).toBe("invalid"); expect(command).not.toHaveBeenCalled(); h.close();
  });
});
