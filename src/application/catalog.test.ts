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
import type { SavedGroup } from "../utils/savedGroups";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function template(name: string) {
  const value = new N2Template(name.toLowerCase(), name, "explicit");
  value.inputs = ["in"];
  value.outputs = ["out"];
  return value;
}

function group(name: string): SavedGroup {
  const json: SavedGroup["json"] = {
    prelude: { kind: "group", version: 1 },
    disciplines: [{ id: "root", name, type: "group", disciplines: [{ id: "child", name: "Child", type: "explicit", inputs: ["in"] }] }],
  };
  return { id: name.toLowerCase(), name, description: "Description", elementCount: 2, json, content: JSON.stringify(json) };
}

// Every test injects in-memory loaders. Importing the module never reads storage.
describe.each(["templates", "groups"] as const)("%s catalog", (kind) => {
  function fixture() {
    const templates = vi.fn(async () => [template("Good")]);
    const groups = vi.fn(async () => [group("Good")]);
    const stores = createLibraryCatalogs({ templates, groups, builtins: [] });
    return {
      ...stores,
      catalog: kind === "templates" ? stores.templateCatalog : stores.groupCatalog,
      // Both loaders are controlled together to exercise the identical read contract.
      nextLoad(name: string) {
        templates.mockResolvedValueOnce([template(name)]);
        groups.mockResolvedValueOnce([group(name)]);
      },
      pendingLoad() {
        const types = deferred<N2Template[]>();
        const savedGroups = deferred<SavedGroup[]>();
        templates.mockImplementationOnce(() => types.promise);
        groups.mockImplementationOnce(() => savedGroups.promise);
        return {
          resolve(name: string) { types.resolve([template(name)]); savedGroups.resolve([group(name)]); },
          reject(error: unknown) {
            if (kind === "templates") types.reject(error);
            else savedGroups.reject(error);
          },
        };
      },
      names() {
        return kind === "templates"
          ? stores.templateCatalog.getSnapshot().data.savedTemplates.map((t) => t.name)
          : stores.groupCatalog.getSnapshot().data.groups.map((g) => g.name);
      },
      templates,
      groups,
    };
  }

  it("publishes loading and ready to two subscribers with stable, increasing snapshots", async () => {
    const { catalog, templates, groups } = fixture();
    const initial = catalog.getSnapshot();
    expect(initial).toMatchObject({ revision: 0, status: "idle", error: null });
    expect(catalog.getSnapshot()).toBe(initial);
    const seen: number[] = [];
    const first = vi.fn(() => seen.push(catalog.getSnapshot().revision));
    const second = vi.fn();
    catalog.subscribe(first);
    catalog.subscribe(second);
    expect(templates).not.toHaveBeenCalled();
    expect(groups).not.toHaveBeenCalled();
    const loading = catalog.load();
    expect(catalog.load()).toBe(loading);
    expect(catalog.getSnapshot()).toMatchObject({ revision: 1, status: "loading" });
    await loading;
    expect(catalog.getSnapshot()).toMatchObject({ revision: 2, status: "ready", error: null });
    expect(first).toHaveBeenCalledTimes(2);
    expect(second).toHaveBeenCalledTimes(2);
    expect(seen).toEqual([1, 2]);
    expect(kind === "templates" ? templates : groups).toHaveBeenCalledOnce();
  });

  it("ignores older success after a newer refresh finishes", async () => {
    const f = fixture();
    const old = f.pendingLoad();
    const loading = f.catalog.refresh();
    await Promise.resolve();
    f.nextLoad("New");
    await f.catalog.refresh();
    const latest = f.catalog.getSnapshot();
    old.resolve("Old");
    expect(await loading).toBe(latest.data);
    expect(f.names()).toEqual(["New"]);
    expect(f.catalog.getSnapshot()).toBe(latest);
  });

  it("ignores stale errors without changing the newer healthy state", async () => {
    const f = fixture();
    const old = f.pendingLoad();
    const loading = f.catalog.refresh();
    await Promise.resolve();
    f.nextLoad("New");
    await f.catalog.refresh();
    const latest = f.catalog.getSnapshot();
    old.reject(new Error("stale failure"));
    await loading;
    expect(f.catalog.getSnapshot()).toBe(latest);
    expect(f.names()).toEqual(["New"]);
  });

  it("does not let an older completion clear the newer pending load or its loading status", async () => {
    const f = fixture();
    const old = f.pendingLoad();
    const first = f.catalog.refresh();
    await Promise.resolve();
    const next = f.pendingLoad();
    const second = f.catalog.refresh();
    const loading = f.catalog.getSnapshot();
    old.resolve("Old");
    await first;
    expect(f.catalog.getSnapshot()).toBe(loading);
    expect(loading.status).toBe("loading");
    expect(f.catalog.load()).toBe(second);
    next.resolve("New");
    await second;
    expect(f.names()).toEqual(["New"]);
  });

  it("keeps last-good data on failure, even if an older load later succeeds, and can retry", async () => {
    const f = fixture();
    await f.catalog.refresh();
    const good = f.catalog.getSnapshot().data;
    const old = f.pendingLoad();
    const loading = f.catalog.refresh();
    await Promise.resolve();
    const failed = f.pendingLoad();
    const refreshing = f.catalog.refresh();
    await Promise.resolve();
    failed.reject(new Error("storage denied"));
    expect(await refreshing).toBe(good);
    expect(f.catalog.getSnapshot()).toMatchObject({ status: "error", error: "storage denied", data: good });
    const failure = f.catalog.getSnapshot();
    old.resolve("Obsolete");
    await loading;
    expect(f.catalog.getSnapshot()).toBe(failure);
    expect(f.names()).toEqual(["Good"]);
    f.nextLoad("Recovered");
    const retry = f.catalog.refresh();
    expect(f.catalog.getSnapshot()).toMatchObject({ status: "loading", error: "storage denied", data: good });
    await retry;
    expect(f.catalog.getSnapshot()).toMatchObject({ status: "ready", error: null });
    expect(f.names()).toEqual(["Recovered"]);
  });

  it("reports first-load failure as an error rather than a healthy empty catalog", async () => {
    const f = fixture();
    const failed = f.pendingLoad();
    const loading = f.catalog.load();
    await Promise.resolve();
    failed.reject("offline");
    await loading;
    expect(f.catalog.getDTOSnapshot()).toMatchObject({ status: "error", error: "offline" });
    expect(f.names()).toEqual([]);
  });

  it("unsubscribes idempotently during a load and allows a later subscriber", async () => {
    const f = fixture();
    const pending = f.pendingLoad();
    const removed = vi.fn();
    const live = vi.fn();
    const unsubscribe = f.catalog.subscribe(removed);
    f.catalog.subscribe(live);
    const loading = f.catalog.load();
    unsubscribe();
    unsubscribe();
    const remounted = vi.fn();
    f.catalog.subscribe(remounted);
    pending.resolve("Loaded");
    await loading;
    expect(removed).toHaveBeenCalledOnce(); // loading notification only
    expect(live).toHaveBeenCalledTimes(2);
    expect(remounted).toHaveBeenCalledOnce();
  });

  it("test reset isolates data, listeners and pending completions without rewinding revisions", async () => {
    const f = fixture();
    const pending = f.pendingLoad();
    const listener = vi.fn();
    f.catalog.subscribe(listener);
    const loading = f.catalog.load();
    await Promise.resolve();
    const before = f.catalog.getSnapshot().revision;
    f.catalog.resetForTests();
    const reset = f.catalog.getSnapshot();
    expect(reset.revision).toBeGreaterThan(before);
    pending.resolve("Earlier test");
    await loading;
    expect(f.catalog.getSnapshot()).toBe(reset);
    expect(f.names()).toEqual([]);
    expect(listener).toHaveBeenCalledOnce();
    await f.catalog.load();
    expect(f.names()).toEqual(["Good"]);
    expect(listener).toHaveBeenCalledOnce();
  });
});

it("preserves catalog ordering, built-in identity and saved entries without deduplicating them", async () => {
  const catalogs = createLibraryCatalogs({
    templates: async () => [template("Alpha"), template("Same")],
    groups: async () => [],
    builtins: [template("Zulu"), new N2Template("builtin_same", "Same", "solver")],
  });
  await catalogs.templateCatalog.load();
  expect(catalogs.templateCatalog.getDTOSnapshot().data.library.map((entry) => `${entry.source}:${entry.template.id}`))
    .toEqual(["saved:alpha", "builtin:builtin_same", "saved:same", "builtin:zulu"]);
});

it("exposes detached plain DTOs, including template ports, saved IDs and nested group files", async () => {
  const originalTemplate = template("Good");
  const originalGroup = group("Good");
  const { templateCatalog, groupCatalog } = createLibraryCatalogs({
    templates: async () => [originalTemplate], groups: async () => [originalGroup], builtins: [template("Builtin")],
  });
  await Promise.all([templateCatalog.load(), groupCatalog.load()]);
  const types = templateCatalog.getDTOSnapshot();
  const groups = groupCatalog.getDTOSnapshot();
  const assertPlain = (value: unknown): void => {
    if (value === null || typeof value !== "object") return;
    expect(Array.isArray(value) || Object.getPrototypeOf(value) === Object.prototype).toBe(true);
    for (const child of Object.values(value)) assertPlain(child);
  };
  assertPlain(types);
  assertPlain(groups);
  expect(JSON.parse(JSON.stringify(types))).toEqual(types);
  expect(JSON.parse(JSON.stringify(groups))).toEqual(groups);
  types.data.savedTemplates[0].inputs.push("native edit");
  types.data.savedIds.push("native id");
  types.data.library[1].template.outputs.length = 0;
  groups.data.groups[0].json.disciplines[0].disciplines![0].inputs!.push("native edit");
  groups.data.groups[0].name = "Native name";
  expect(originalTemplate.inputs).toEqual(["in"]);
  expect(originalTemplate.outputs).toEqual(["out"]);
  expect(originalGroup.json.disciplines[0].disciplines![0].inputs).toEqual(["in"]);
  expect(groupCatalog.getDTOSnapshot().data.groups[0].name).toBe("Good");
  expect(templateCatalog.getDTOSnapshot().data.savedIds).toEqual(["good"]);
  originalTemplate.inputs.push("React edit");
  originalGroup.json.disciplines[0].name = "React name";
  expect(types.data.savedTemplates[0].inputs).toEqual(["in", "native edit"]);
  expect(groups.data.groups[0].json.disciplines[0].name).toBe("Good");
});

it("publishes detached partial group-load diagnostics and retains them after read failure", async () => {
  let fail = false;
  const catalogs = createLibraryCatalogs({
    templates: async () => [], builtins: [],
    groups: async () => { if (fail) throw Error("unavailable"); return { groups: [group("Good")], diagnostics: ["Skipped invalid saved group broken.json"] }; },
  });
  await catalogs.groupCatalog.load();
  const dto = catalogs.groupCatalog.getDTOSnapshot();
  expect(dto.data.diagnostics).toEqual(["Skipped invalid saved group broken.json"]);
  dto.data.diagnostics.push("tampered");
  fail = true; await catalogs.groupCatalog.refresh();
  expect(catalogs.groupCatalog.getDTOSnapshot()).toMatchObject({ status: "error", error: "unavailable", data: { diagnostics: ["Skipped invalid saved group broken.json"] } });
});
