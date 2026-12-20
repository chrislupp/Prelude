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
import fixtures from "../../docs/plans/fixtures/native-editor-drafts.json";
import { createEditorFormsTransport } from "./preludeEditorForms";
import type { PreludeEditorFormsPlugin } from "./preludeEditorForms";
import { isEditorFormsState, isEditorFormsCommand, isEditorFormsPresentation } from "./preludeEditorFormsContract";
import type { NativeEditorFormsState, EditorFormsCallbacks, EditorFormsMutation } from "./preludeEditorFormsContract";
const state = { form: "element", appearance: "system", draft: fixtures.snapshots.element } as Extract<NativeEditorFormsState, { form: "element" }>;
const tick = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>(r => { resolve = r; }); return { promise, resolve }; }
function harness() {
  const listeners: Record<string, (v: unknown) => void> = {}, order: string[] = [];
  const ack = (v: EditorFormsMutation) => ({ ownerId: v.ownerId, revision: v.revision, draftId: v.state.draft.draftId, active: true, sheet: 0 });
  const remove = vi.fn(async () => {});
  const plugin = { addListener: vi.fn(async (name: string, fn: (v: unknown) => void) => { order.push(name); listeners[name] = fn; return { remove }; }), activate: vi.fn(async (v: EditorFormsMutation) => { order.push("activate"); return ack(v); }), update: vi.fn(async (v: EditorFormsMutation) => ack(v)), complete: vi.fn(async () => {}), deactivate: vi.fn(async () => {}) };
  const callbacks: EditorFormsCallbacks = { onPresentation: vi.fn(), onCommand: vi.fn(async () => ({ status: "applied" as const, state, error: null })) };
  const command = { form: "element", intent: { draftId: state.draft.draftId, draftRevision: state.draft.draftRevision, document: state.draft.document, command: { kind: "cancel" } } };
  const request = () => ({ ownerId: plugin.activate.mock.calls.slice(-1)[0]![0].ownerId, requestId: crypto.randomUUID(), command });
  return { plugin, callbacks, listeners, order, remove, command, request, mount: createEditorFormsTransport(plugin as unknown as PreludeEditorFormsPlugin) };
}
describe("native editor forms transport", () => {
  it("validates all snapshots and rejects malformed and oversized states", () => {
    for (const [form, draft] of Object.entries(fixtures.snapshots)) expect(isEditorFormsState({ form, draft, appearance: "system" })).toBe(true);
    expect(isEditorFormsState({ ...state, extra: true })).toBe(false);
    expect(isEditorFormsState({ ...state, draft: { ...state.draft, draftRevision: true } })).toBe(false);
    expect(isEditorFormsCommand({ form: "process", intent: { draftId: "p", draftRevision: 1, document: null, command: { kind: "moveStep", occurrence: 0, to: 1 } } })).toBe(true);
    expect(isEditorFormsCommand({ form: "element", intent: { draftId: "e", draftRevision: 0, document: null, command: { kind: "setName", value: "x".repeat(10001) } } })).toBe(false);
  });
  it("listens before activation and rejects foreign forms, documents, drafts, owners and duplicate IDs", async () => {
    const h = harness(), session = await h.mount(state, h.callbacks);
    expect(h.order).toEqual(["presentation", "command", "activate"]);
    const request = h.request(); h.listeners.command(request); h.listeners.command(request);
    h.listeners.command({ ...h.request(), ownerId: crypto.randomUUID() });
    h.listeners.command({ ...h.request(), command: { ...h.command, form: "process" } });
    h.listeners.command({ ...h.request(), command: { ...h.command, intent: { ...h.command.intent, draftId: "replacement" } } });
    h.listeners.command({ ...h.request(), command: { ...h.command, intent: { ...h.command.intent, document: { documentId: "replacement", revision: 1 } } } });
    await tick(); expect(h.callbacks.onCommand).toHaveBeenCalledTimes(1); expect(h.plugin.complete).toHaveBeenCalledTimes(1);
    await session!.dispose(); expect(h.remove).toHaveBeenCalledTimes(2);
  });
  it("rejects a mismatched acknowledgement and keeps fallback for an unavailable plugin", async () => {
    const h = harness(); h.plugin.activate.mockImplementationOnce(async v => ({ ownerId: v.ownerId, revision: 1, draftId: "another", active: true, sheet: 0 }));
    expect(await h.mount(state, h.callbacks)).toBeNull(); expect(h.plugin.deactivate).toHaveBeenCalledTimes(1);
    h.plugin.activate.mockRejectedValueOnce({ code: "UNIMPLEMENTED" }); expect(await h.mount(state, h.callbacks)).toBeNull();
  });
  it("replaces an unresolved acquisition, ignores late completions and preserves new ownership", async () => {
    const h = harness(), gate = deferred<Awaited<ReturnType<typeof h.plugin.activate>>>(); h.plugin.activate.mockImplementationOnce(() => gate.promise);
    const old = h.mount(state, h.callbacks); await tick(); const first = h.plugin.activate.mock.calls[0][0]; const newer = h.mount(state, h.callbacks);
    gate.resolve({ ownerId: first.ownerId, revision: 1, draftId: state.draft.draftId, active: true, sheet: 0 }); expect(await old).toBeNull(); const session = await newer;
    const pending = deferred<Awaited<ReturnType<EditorFormsCallbacks["onCommand"]>>>(); h.callbacks.onCommand = () => pending.promise;
    h.listeners.command(h.request()); await tick(); await session!.dispose(); pending.resolve({ status: "applied", state, error: null }); await tick(); expect(h.plugin.complete).not.toHaveBeenCalled();
  });
  it("restores fallback after a failed native update and rejects cross-session updates", async () => {
    const h = harness(), session = await h.mount(state, h.callbacks);
    await expect(session!.update({ ...state, draft: { ...state.draft, draftId: "new" } })).rejects.toThrow();
    h.plugin.update.mockRejectedValueOnce(new Error("lost")); await expect(session!.update(state)).rejects.toThrow("lost");
    expect(h.callbacks.onPresentation).toHaveBeenLastCalledWith(expect.objectContaining({ active: false })); expect(h.plugin.deactivate).toHaveBeenCalledTimes(1);
  });
  it("passes on where the sheet stands once it has settled, and again when it is pulled to another detent", async () => {
    const h = harness(), session = await h.mount(state, h.callbacks);
    const ownerId = h.plugin.activate.mock.calls[0][0].ownerId, ack = { ownerId, revision: 1, draftId: state.draft.draftId, active: true };
    h.listeners.presentation({ ...ack, sheet: 398 });
    expect(h.callbacks.onPresentation).toHaveBeenLastCalledWith(expect.objectContaining({ active: true, sheet: 398 }));
    const calls = vi.mocked(h.callbacks.onPresentation).mock.calls.length;
    h.listeners.presentation({ ...ack, sheet: 398 });
    expect(h.callbacks.onPresentation).toHaveBeenCalledTimes(calls);
    h.listeners.presentation({ ...ack, sheet: 620 });
    expect(h.callbacks.onPresentation).toHaveBeenLastCalledWith(expect.objectContaining({ sheet: 620 }));
    expect(isEditorFormsPresentation({ ...ack, sheet: -1 })).toBe(false);
    await session!.dispose();
  });
});
