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

import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { createElement, StrictMode } from "react";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { filterGroups, useGroupLibrary } from "./useGroupLibrary";
import { groupCatalog, templateCatalog } from "../application/catalog";
import type { SavedGroup } from "../utils/savedGroups";

const loaders = vi.hoisted(() => ({ groups: vi.fn<() => Promise<SavedGroup[]>>() }));
vi.mock("../utils/savedGroups", () => ({ loadSavedGroups: loaders.groups }));
vi.mock("../utils/savedTemplates", () => ({ loadSavedTemplates: async () => [] }));

function group(id: string, name: string, description = ""): SavedGroup {
  const json: SavedGroup["json"] = {
    prelude: { kind: "group", version: 1, description },
    disciplines: [{ id, name, type: "group" }],
  };
  return { id, name, description, json, elementCount: 1, content: JSON.stringify(json) };
}

beforeEach(() => {
  groupCatalog.resetForTests();
  templateCatalog.resetForTests();
  loaders.groups.mockReset().mockResolvedValue([]);
});
afterEach(() => {
  cleanup();
  groupCatalog.resetForTests();
  templateCatalog.resetForTests();
  vi.restoreAllMocks();
});

describe("useGroupLibrary", () => {
  it("shares one initial read and broadcasts a hook or service refresh to both consumers", async () => {
    loaders.groups.mockResolvedValue([group("a", "Alpha")]);
    const a = renderHook(useGroupLibrary);
    const b = renderHook(useGroupLibrary);
    await waitFor(() => expect(a.result.current.groups[0]?.name).toBe("Alpha"));
    expect(b.result.current.groups).toBe(a.result.current.groups);
    expect(loaders.groups).toHaveBeenCalledOnce();
    const refresh = a.result.current.refresh;
    const changed = [group("b", "Beta")];
    loaders.groups.mockResolvedValue(changed);
    await act(async () => { expect(await b.result.current.refresh()).toBe(changed); });
    expect(a.result.current.groups).toBe(changed);
    expect(a.result.current.refresh).toBe(refresh);
    loaders.groups.mockResolvedValue([]);
    await act(async () => { await groupCatalog.refresh(); });
    expect(a.result.current.groups).toEqual([]);
    expect(b.result.current.groups).toEqual([]);
  });

  it("preserves and returns the last good list on a failed refresh", async () => {
    const good = [group("a", "Alpha")];
    loaders.groups.mockResolvedValue(good);
    const hook = renderHook(useGroupLibrary);
    await waitFor(() => expect(hook.result.current.groups).toBe(good));
    loaders.groups.mockRejectedValue(new Error("read failed"));
    await act(async () => { expect(await hook.result.current.refresh()).toBe(good); });
    expect(hook.result.current.groups).toBe(good);
    expect(groupCatalog.getDTOSnapshot()).toMatchObject({ status: "error", error: "read failed" });
  });

  it("coalesces StrictMode and unmount/remount during an in-flight load", async () => {
    const subscribe = groupCatalog.subscribe;
    const active = new Set<() => void>();
    vi.spyOn(groupCatalog, "subscribe").mockImplementation((listener) => {
      active.add(listener);
      const unsubscribe = subscribe(listener);
      return () => { active.delete(listener); unsubscribe(); };
    });
    let finish!: (value: SavedGroup[]) => void;
    loaders.groups.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    const wrapper = ({ children }: { children: React.ReactNode }) => createElement(StrictMode, null, children);
    const first = renderHook(useGroupLibrary, { wrapper });
    await waitFor(() => expect(loaders.groups).toHaveBeenCalledOnce());
    expect(active.size).toBe(1);
    first.unmount();
    expect(active.size).toBe(0);
    const remounted = renderHook(useGroupLibrary, { wrapper });
    expect(active.size).toBe(1);
    const good = [group("good", "Good")];
    await act(async () => { finish(good); await groupCatalog.load(); });
    expect(loaders.groups).toHaveBeenCalledOnce();
    expect(remounted.result.current.groups).toBe(good);
    remounted.unmount();
    expect(active.size).toBe(0);
    loaders.groups.mockResolvedValue([]);
    await act(async () => { await groupCatalog.refresh(); });
    expect(remounted.result.current.groups).toBe(good);
  });
});

describe("filterGroups", () => {
  const groups = [group("z", "Zulu", "Aerodynamics"), group("a", "Alpha", "Trim")];
  it("matches names and descriptions case-insensitively, trims search, and preserves order", () => {
    expect(filterGroups(groups, "  ALP ")).toEqual([groups[1]]);
    expect(filterGroups(groups, "AERO")).toEqual([groups[0]]);
    expect(filterGroups(groups, "a")).toEqual(groups);
    expect(filterGroups(groups, "missing")).toEqual([]);
  });
  it("returns a copy for a blank search", () => {
    expect(filterGroups(groups, " ")).toEqual(groups);
    expect(filterGroups(groups, " ")).not.toBe(groups);
  });
});
