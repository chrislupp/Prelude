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

import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SettingsTestProviders } from "./settingsTestUtils";
import { useSettingsController, useSettingsSnapshot } from "./SettingsContext";
import { useDiagramStyle } from "./DiagramStyleContext";
import { useTheme } from "./ThemeContext";
import { useNavigation } from "./NavigationContext";

const store = vi.hoisted(() => ({ save: vi.fn(), remove: vi.fn(), load: vi.fn() }));
vi.mock("../utils/styleTemplates", async (importOriginal) => ({
  ...await importOriginal<typeof import("../utils/styleTemplates")>(),
  saveUserStyleTemplate: store.save, deleteUserStyleTemplate: store.remove, loadUserStyleTemplates: store.load,
}));
function deferred() { let resolve!: () => void; const promise = new Promise<void>((yes) => { resolve = yes; }); return { promise, resolve }; }
function mount() {
  return renderHook(() => ({ c: useSettingsController(), snapshot: useSettingsSnapshot(), style: useDiagramStyle(), theme: useTheme(), nav: useNavigation() }), { wrapper: SettingsTestProviders });
}
beforeEach(() => { localStorage.clear(); vi.clearAllMocks(); store.load.mockResolvedValue([]); store.save.mockResolvedValue(undefined); store.remove.mockResolvedValue(undefined); });
const identity = (c: ReturnType<typeof useSettingsController>) => { const m = c.getSnapshot().modal!; return { draftId: m.id, revision: m.revision }; };

describe("root Settings adapter with authoritative contexts", () => {
  it("reads same-turn mutations and owns only its color field when cancelling", async () => {
    const { result } = mount(); const c = result.current.c;
    const original = c.getSnapshot().style.colors.driver;
    await act(async () => {
      void c.dispatch({ kind: "begin-color", field: "driver" });
      void c.dispatch({ kind: "preview-color", ...identity(c), color: { space: "hex", value: "#123456" } });
      result.current.style.updateStyle({ text: { fontSize: 23 } });
      result.current.style.updateBoundary({ groupDash: "2,3" });
      await c.dispatch({ kind: "cancel-color", ...identity(c) });
    });
    expect(result.current.snapshot.style.colors.driver).toBe(original);
    expect(result.current.snapshot.style.numbers.fontSize).toBe(23);
    expect(result.current.style.boundary.groupDash).toBe("2,3");
    expect(JSON.parse(localStorage.getItem("prelude-diagram-style")!).boundary.groupDash).toBe("2,3");
    act(() => { result.current.theme.setAppearanceMode("light"); void c.dispatch({ kind: "set-palette", paletteId: "ocean" }); });
    expect(c.getSnapshot().appearance).toMatchObject({ mode: "light", resolved: "light", paletteId: "ocean" });
  });
  it("invalidates a color transaction after an external preset reset before React renders", async () => {
    const { result } = mount(); const c = result.current.c;
    let outcome;
    await act(async () => {
      void c.dispatch({ kind: "begin-color", field: "boundary" });
      void c.dispatch({ kind: "preview-color", ...identity(c), color: { space: "hex", value: "red" } });
      result.current.style.applyTemplate("classic");
      outcome = await c.dispatch({ kind: "cancel-color", ...identity(c) });
    });
    expect(outcome).toMatchObject({ status: "stale" });
    expect(result.current.style.isCustom).toBe(false);
    expect(c.getSnapshot().style.colors.boundary).not.toBe("#ff0000");
  });
  it("saves captured style while preserving a newer edit and publishes the saved preset", async () => {
    const pending = deferred(); store.save.mockReturnValueOnce(pending.promise);
    const { result } = mount(); const c = result.current.c;
    await waitFor(() => expect(result.current.snapshot.style.presetsLoading).toBe(false));
    await act(async () => { void c.dispatch({ kind: "begin-preset" }); await c.dispatch({ kind: "set-preset-name", ...identity(c), name: "My style" }); });
    let save!: ReturnType<typeof c.dispatch>;
    act(() => {
      save = c.dispatch({ kind: "save-preset", ...identity(c) });
      result.current.style.updateStyle({ text: { fontSize: 25 } });
    });
    expect(c.getSnapshot().operation?.kind).toBe("save-preset");
    expect(store.save.mock.calls[0][0].style.text?.fontSize).not.toBe(25);
    await act(async () => { pending.resolve(); await save; });
    expect(result.current.snapshot.style.numbers.fontSize).toBe(25);
    expect(result.current.snapshot.style.custom).toBe(true);
    expect(result.current.snapshot.style.basePresetId).toBe("classic");
    expect(result.current.snapshot.style.presets.some((p) => p.name === "My style")).toBe(true);
  });
  it("never acknowledges a cancelled save draft as active, even without another style edit", async () => {
    const pending = deferred(); store.save.mockReturnValueOnce(pending.promise);
    const { result } = mount(); const c = result.current.c;
    await waitFor(() => expect(result.current.snapshot.style.presetsLoading).toBe(false));
    let save!: ReturnType<typeof c.dispatch>;
    await act(async () => {
      void c.dispatch({ kind: "begin-preset" }); void c.dispatch({ kind: "set-preset-name", ...identity(c), name: "Old" });
      save = c.dispatch({ kind: "save-preset", ...identity(c) });
      void c.dispatch({ kind: "cancel-preset", ...identity(c) }); await c.dispatch({ kind: "begin-preset" });
    });
    await act(async () => { pending.resolve(); expect((await save).status).toBe("stale"); });
    expect(result.current.snapshot.style.basePresetId).toBe("classic"); expect(result.current.snapshot.presetDraft?.name).toBe("");
  });
  it("deletes a user preset without replacing active metadata changed during the write", async () => {
    store.load.mockResolvedValue([{ id: "mine", name: "Mine", style: {}, boundary: { groupStroke: "#123456", groupDash: "4" } }]);
    const pending = deferred(); store.remove.mockReturnValueOnce(pending.promise);
    const { result } = mount(); const c = result.current.c;
    await waitFor(() => expect(result.current.snapshot.style.presets.some((p) => p.id === "mine")).toBe(true));
    let remove!: ReturnType<typeof c.dispatch>;
    act(() => { void c.dispatch({ kind: "apply-preset", presetId: "mine" }); remove = c.dispatch({ kind: "delete-preset", presetId: "mine" }); result.current.style.applyTemplate("classic"); });
    await act(async () => { pending.resolve(); await remove; });
    expect(result.current.snapshot.style.basePresetId).toBe("classic"); expect(result.current.snapshot.style.custom).toBe(false);
    expect(result.current.snapshot.style.presets.some((p) => p.id === "mine")).toBe(false);
  });
  it("resets section on the next Settings visit and survives removing route presentation", async () => {
    const { result } = mount(); const c = result.current.c;
    act(() => { void c.dispatch({ kind: "select-section", section: "diagram-style" }); result.current.nav.observe({ route: "/", settingsOrigin: null, key: "b" }); });
    expect(c.getSnapshot().active).toBe(false);
    act(() => result.current.nav.observe({ route: "/settings", settingsOrigin: "/diagram", key: "c" }));
    expect(c.getSnapshot().section).toBe("appearance"); expect(c.getSnapshot().navigation.returnRoute).toBe("/diagram");
  });
});
