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

import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
import { createElement, StrictMode } from "react";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { N2Template } from "mdo-n2";
import { elementTypeChoices, filterLibrary, useTemplateLibrary } from "./useTemplateLibrary";
import type { LibraryEntry } from "./useTemplateLibrary";
import { templateCatalog, groupCatalog } from "../application/catalog";

const loaders = vi.hoisted(() => ({ templates: vi.fn<() => Promise<N2Template[]>>() }));
vi.mock("../utils/savedTemplates", () => ({ loadSavedTemplates: loaders.templates }));
vi.mock("../utils/savedGroups", () => ({ loadSavedGroups: async () => [] }));

beforeEach(() => {
  templateCatalog.resetForTests();
  groupCatalog.resetForTests();
  loaders.templates.mockReset().mockResolvedValue([]);
});
afterEach(() => {
  cleanup();
  templateCatalog.resetForTests();
  groupCatalog.resetForTests();
  vi.restoreAllMocks();
});

const tmpl = (id: string, name: string, type = "explicit") => new N2Template(id, name, type);

const saved = (id: string, name: string, type?: string): LibraryEntry => ({
  template: tmpl(id, name, type),
  source: "saved",
});

const builtin = (id: string, name: string, type?: string): LibraryEntry => ({
  template: tmpl(id, name, type),
  source: "builtin",
});

const names = (choices: ReturnType<typeof elementTypeChoices>) =>
  choices.map((c) => `${c.source}:${c.template.name}`);

describe("useTemplateLibrary shared catalog", () => {
  it("updates two mounted consumers from either hook's refresh and from service refresh", async () => {
    loaders.templates.mockResolvedValue([tmpl("first", "First")]);
    const a = renderHook(useTemplateLibrary);
    const b = renderHook(useTemplateLibrary);
    await waitFor(() => expect(a.result.current.savedIds.has("first")).toBe(true));
    expect(b.result.current.savedTemplates).toBe(a.result.current.savedTemplates);
    expect(loaders.templates).toHaveBeenCalledOnce();
    const refresh = a.result.current.refresh;
    loaders.templates.mockResolvedValue([tmpl("second", "Second")]);
    await act(async () => { expect(await refresh()).toEqual([tmpl("second", "Second")]); });
    expect(a.result.current.savedIds.has("first")).toBe(false);
    expect(b.result.current.savedIds.has("second")).toBe(true);
    expect(b.result.current.library).toBe(a.result.current.library);
    expect(a.result.current.refresh).toBe(refresh);
    loaders.templates.mockResolvedValue([]);
    await act(async () => { await templateCatalog.refresh(); });
    expect(a.result.current.savedTemplates).toEqual([]);
    expect(b.result.current.savedIds.size).toBe(0);
  });

  it("returns and displays last-good templates when refresh fails", async () => {
    const saved = [tmpl("good", "Good")];
    loaders.templates.mockResolvedValue(saved);
    const hook = renderHook(useTemplateLibrary);
    await waitFor(() => expect(hook.result.current.savedTemplates).toBe(saved));
    loaders.templates.mockRejectedValue(new Error("denied"));
    await act(async () => { expect(await hook.result.current.refresh()).toBe(saved); });
    expect(hook.result.current.savedIds.has("good")).toBe(true);
    expect(templateCatalog.getSnapshot()).toMatchObject({ status: "error", error: "denied" });
  });

  it("coalesces StrictMode loads, cleans subscriptions, and refreshes on remount", async () => {
    const subscribe = templateCatalog.subscribe;
    const active = new Set<() => void>();
    vi.spyOn(templateCatalog, "subscribe").mockImplementation((listener) => {
      active.add(listener);
      const unsubscribe = subscribe(listener);
      return () => { active.delete(listener); unsubscribe(); };
    });
    let finish!: (value: N2Template[]) => void;
    loaders.templates.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    const wrapper = ({ children }: { children: React.ReactNode }) => createElement(StrictMode, null, children);
    const hook = renderHook(useTemplateLibrary, { wrapper });
    const calls = hook.result.current;
    await waitFor(() => expect(loaders.templates).toHaveBeenCalledOnce());
    expect(active.size).toBe(1);
    hook.unmount();
    expect(active.size).toBe(0);
    await act(async () => { finish([tmpl("late", "Late")]); await templateCatalog.load(); });
    expect(hook.result.current).toBe(calls);
    loaders.templates.mockResolvedValue([tmpl("fresh", "Fresh")]);
    const remounted = renderHook(useTemplateLibrary, { wrapper });
    await waitFor(() => expect(remounted.result.current.savedIds.has("fresh")).toBe(true));
    expect(active.size).toBe(1);
    expect(loaders.templates).toHaveBeenCalledTimes(2);
    remounted.unmount();
    expect(active.size).toBe(0);
  });
});

describe("elementTypeChoices", () => {
  it("puts the diagram's own types ahead of the catalog", () => {
    const choices = elementTypeChoices(
      [tmpl("t1", "Mine")],
      [builtin("b1", "AAA Builtin"), saved("s1", "ZZZ Saved")],
    );

    // Source orders the catalog only among equal names; otherwise it is by name.
    expect(names(choices)).toEqual(["diagram:Mine", "builtin:AAA Builtin", "saved:ZZZ Saved"]);
  });

  it("keeps diagram types in document order and sorts the catalog by name", () => {
    const choices = elementTypeChoices(
      [tmpl("t2", "Zebra"), tmpl("t1", "Apple")],
      [builtin("b2", "Beta"), builtin("b1", "Alpha")],
    );

    expect(names(choices)).toEqual([
      "diagram:Zebra",
      "diagram:Apple",
      "builtin:Alpha",
      "builtin:Beta",
    ]);
  });

  it("drops a library type the diagram already defines", () => {
    // Picking either row would link to the same diagram type, so only one shows.
    const choices = elementTypeChoices([tmpl("snopt", "SNOPT", "driver")], [builtin("builtin_snopt", "SNOPT", "driver")]);

    expect(names(choices)).toEqual(["diagram:SNOPT"]);
  });

  it("lets a saved type shadow a built-in of the same name", () => {
    const choices = elementTypeChoices([], [builtin("builtin_snopt", "SNOPT"), saved("snopt", "SNOPT")]);

    expect(names(choices)).toEqual(["saved:SNOPT"]);
  });

  it("does not confuse types that merely share a name prefix", () => {
    const choices = elementTypeChoices([tmpl("t1", "Aero")], [builtin("b1", "Aerodynamics")]);

    expect(names(choices)).toEqual(["diagram:Aero", "builtin:Aerodynamics"]);
  });

  it("survives an empty diagram and an empty library", () => {
    expect(elementTypeChoices([], [])).toEqual([]);
    expect(names(elementTypeChoices([], [builtin("b1", "Only")]))).toEqual(["builtin:Only"]);
    expect(names(elementTypeChoices([tmpl("t1", "Only")], []))).toEqual(["diagram:Only"]);
  });
});

describe("filterLibrary", () => {
  const library = [builtin("b1", "Alpha", "driver"), saved("s1", "Beta", "solver")];

  it("narrows to one element type", () => {
    expect(filterLibrary(library, "driver", "")).toHaveLength(1);
    expect(filterLibrary(library, "driver", "")[0]!.template.name).toBe("Alpha");
  });

  it("narrows by name, case-insensitively and ignoring surrounding space", () => {
    expect(filterLibrary(library, "all", "  bet ")[0]!.template.name).toBe("Beta");
    expect(filterLibrary(library, "all", "ALPHA")[0]!.template.name).toBe("Alpha");
  });

  it("applies both at once", () => {
    expect(filterLibrary(library, "driver", "beta")).toEqual([]);
  });
});
