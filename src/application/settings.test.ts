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
import { createSettingsController, isSettingsCommand } from "./settings";
import type { SettingsCommand, SettingsDependencies } from "./settings";
import { createNavigationService } from "./navigation";
import { BUILT_IN_PALETTES } from "../theme/palette";
import { settingsPalettes } from "../context/SettingsContext";
import { createInitialUpdateState } from "../../electron/updateTypes";
import { mergeStyleInput } from "../utils/styleTemplates";
import type { ActiveDiagramStyle } from "../utils/styleTemplates";

function fixture() {
  let active: ActiveDiagramStyle = { baseId: "classic", custom: false, style: {}, boundary: { groupStroke: "#123456", groupDash: "4,4" } };
  let revision = 0;
  const state = createInitialUpdateState("1.0.0");
  const theme = { appearanceMode: "dark" as "dark" | "light" | "system", theme: "dark" as "dark" | "light", paletteId: BUILT_IN_PALETTES[0].id };
  const preferences = { autoCheck: true, allowPrerelease: false };
  const navigation = createNavigationService({ route: "/settings", settingsOrigin: "/diagram", key: "a" }, vi.fn());
  const d: SettingsDependencies = {
    theme: { getCurrent: () => theme, palettes: settingsPalettes(BUILT_IN_PALETTES), setAppearanceMode: vi.fn((mode) => { theme.appearanceMode = mode; }), setPaletteId: vi.fn((id) => { theme.paletteId = id; }) },
    style: {
      getCurrent: () => ({ active, templates: [{ id: "classic", name: "Classic", builtin: true, style: {}, boundary: active.boundary }, { id: "user", name: "Mine", style: {}, boundary: active.boundary }], revision, templatesReady: true }),
      fieldRevision: () => String(revision), applyTemplate: vi.fn(), resetToBase: vi.fn(),
      updateStyle: vi.fn((patch) => { active = { ...active, style: mergeStyleInput(active.style, patch), custom: true }; revision++; }),
      updateBoundary: vi.fn((patch) => { active = { ...active, boundary: { ...active.boundary, ...patch }, custom: true }; revision++; }),
      saveAsTemplate: vi.fn(async () => {}), deleteTemplate: vi.fn(async () => {}),
    },
    updates: { getCurrent: () => ({ state, settings: preferences, supported: state.status !== "unsupported" }), updateSettings: vi.fn(async () => {}), check: vi.fn(async () => {}), download: vi.fn(async () => {}), install: vi.fn(async () => {}), openReleasePage: vi.fn(async () => {}) },
    host: { appIconScope: () => "installed", getAppIcon: vi.fn(async () => "light" as const), setAppIcon: vi.fn(async (icon) => icon), getAppVersion: vi.fn(async () => "1.2.3"), canAutoUpdate: vi.fn(() => true) }, navigation,
  };
  const controller = createSettingsController(d);
  const draft = () => { const m = controller.getSnapshot().modal!; return { draftId: m.id, revision: m.revision }; };
  return { controller, d, state, navigation, draft };
}
function deferred<T>() { let resolve!: (v: T) => void, reject!: (e: Error) => void; const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; }

describe("Settings command boundary and detached snapshots", () => {
  it("keeps snapshots stable, deeply frozen and detached from authoritative state", async () => {
    const { controller: c, d } = fixture();
    const old = c.getSnapshot();
    const changed = vi.fn(); c.subscribe(changed); c.refresh();
    expect(c.getSnapshot()).toBe(old); expect(changed).not.toHaveBeenCalled();
    expect(JSON.parse(JSON.stringify(old))).toEqual(old);
    expect(Object.isFrozen(old.appearance.palettes[0].modes.dark.chrome)).toBe(true);
    expect(old.appearance.palettes).not.toBe(d.theme.palettes);
    await c.dispatch({ kind: "set-color", field: "boundary", value: "tomato" });
    expect(old.style.colors.boundary).toBe("#123456");
    expect(c.getSnapshot().style.colors.boundary).toBe("#ff6347");
    expect(changed).toHaveBeenCalledTimes(1);
  });
  it.each([null, [], {}, { kind: "back", extra: true }, { kind: "set-number", field: "__proto__", value: 20 },
    { kind: "set-number", field: "minWidth", value: Infinity }, { kind: "set-update-preference", preference: "autoCheck", value: "true" },
    { kind: "preview-color", draftId: "x", revision: 0, color: { space: "rgb", value: { r: NaN, g: 0, b: 0 } } },
    { kind: "preview-color", draftId: "x", revision: -1, color: { space: "hex", value: "red" } },
  ])("rejects malformed input %#", async (input) => {
    const { controller: c } = fixture(); const old = c.getSnapshot();
    expect(isSettingsCommand(input)).toBe(false); expect((await c.dispatch(input)).status).toBe("invalid"); expect(c.getSnapshot()).toBe(old);
  });
  it("validates dynamic bounds synchronously and keeps advisory steps permissive", async () => {
    const { controller: c, d } = fixture();
    void c.dispatch({ kind: "set-number", field: "maxWidth", value: 100 });
    expect(c.getSnapshot().style.ranges.minWidth.max).toBe(100);
    expect((await c.dispatch({ kind: "set-number", field: "minWidth", value: 101 })).status).toBe("invalid");
    expect((await c.dispatch({ kind: "set-number", field: "pointRadius", value: 3.25 })).status).toBe("applied");
    expect((await c.dispatch({ kind: "set-font-family", value: "bad\nfont" })).status).toBe("invalid");
    expect((await c.dispatch({ kind: "set-palette", paletteId: "missing" })).status).toBe("invalid");
    expect(d.style.updateStyle).toHaveBeenCalledTimes(2);
  });
  it("uses the same appearance/preset/reset operations and changes preview revision for theme", async () => {
    const { controller: c, d } = fixture(); const preview = c.getSnapshot().style.preview.revision;
    await c.dispatch({ kind: "set-appearance", mode: "system" });
    // Ocean is the default, so choose another theme for the preview to change
    await c.dispatch({ kind: "set-palette", paletteId: "grove" });
    await c.dispatch({ kind: "apply-preset", presetId: "user" }); await c.dispatch({ kind: "reset-style" });
    expect(d.theme.setAppearanceMode).toHaveBeenCalledWith("system"); expect(d.style.applyTemplate).toHaveBeenCalledWith("user");
    expect(d.style.resetToBase).toHaveBeenCalledOnce(); expect(c.getSnapshot().style.preview.revision).toBeGreaterThan(preview);
    expect((await c.dispatch({ kind: "delete-preset", presetId: "classic" })).status).toBe("invalid");
  });
});

describe("Settings draft transactions and asynchronous owners", () => {
  it("validates names and rejects old revision/id actions on replacement drafts", async () => {
    const { controller: c, draft } = fixture();
    await c.dispatch({ kind: "begin-preset" }); const first = draft();
    expect((await c.dispatch({ kind: "save-preset", ...first })).status).toBe("invalid");
    await c.dispatch({ kind: "set-preset-name", ...first, name: "  mINe  " });
    expect(c.getSnapshot().presetDraft?.validation).toBe("duplicate");
    expect((await c.dispatch({ kind: "cancel-preset", ...first })).status).toBe("stale");
    await c.dispatch({ kind: "cancel-preset", ...draft() }); await c.dispatch({ kind: "begin-preset" });
    expect((await c.dispatch({ kind: "set-preset-name", ...first, name: "Other" })).status).toBe("stale");
  });
  it("shares hex/RGB/CMYK/HSV conversion, retains achromatic hue and cancels live preview", async () => {
    const { controller: c, draft } = fixture(); await c.dispatch({ kind: "begin-color", field: "boundary" });
    const first = draft();
    await c.dispatch({ kind: "preview-color", ...draft(), color: { space: "hsv", value: { h: 210, s: 1, v: 0 } } });
    expect(c.getSnapshot().modal).toMatchObject({ current: "#000000", hsv: { h: 210, s: 1, v: 0 } });
    expect((await c.dispatch({ kind: "commit-color", ...first })).status).toBe("stale");
    await c.dispatch({ kind: "preview-color", ...draft(), color: { space: "rgb", value: { r: 127, g: 127, b: 127 } } });
    expect(c.getSnapshot().modal).toMatchObject({ hsv: { h: 210 } });
    await c.dispatch({ kind: "preview-color", ...draft(), color: { space: "cmyk", value: { c: 0, m: 100, y: 100, k: 0 } } });
    expect(c.getSnapshot().style.colors.boundary).toBe("#ff0000");
    await c.dispatch({ kind: "cancel-color", ...draft() }); expect(c.getSnapshot().style.colors.boundary).toBe("#123456");
  });
  it("accepts the fractional near-red hue returned by the color draft", async () => {
    const { controller: c, draft } = fixture();
    await c.dispatch({ kind: "set-color", field: "boundary", value: "#ff0001" });
    await c.dispatch({ kind: "begin-color", field: "boundary" });
    const modal = c.getSnapshot().modal;
    if (modal?.kind !== "color") throw Error("Expected color draft");
    expect(modal.hsv.h).toBeGreaterThan(359);
    expect(modal.hsv.h).toBeLessThan(360);
    expect((await c.dispatch({ kind: "preview-color", ...draft(), color: {
      space: "hsv", value: { ...modal.hsv, s: 0.5 },
    } })).status).toBe("applied");
    expect(c.getSnapshot().style.colors.boundary).not.toBe("#ff0001");
    for (const h of [-1, 360, Infinity, NaN]) {
      expect(isSettingsCommand({ kind: "preview-color", ...draft(), color: {
        space: "hsv", value: { h, s: 1, v: 1 },
      } })).toBe(false);
    }
  });
  it("never restores over a newer external color edit, even an ABA edit", async () => {
    const { controller: c, d, draft } = fixture(); await c.dispatch({ kind: "begin-color", field: "boundary" });
    await c.dispatch({ kind: "preview-color", ...draft(), color: { space: "hex", value: "red" } });
    d.style.updateBoundary({ groupStroke: "blue" }); d.style.updateBoundary({ groupStroke: "#ff0000" });
    expect((await c.dispatch({ kind: "cancel-color", ...draft() })).status).toBe("stale");
    expect(c.getSnapshot().style.colors.boundary).toBe("#ff0000");
  });
  it("preserves the save form under a color sheet and dismisses topmost before navigating", async () => {
    const { controller: c, navigation, draft } = fixture(); const off = c.connect(); await Promise.resolve();
    await c.dispatch({ kind: "begin-preset" }); await c.dispatch({ kind: "set-preset-name", ...draft(), name: "New" }); const saved = draft();
    await c.dispatch({ kind: "begin-color", field: "boundary" });
    expect(c.getSnapshot().presetDraft?.id).toBe(saved.draftId);
    expect(await navigation.request({ kind: "back" })).toBe("blocked");
    await c.dispatch({ kind: "back" }); expect(c.getSnapshot().modal?.kind).toBe("preset");
    await c.dispatch({ kind: "back" }); expect(c.getSnapshot().modal).toBeNull();
    expect((await c.dispatch({ kind: "back" })).navigation).toBe("committed"); off();
  });
  it("does not close a replacement draft or acknowledge it after save completes", async () => {
    const { controller: c, d, draft } = fixture(); const pending = deferred<void>(); let isCurrent!: () => boolean;
    vi.mocked(d.style.saveAsTemplate).mockImplementation((_name, guard) => { isCurrent = guard!; return pending.promise; });
    await c.dispatch({ kind: "begin-preset" }); await c.dispatch({ kind: "set-preset-name", ...draft(), name: "New" });
    const save = c.dispatch({ kind: "save-preset", ...draft() }); expect(c.getSnapshot().operation?.kind).toBe("save-preset");
    expect((await c.dispatch({ kind: "save-preset", ...draft() })).status).toBe("blocked");
    await c.dispatch({ kind: "cancel-preset", ...draft() }); await c.dispatch({ kind: "begin-preset" });
    const replacement = draft(); expect(isCurrent()).toBe(false); pending.resolve();
    expect((await save).status).toBe("stale"); expect(c.getSnapshot().modal?.id).toBe(replacement.draftId);
  });
  it("publishes save/delete failures and allows retry", async () => {
    const { controller: c, d, draft } = fixture(); vi.mocked(d.style.saveAsTemplate).mockRejectedValueOnce(Error("disk"));
    await c.dispatch({ kind: "begin-preset" }); await c.dispatch({ kind: "set-preset-name", ...draft(), name: "New" });
    expect((await c.dispatch({ kind: "save-preset", ...draft() })).status).toBe("failed"); expect(c.getSnapshot().presetDraft?.error?.code).toBe("failed");
    expect((await c.dispatch({ kind: "save-preset", ...draft() })).status).toBe("applied");
    vi.mocked(d.style.deleteTemplate).mockRejectedValueOnce(Error("disk"));
    expect((await c.dispatch({ kind: "delete-preset", presetId: "user" })).status).toBe("failed"); expect(c.getSnapshot().error).not.toBeNull();
  });
  it("serializes icon operations, reports rollback and invalidates an unmounted owner", async () => {
    const { controller: c, d } = fixture(); const off = c.connect(); await Promise.resolve();
    const pending = deferred<"light" | "dark">(); vi.mocked(d.host.setAppIcon).mockReturnValueOnce(pending.promise);
    const change = c.dispatch({ kind: "set-icon", icon: "dark" });
    expect(c.getSnapshot().appearance.icon).toMatchObject({ current: "dark", busy: true });
    expect((await c.dispatch({ kind: "set-icon", icon: "light" })).status).toBe("blocked");
    off(); pending.resolve("dark"); expect((await change).status).toBe("stale");
    const off2 = c.connect(); await Promise.resolve(); vi.mocked(d.host.setAppIcon).mockRejectedValueOnce(Error("no"));
    expect((await c.dispatch({ kind: "set-icon", icon: "dark" })).status).toBe("failed");
    expect(c.getSnapshot().appearance.icon).toMatchObject({ current: "light", busy: false, error: { code: "failed" } }); off2();
  });
  it("offers no Updates section where the host cannot update itself", async () => {
    const { controller: c, d } = fixture();
    vi.mocked(d.host.canAutoUpdate).mockReturnValue(false);
    expect((await c.dispatch({ kind: "select-section", section: "updates" })).status).toBe("unsupported");
    expect(c.getSnapshot().section).toBe("appearance");
    vi.mocked(d.host.canAutoUpdate).mockReturnValue(true);
    expect((await c.dispatch({ kind: "select-section", section: "updates" })).status).toBe("applied");
    expect(c.getSnapshot().section).toBe("updates");
  });
  it("gates update actions on capability/status, locks same-turn actions and catches failure", async () => {
    const { controller: c, state, d } = fixture();
    state.status = "unsupported"; expect((await c.dispatch({ kind: "check-updates" })).status).toBe("unsupported");
    await c.dispatch({ kind: "open-releases" }); expect(d.updates.openReleasePage).toHaveBeenCalledOnce();
    state.status = "idle"; expect((await c.dispatch({ kind: "download-update" })).status).toBe("blocked");
    const pending = deferred<void>(); vi.mocked(d.updates.check).mockReturnValueOnce(pending.promise);
    const check = c.dispatch({ kind: "check-updates" }); expect((await c.dispatch({ kind: "check-updates" })).status).toBe("blocked");
    pending.reject(Error("no")); expect((await check).status).toBe("failed"); expect(c.getSnapshot().updates.error).not.toBeNull();
    state.status = "available"; await c.dispatch({ kind: "download-update" }); expect(d.updates.download).toHaveBeenCalledOnce();
    state.status = "downloaded"; await c.dispatch({ kind: "install-update" }); expect(d.updates.install).toHaveBeenCalledOnce();
    await c.dispatch({ kind: "set-update-preference", preference: "allowPrerelease", value: true }); expect(d.updates.updateSettings).toHaveBeenCalledWith({ allowPrerelease: true });
  });
});

// Compile-time command surface stays usable by typed presentation adapters.
const typedExample: SettingsCommand = { kind: "begin-color", field: "explicit" };
void typedExample;

// Fixtures are consumed by the next native presentation task; keep their
// discriminated variants aligned with the actual application boundary.
import commandFixtures from "../../docs/plans/fixtures/native-settings-commands.json";
import snapshotFixture from "../../docs/plans/fixtures/native-settings-snapshot.json";
import variantFixtures from "../../docs/plans/fixtures/native-settings-variants.json";
it("keeps native handoff fixtures aligned with command and snapshot variants", () => {
  for (const command of commandFixtures) expect(isSettingsCommand(command), JSON.stringify(command)).toBe(true);
  const snapshot: import("./settings").SettingsSnapshot = snapshotFixture as import("./settings").SettingsSnapshot;
  expect(Object.keys(snapshot.style.colors)).toHaveLength(11);
  expect(Object.keys(snapshot.style.numbers)).toEqual(Object.keys(snapshot.style.ranges));
  expect(variantFixtures.updateStates.map((s) => s.status)).toEqual(["idle", "checking", "available", "downloading", "downloaded", "up-to-date", "unavailable", "error", "unsupported"]);
  expect(variantFixtures.outcomes.map((o) => o.status)).toEqual(["applied", "invalid", "blocked", "unsupported", "stale", "failed"]);
  expect(variantFixtures.icons.map((i) => i.capability)).toEqual(expect.arrayContaining(["none", "running", "installed"]));
});
