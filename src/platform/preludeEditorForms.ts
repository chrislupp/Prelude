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

import { registerPlugin } from "@capacitor/core";
import type { PluginListenerHandle } from "@capacitor/core";
import { isEditorFormsPresentation, isEditorFormsRequest, isEditorFormsResult, isEditorFormsState } from "./preludeEditorFormsContract";
import type { EditorFormsMutation, EditorFormsPresentation, EditorFormsRequest, EditorFormsCompletion, MountNativeEditorForms } from "./preludeEditorFormsContract";
export type * from "./preludeEditorFormsContract";
export interface PreludeEditorFormsPlugin {
  activate(value: EditorFormsMutation): Promise<EditorFormsPresentation>;
  update(value: EditorFormsMutation): Promise<EditorFormsPresentation>;
  deactivate(value: { ownerId: string }): Promise<void>;
  complete(value: EditorFormsCompletion): Promise<void>;
  addListener(event: "command", listener: (value: EditorFormsRequest) => void): Promise<PluginListenerHandle>;
  addListener(event: "presentation", listener: (value: EditorFormsPresentation) => void): Promise<PluginListenerHandle>;
}
export const PreludeEditorForms = registerPlugin<PreludeEditorFormsPlugin>("PreludeEditorForms");
const copy = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const safely = (fn: () => void) => { try { fn(); } catch { /* Consumer callback owns its errors. */ } };
export function createEditorFormsTransport(plugin: PreludeEditorFormsPlugin = PreludeEditorForms): MountNativeEditorForms {
  let tail = Promise.resolve();
  let latest: { dispose(): Promise<void> } | null = null;
  function enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const result = tail.then(fn); tail = result.then(() => {}, () => {}); return result;
  }
  return async (input, callbacks) => {
    if (!isEditorFormsState(input)) throw new TypeError("Invalid native EditorForms state");
    if (typeof crypto.randomUUID !== "function") return null;
    const initial = copy(input), ownerId = crypto.randomUUID();
    const previous = latest?.dispose();
    let closed = false, ready = false, attempted = false, unsupported = false, revision = 1;
    let presentation: EditorFormsPresentation = { ownerId, revision, draftId: initial.draft.draftId, active: false, sheet: 0 };
    let buffered: EditorFormsPresentation | null = null;
    let updating = false;

    let receive: (value: unknown) => void = () => {};
    const handles: PluginListenerHandle[] = [], seen = new Set<string>();
    let cleanupPromise: Promise<void> | undefined, disposePromise: Promise<void> | undefined;
    const cleanup = () => cleanupPromise ??= (async () => {
      closed = true; ready = false;
      if (latest === owner) latest = null;
      const failures: unknown[] = [];
      if (attempted) try { await plugin.deactivate({ ownerId }); } catch (error) { if (!unsupported) failures.push(error); }
      const removals = await Promise.allSettled(handles.map(h => h.remove()));
      removals.forEach(r => { if (r.status === "rejected") failures.push(r.reason); });
      if (failures.length) throw Object.assign(new Error("Native EditorForms cleanup failed"), { cause: failures });
    })();
    const owner = { dispose() { closed = true; ready = false; return disposePromise ??= enqueue(cleanup); } };
    latest = owner;
    function publish(value: EditorFormsPresentation) {
      // The sheet's reach matters to the canvas as much as whether it is up
      const changed = presentation.active !== value.active || presentation.sheet !== value.sheet;
      presentation = copy(value);
      if (ready && changed) safely(() => callbacks.onPresentation(copy(value)));
    }
    function ack(value: unknown) {
      if (!isEditorFormsPresentation(value) || value.ownerId !== ownerId || value.revision !== revision || value.draftId !== initial.draft.draftId) throw new TypeError("Invalid native EditorForms acknowledgement");
      const result = buffered ?? value; buffered = null; return copy(result);
    }
    return enqueue(async () => {
      try {
        await previous;
        if (closed) { await cleanup(); return null; }
        handles.push(await plugin.addListener("presentation", (value: unknown) => {
          if (closed || !isEditorFormsPresentation(value) || value.ownerId !== ownerId || value.revision !== revision || value.draftId !== initial.draft.draftId) return;
          if (!ready || updating) buffered = copy(value); else publish(value);
        }));
        if (closed) { await cleanup(); return null; }
        receive = (value: unknown) => {
          if (closed || !isEditorFormsRequest(value) || value.ownerId !== ownerId || seen.has(value.requestId)) return;
          if (!ready) return;
          if (!presentation.active || value.command.form !== initial.form || value.command.intent.draftId !== initial.draft.draftId || value.command.intent.document?.documentId !== initial.draft.document?.documentId) return;
          // Bound the acquisition; never evict IDs and accidentally replay a write.
          if (seen.size >= 100000) { safely(() => callbacks.onPresentation({ ownerId, revision, draftId: initial.draft.draftId, active: false, sheet: 0 })); void owner.dispose().catch(() => {}); return; }
          seen.add(value.requestId);
          // Do not serialize awaiting a command: Back can await a decision whose
          // answer is another command. Only native mutations/results share the queue.
          void Promise.resolve().then(() => closed ? null : callbacks.onCommand(copy(value.command))).catch(error => ({ status: "failed" as const, error: String(error), state: initial })).then(result => {
            if (closed || result === null) return;
            if (!isEditorFormsResult(result)) result = { status: "failed", error: "Invalid EditorForms command result", state: initial };
            const detached = copy(result);
            return enqueue(async () => { if (!closed) await plugin.complete({ ownerId, requestId: value.requestId, result: detached }); });
          }).catch(() => { if (!closed) { safely(() => callbacks.onPresentation({ ownerId, revision, draftId: initial.draft.draftId, active: false, sheet: 0 })); void owner.dispose().catch(() => {}); } });
        };
        handles.push(await plugin.addListener("command", receive));
        if (closed) { await cleanup(); return null; }
        attempted = true;
        let reply: EditorFormsPresentation;
        try { reply = await plugin.activate({ ownerId, revision, state: initial }); }
        catch (error) { unsupported = !!error && typeof error === "object" && "code" in error && ["UNIMPLEMENTED", "UNAVAILABLE"].includes(String(error.code)); throw error; }
        if (closed) { await cleanup(); return null; }
        presentation = ack(reply); ready = true;

        return {
          presentation: copy(presentation),
          update(input) {
            if (closed) return Promise.reject(new Error("EditorForms session disposed"));
            if (!isEditorFormsState(input) || input.form !== initial.form || input.draft.draftId !== initial.draft.draftId || input.draft.document?.documentId !== initial.draft.document?.documentId) return Promise.reject(new TypeError("Invalid native EditorForms state"));
            const state = copy(input);
            return enqueue(async () => {
              try {
                if (closed) throw new Error("EditorForms session disposed");
                if (!Number.isSafeInteger(++revision)) throw new Error("EditorForms revision exhausted");
                updating = true; buffered = null;
                const reply = await plugin.update({ ownerId, revision, state });
                if (closed) throw new Error("EditorForms session disposed");
                publish(ack(reply)); return copy(presentation);
              } catch (error) {
                if (!closed) safely(() => callbacks.onPresentation({ ownerId, revision, draftId: initial.draft.draftId, active: false, sheet: 0 }));
                await cleanup(); throw error;
              } finally { updating = false; }
            });
          },
          dispose: owner.dispose,
        };
      } catch { await cleanup(); return null; }
    });
  };
}
