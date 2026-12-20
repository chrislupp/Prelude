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

import { useLayoutEffect, useRef, useState } from "react";
import { canMountEditor, mountEditor } from "../utils/desktop";
import type { NativeEditorState, NativeEditorSession, EditorPresentation, EditorSurfaceCommand, EditorSurfaceResult } from "../platform/preludeEditorContract";
const empty = { top: 0, right: 0, bottom: 0, left: 0 };
export function useNativeEditor(state: Omit<NativeEditorState, "revision">, execute: (command: EditorSurfaceCommand) => Promise<Omit<EditorSurfaceResult, "state">>) {
  const revision = useRef({ json: "", value: 0 });
  const json = JSON.stringify(state);
  const semantic = JSON.stringify({ ...state, canvas: undefined, editor: { ...state.editor, canvas: undefined }, tools: { ...state.tools, group: state.tools.group && { ...state.tools.group, preview: undefined } } });
  if (semantic !== revision.current.json) revision.current = { json: semantic, value: revision.current.value + 1 };
  const current: NativeEditorState = { ...state, revision: revision.current.value };
  const latest = useRef(current); latest.current = current;
  const handler = useRef(execute); handler.current = execute;
  const [presentation, setPresentation] = useState<EditorPresentation | null>(null);
  const pumpRef = useRef<(() => void) | null>(null);
  useLayoutEffect(() => { pumpRef.current?.(); }, [json]);
  useLayoutEffect(() => {
    setPresentation(null);
    if (!state.editor.document || !canMountEditor()) return;
    let live = true, dirty = false, pumping = false, scheduled = false, executing = false;
    let session: NativeEditorSession | null = null;
    const publish = (p: EditorPresentation) => { if (live) setPresentation(p); };
    const pump = async () => {
      dirty = true; if (!session || pumping) return; pumping = true;
      try { while (live && dirty) { dirty = false; publish(await session.update(latest.current)); } }
      catch { if (live) setPresentation(null); const failed = session; session = null; await failed?.dispose().catch(() => {}); }
      finally { pumping = false; }
    };
    const schedule = () => {
      dirty = true;
      if (scheduled) return;
      scheduled = true;
      // Parent layout effects reconcile the shared document snapshot after a
      // child renders. Never send that intermediate, mixed-revision render.
      queueMicrotask(() => { scheduled = false; if (live) void pump(); });
    };
    pumpRef.current = schedule;
    void mountEditor(latest.current, { onPresentation: publish, onCommand: async command => {
      let result: Omit<EditorSurfaceResult, "state"> = { status: "stale", error: null };
      if (live && command.surfaceId === latest.current.surfaceId && command.revision === latest.current.revision && !executing) {
        executing = true;
        try { result = await handler.current(command); }
        catch (error) { result = { status: "failed", error: error instanceof Error ? error.message : String(error) }; }
        finally { executing = false; }
      }
      return { status: result.status, error: result.error, state: latest.current };
    } }).then(acquired => {
      if (!live) { void acquired?.dispose().catch(() => {}); return; }
      session = acquired; if (session) publish(session.presentation);
      if (dirty) schedule();
    }).catch(() => { if (live) setPresentation(null); });
    return () => { live = false; pumpRef.current = null; void session?.dispose().catch(() => {}); };
  }, [state.surfaceId]);
  const active = presentation?.surfaceId === state.surfaceId && presentation.active;
  return { active: !!active, insets: active ? presentation.insets : empty };
}
