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
import fixture from "../../docs/plans/fixtures/native-settings-snapshot.json";
import commands from "../../docs/plans/fixtures/native-settings-commands.json";
import { createSettingsTransport } from "./preludeSettings";
import type { PreludeSettingsPlugin } from "./preludeSettings";
import { isNativeSettingsCommand, isSettingsSnapshot, isNativeSettingsResult, isSettingsPNG } from "./preludeSettingsContract";
import type { NativeSettingsCallbacks, NativeSettingsResult, SettingsMutation } from "./preludeSettingsContract";
import type { SettingsSnapshot } from "../application/settings";
const state = fixture as SettingsSnapshot;
const result = (): NativeSettingsResult => ({ outcome: { status: "applied", error: null, navigation: null }, snapshot: state, preview: null });
const tick = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
function deferred<T>() { let resolve!: (v: T) => void; const promise = new Promise<T>(yes => { resolve = yes; }); return { resolve, promise }; }
function harness() {
  const listeners: Record<string, ((v: unknown) => void)[]> = { command: [], presentation: [] }, removed: string[] = [], order: string[] = [];
  const ack = (v: SettingsMutation) => ({ ownerId: v.ownerId, revision: v.revision, active: true });
  const plugin = {
    addListener: vi.fn(async (name: string, fn: (v: unknown) => void) => { order.push(name); listeners[name].push(fn); return { remove: async () => { removed.push(name); } }; }),
    activate: vi.fn(async (v: SettingsMutation) => { order.push("activate"); return ack(v); }), update: vi.fn(async (v: SettingsMutation) => ack(v)), deactivate: vi.fn(async () => {}), complete: vi.fn(async () => {}),
  };
  const callbacks: NativeSettingsCallbacks = { onCommand: vi.fn(async () => result()), onPresentation: vi.fn() };
  const emit = (name: string, v: unknown) => listeners[name].forEach(fn => fn(v));
  const request = (command: unknown, id = crypto.randomUUID()) => ({ ownerId: plugin.activate.mock.calls[plugin.activate.mock.calls.length - 1][0].ownerId, controllerId: state.controllerId, stateRevision: state.revision, requestId: id, command });
  return { plugin, callbacks, emit, request, removed, order, mount: createSettingsTransport(plugin as unknown as PreludeSettingsPlugin) };
}
describe("native Settings wire", () => {
  it("accepts every frozen command fixture and validates exact snapshots and results", () => {
    expect(isSettingsSnapshot(state)).toBe(true); commands.forEach(c => expect(isNativeSettingsCommand(c)).toBe(true)); expect(isNativeSettingsResult(result())).toBe(true);
    for (const change of [{ schemaVersion: 2 }, { revision: NaN }, { revision: true }, { active: 1 }, { section: "styles" }, { url: "file:///" }]) expect(isSettingsSnapshot({ ...state, ...change })).toBe(false);
    for (const c of [{ kind: "back", to: "/" }, { kind: "preview", subject: "current", previewRevision: 1, width: 4000, height: 480 }, { kind: "preview-color", draftId: "a", revision: 0, color: { space: "rgb", value: { r: -1, g: 0, b: 0 } } }]) expect(isNativeSettingsCommand(c)).toBe(false);
    expect(isSettingsPNG("https://example.com/image.png")).toBe(false); expect(isSettingsPNG("<svg/>")).toBe(false);
  });
  it("subscribes before activate, deduplicates and filters owners, controller lifetimes and future revisions", async () => {
    const h = harness(), session = await h.mount(state, h.callbacks); expect(h.order).toEqual(["presentation", "command", "activate"]);
    const r = h.request({ kind: "back" }); h.emit("command", r); h.emit("command", r);
    for (const change of [{ ownerId: crypto.randomUUID() }, { controllerId: "retired" }, { stateRevision: state.revision + 10 }, { extra: true }]) h.emit("command", { ...h.request({ kind: "back" }), ...change });
    await tick(); expect(h.callbacks.onCommand).toHaveBeenCalledTimes(1); expect(h.plugin.complete).toHaveBeenCalledWith({ ownerId: r.ownerId, requestId: r.requestId, result: result() }); await session!.dispose(); expect(h.removed.sort()).toEqual(["command", "presentation"]);
  });
  it("does not deadlock Cancel behind a command awaiting another command", async () => {
    const h = harness(), pending = deferred<NativeSettingsResult>(); h.callbacks.onCommand = vi.fn(c => c.kind === "back" ? pending.promise : Promise.resolve(result()));
    const session = await h.mount(state, h.callbacks); h.emit("command", h.request({ kind: "back" })); await tick(); h.emit("command", h.request({ kind: "cancel-color", draftId: "settings-1-1", revision: 0 })); await tick(); expect(h.plugin.complete).toHaveBeenCalledTimes(1);
    pending.resolve(result()); await tick(); expect(h.plugin.complete).toHaveBeenCalledTimes(2); await session!.dispose();
  });
  it("buffers initial previews and never dispatches before active acknowledgement", async () => {
    const h = harness(); h.plugin.activate.mockImplementation(async v => { h.emit("command", { ...h.request({ kind: "preview", subject: "current", previewRevision: state.style.preview.revision, width: 640, height: 480 }), ownerId: v.ownerId }); return { ownerId: v.ownerId, revision: v.revision, active: true }; });
    const session = await h.mount(state, h.callbacks); await tick(); expect(h.callbacks.onCommand).toHaveBeenCalledTimes(1); await session!.dispose();
  });
  it("replaces pending owners, ignores late results, and does not deactivate newer ownership", async () => {
    const h = harness(), pending = deferred<{ ownerId: string; revision: number; active: boolean }>(); h.plugin.activate.mockImplementationOnce(() => pending.promise);
    const first = h.mount(state, h.callbacks); await tick(); const old = h.plugin.activate.mock.calls[0][0]; const second = h.mount(state, h.callbacks); await tick(); pending.resolve({ ownerId: old.ownerId, revision: 1, active: true }); expect(await first).toBeNull(); const session = await second;
    const command = deferred<NativeSettingsResult>(); h.callbacks.onCommand = () => command.promise; h.emit("command", h.request({ kind: "back" })); await tick(); await session!.dispose(); command.resolve(result()); await tick(); expect(h.plugin.complete).not.toHaveBeenCalled(); expect(h.plugin.deactivate.mock.calls).toHaveLength(2);
  });
  it("retains fallback for inactive/old plugins and restores fallback on invalid updates or completion failure", async () => {
    const h = harness(); h.plugin.activate.mockRejectedValueOnce({ code: "UNIMPLEMENTED" }); expect(await h.mount(state, h.callbacks)).toBeNull();
    h.plugin.activate.mockImplementationOnce(async v => ({ ownerId: v.ownerId, revision: 1, active: false })); const inactive = await h.mount(state, h.callbacks); h.emit("command", h.request({ kind: "back" })); await tick(); expect(h.callbacks.onCommand).not.toHaveBeenCalled(); await inactive!.dispose();
    const owned = await h.mount(state, h.callbacks); h.plugin.update.mockImplementationOnce(async v => ({ ownerId: v.ownerId, revision: 999, active: true })); await expect(owned!.update(state)).rejects.toThrow("acknowledgement"); expect(h.callbacks.onPresentation).toHaveBeenLastCalledWith(expect.objectContaining({ active: false }));
    const fresh = await h.mount(state, h.callbacks); h.plugin.complete.mockRejectedValueOnce(new Error("lost native")); h.emit("command", h.request({ kind: "back" })); await tick(); expect(h.callbacks.onPresentation).toHaveBeenLastCalledWith(expect.objectContaining({ active: false })); await fresh!.dispose();
  });
});
