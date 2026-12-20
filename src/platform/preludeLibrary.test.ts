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
import fixtures from "../../docs/plans/fixtures/native-library-transport.json";
import { createLibraryTransport } from "./preludeLibrary";
import type { PreludeLibraryPlugin } from "./preludeLibrary";
import type { NativeLibraryCallbacks, NativeLibraryResult, NativeLibraryState, LibraryMutation } from "./preludeLibraryContract";
import { isNativeLibraryCommand, isNativeLibraryState } from "./preludeLibraryContract";
const state = fixtures.activate.state as NativeLibraryState;
const tick = async () => { for (let i = 0; i < 15; i++) await Promise.resolve(); };
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>(yes => { resolve = yes; }); return { promise, resolve }; }
function harness() {
  const listeners: Record<string, ((v: unknown) => void)[]> = { command: [], presentation: [] };
  const removed: string[] = [], order: string[] = [];
  const reply = (v: LibraryMutation) => ({ ownerId: v.ownerId, revision: v.revision, active: true });
  const plugin = {
    addListener: vi.fn(async (name: string, fn: (v: unknown) => void) => { order.push(name); listeners[name].push(fn); return { remove: vi.fn(async () => { removed.push(name); }) }; }),
    activate: vi.fn(async (v: LibraryMutation) => { order.push("activate"); return reply(v); }),
    update: vi.fn(async (v: LibraryMutation) => reply(v)), deactivate: vi.fn(async () => {}), complete: vi.fn(async () => {}),
  };
  const callbacks: NativeLibraryCallbacks = { onCommand: vi.fn(async () => ({ status: "applied" as const, error: null, preview: null })), onPresentation: vi.fn() };
  const mount = createLibraryTransport(plugin as unknown as PreludeLibraryPlugin);
  const emit = (name: string, v: unknown) => listeners[name].forEach(fn => fn(v));
  const request = (command: unknown, requestId = crypto.randomUUID()) => ({ ownerId: plugin.activate.mock.calls[plugin.activate.mock.calls.length - 1][0].ownerId, requestId, command });
  return { plugin, callbacks, mount, emit, order, removed, request };
}
describe("Library feature transport", () => {
  it("validates exact feature shapes, enums, safe revisions and bounds", () => {
    expect(isNativeLibraryState(state)).toBe(true);
    for (const change of [{ busy: 1 }, { appearance: "auto" }, { revision: -1 }, { intentRevision: NaN }, { typeFilter: "group" }, { script: "run" }, { typeSearch: "x".repeat(4097) }]) expect(isNativeLibraryState({ ...state, ...change })).toBe(false);
    for (const command of [{ kind: "back", to: "/etc" }, { kind: "selectType", rowId: "../store", expectedRevision: 1 }, { kind: "resolveDecision", decisionId: "library-1", approve: "yes" }, { ...fixtures.edit.command, expectedRevision: 1.5 }, { kind: "eval", script: "x" }]) expect(isNativeLibraryCommand(command)).toBe(false);
  });
  it("registers listeners before activation; copies inputs and deduplicates requests", async () => {
    const h = harness(); const session = await h.mount(state, h.callbacks);
    expect(h.order).toEqual(["presentation", "command", "activate"]);
    const req = h.request({ kind: "back" }); h.emit("command", req); h.emit("command", req);
    h.emit("command", { ...req, ownerId: crypto.randomUUID() }); h.emit("command", { ...h.request({ kind: "back" }), extra: true });
    await tick(); expect(h.callbacks.onCommand).toHaveBeenCalledTimes(1);
    expect(h.plugin.complete).toHaveBeenCalledWith({ ownerId: req.ownerId, requestId: req.requestId, result: { status: "applied" as const, error: null, preview: null } });
    await session!.dispose(); expect(h.removed.sort()).toEqual(["command", "presentation"]);
  });
  it("allows a confirmation response while Back awaits its decision", async () => {
    const h = harness(); const back = deferred<NativeLibraryResult>();
    h.callbacks.onCommand = vi.fn(c => c.kind === "back" ? back.promise : Promise.resolve({ status: "applied" as const, error: null, preview: null }));
    const session = await h.mount(state, h.callbacks);
    h.emit("command", h.request({ kind: "back" })); await tick();
    h.emit("command", h.request({ kind: "resolveDecision", decisionId: "library-3", approve: false })); await tick();
    expect(h.callbacks.onCommand).toHaveBeenCalledTimes(2); expect(h.plugin.complete).toHaveBeenCalledTimes(1);
    back.resolve({ status: "cancelled", error: null, preview: null }); await tick(); expect(h.plugin.complete).toHaveBeenCalledTimes(2);
    await session!.dispose();
  });
  it("buffers initial preview requests until active acknowledgement", async () => {
    const h = harness(); h.plugin.activate.mockImplementation(async v => { h.emit("command", { ownerId: v.ownerId, requestId: crypto.randomUUID(), command: { kind: "preview", rowId: state.groups[0].rowId, key: state.groups[0].previewKey } }); return { ownerId: v.ownerId, revision: v.revision, active: true }; });
    const session = await h.mount(state, h.callbacks); await tick(); expect(h.callbacks.onCommand).toHaveBeenCalledTimes(1); await session!.dispose();
  });
  it("serializes updates, rejects bad acknowledgements, restores fallback and removes listeners", async () => {
    const h = harness(); const session = await h.mount(state, h.callbacks);
    const a = session!.update({ ...state, typeSearch: "a" }), b = session!.update({ ...state, typeSearch: "b" }); await Promise.all([a, b]);
    expect(h.plugin.update.mock.calls.map(c => c[0].revision)).toEqual([2, 3]);
    h.plugin.update.mockImplementation(async v => ({ ownerId: v.ownerId, revision: 999, active: true }));
    await expect(session!.update(state)).rejects.toThrow("acknowledgement");
    expect(h.callbacks.onPresentation).toHaveBeenLastCalledWith(expect.objectContaining({ active: false })); expect(h.removed.length).toBe(2);
  });
  it("retires pending acquisition, disposes a late activation and ignores late command results", async () => {
    const h = harness(), pending = deferred<ReturnType<typeof h.plugin.activate> extends Promise<infer T> ? T : never>();
    h.plugin.activate.mockImplementationOnce(() => pending.promise);
    const first = h.mount(state, h.callbacks); await tick();
    const second = h.mount(state, h.callbacks); await tick(); const old = h.plugin.activate.mock.calls[0][0];
    pending.resolve({ ownerId: old.ownerId, revision: 1, active: true }); expect(await first).toBeNull();
    const session = await second; expect(h.plugin.deactivate).toHaveBeenCalledWith({ ownerId: old.ownerId });
    const command = deferred<NativeLibraryResult>(); h.callbacks.onCommand = () => command.promise;
    h.emit("command", h.request({ kind: "back" })); await tick(); await session!.dispose();
    command.resolve({ status: "committed", error: null, preview: null }); await tick(); expect(h.plugin.complete).not.toHaveBeenCalled();
  });
  it("keeps fallback for old plugins and inactive native state; ignores stale presentation", async () => {
    const h = harness(); h.plugin.activate.mockRejectedValueOnce({ code: "UNIMPLEMENTED" }); expect(await h.mount(state, h.callbacks)).toBeNull(); expect(h.removed.length).toBe(2);
    h.plugin.activate.mockImplementationOnce(async v => ({ ownerId: v.ownerId, revision: 1, active: false }));
    const session = await h.mount(state, h.callbacks); expect(session!.presentation.active).toBe(false);
    h.emit("command", h.request({ kind: "back" })); await tick(); expect(h.callbacks.onCommand).not.toHaveBeenCalled();
    const ownerId = h.plugin.activate.mock.calls[h.plugin.activate.mock.calls.length - 1][0].ownerId;
    h.emit("presentation", { ownerId, revision: 99, active: true }); expect(h.callbacks.onPresentation).not.toHaveBeenCalled();
    h.emit("presentation", { ownerId, revision: 1, active: true }); expect(h.callbacks.onPresentation).toHaveBeenLastCalledWith({ ownerId, revision: 1, active: true }); await session!.dispose();
  });
});
