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
import fixture from "../../docs/plans/fixtures/native-editor-surface.json";
import { createEditorTransport } from "./preludeEditor";
import type { PreludeEditorPlugin } from "./preludeEditor";
import { isNativeEditorState, isEditorSurfaceCommand } from "./preludeEditorContract";
import type { NativeEditorState, MountNativeEditor, EditorMutation } from "./preludeEditorContract";
type Callbacks = Parameters<MountNativeEditor>[1];
const state = fixture as NativeEditorState;
const insets = { top: 88, right: 0, bottom: 50, left: 0 };
const tick = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>(r => { resolve = r; }); return { promise, resolve }; }
function harness() {
  const listeners: Record<string, (v: unknown) => void> = {}, order: string[] = [];
  const ack = (v: EditorMutation) => ({ ownerId: v.ownerId, revision: v.revision, surfaceId: v.state.surfaceId, active: true, insets });
  const remove = vi.fn(async () => {});
  const plugin = { addListener: vi.fn(async (name: string, fn: (v: unknown) => void) => { order.push(name); listeners[name] = fn; return { remove }; }), activate: vi.fn(async (v: EditorMutation) => { order.push("activate"); return ack(v); }), update: vi.fn(async (v: EditorMutation) => ack(v)), complete: vi.fn(async () => {}), deactivate: vi.fn(async () => {}) };
  const callbacks: Callbacks = { onPresentation: vi.fn(), onCommand: vi.fn(async () => ({ status: "applied" as const, state, error: null })) };
  const command = { surfaceId: state.surfaceId, revision: state.revision, document: { documentId: "doc-1", revision: 1 }, action: { kind: "captureView" } };
  const request = () => ({ ownerId: plugin.activate.mock.calls.slice(-1)[0]![0].ownerId, requestId: crypto.randomUUID(), command });
  return { plugin, callbacks, listeners, order, remove, command, request, mount: createEditorTransport(plugin as unknown as PreludeEditorPlugin) };
}
describe("native editor surface transport", () => {
  it("validates all snapshots and rejects malformed and oversized states", () => {
    expect(isNativeEditorState(state)).toBe(true);
    expect(isNativeEditorState({ ...state, extra: true })).toBe(false);
    expect(isNativeEditorState({ ...state, revision: true })).toBe(false);
    const c = harness().command;
    expect(isEditorSurfaceCommand(c)).toBe(true);
    expect(isEditorSurfaceCommand({ ...c, action: { kind: "exportSize", width: Infinity, height: 10, unit: "mm" } })).toBe(false);
    expect(isEditorSurfaceCommand({ ...c, action: { kind: "renameView", id: "v", name: "x".repeat(10001) } })).toBe(false);
  });
  it("listens before activation and rejects foreign surfaces, documents, revisions, owners and duplicate IDs", async () => {
    const h = harness(), session = await h.mount(state, h.callbacks);
    expect(h.order).toEqual(["presentation", "command", "activate"]);
    const request = h.request(); h.listeners.command(request); h.listeners.command(request);
    h.listeners.command({ ...h.request(), ownerId: crypto.randomUUID() });
    h.listeners.command({ ...h.request(), command: { ...h.command, surfaceId: "replacement" } });
    h.listeners.command({ ...h.request(), command: { ...h.command, action: { kind: "unknown" } } });
    h.listeners.command({ ...h.request(), command: { ...h.command, document: { documentId: "replacement", revision: 1 } } });
    await tick(); expect(h.callbacks.onCommand).toHaveBeenCalledTimes(1); expect(h.plugin.complete).toHaveBeenCalledTimes(1);
    await session!.dispose(); expect(h.remove).toHaveBeenCalledTimes(2);
  });
  it("rejects a mismatched acknowledgement and keeps fallback for an unavailable plugin", async () => {
    const h = harness(); h.plugin.activate.mockImplementationOnce(async v => ({ ownerId: v.ownerId, revision: 1, surfaceId: "another", active: true, insets }));
    expect(await h.mount(state, h.callbacks)).toBeNull(); expect(h.plugin.deactivate).toHaveBeenCalledTimes(1);
    h.plugin.activate.mockRejectedValueOnce({ code: "UNIMPLEMENTED" }); expect(await h.mount(state, h.callbacks)).toBeNull();
  });
  it("replaces an unresolved acquisition, ignores late completions and preserves new ownership", async () => {
    const h = harness(), gate = deferred<Awaited<ReturnType<typeof h.plugin.activate>>>(); h.plugin.activate.mockImplementationOnce(() => gate.promise);
    const old = h.mount(state, h.callbacks); await tick(); const first = h.plugin.activate.mock.calls[0][0]; const newer = h.mount(state, h.callbacks);
    gate.resolve({ ownerId: first.ownerId, revision: 1, surfaceId: state.surfaceId, active: true, insets }); expect(await old).toBeNull(); const session = await newer;
    const pending = deferred<Awaited<ReturnType<Callbacks["onCommand"]>>>(); h.callbacks.onCommand = () => pending.promise;
    h.listeners.command(h.request()); await tick(); await session!.dispose(); pending.resolve({ status: "applied", state, error: null }); await tick(); expect(h.plugin.complete).not.toHaveBeenCalled();
  });
  it("restores fallback after a failed native update and rejects cross-session updates", async () => {
    const h = harness(), session = await h.mount(state, h.callbacks);
    await expect(session!.update({ ...state, surfaceId: "new" })).rejects.toThrow();
    h.plugin.update.mockRejectedValueOnce(new Error("lost")); await expect(session!.update(state)).rejects.toThrow("lost");
    expect(h.callbacks.onPresentation).toHaveBeenLastCalledWith(expect.objectContaining({ active: false })); expect(h.plugin.deactivate).toHaveBeenCalledTimes(1);
  });
});
