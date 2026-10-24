// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp
import { useLayoutEffect, useRef, useState } from "react";
import { canMountEditor, mountEditor } from "../utils/desktop";
import type { NativeEditorState, NativeEditorSession, EditorPresentation, EditorSurfaceCommand, EditorSurfaceResult } from "../platform/preludeEditorContract";
const empty = { top: 0, right: 0, bottom: 0, left: 0 };
export function useNativeEditor(state: Omit<NativeEditorState, "revision">, execute: (command: EditorSurfaceCommand) => Promise<Omit<EditorSurfaceResult, "state">>) {
  const revision = useRef({ json: "", value: 0 });
  const json = JSON.stringify(state);
  if (json !== revision.current.json) revision.current = { json, value: revision.current.value + 1 };
  const current: NativeEditorState = { ...state, revision: revision.current.value };
  const latest = useRef(current); latest.current = current;
  const handler = useRef(execute); handler.current = execute;
  const [presentation, setPresentation] = useState<EditorPresentation | null>(null);
  const pumpRef = useRef<(() => void) | null>(null);
  useLayoutEffect(() => { pumpRef.current?.(); }, [json]);
  useLayoutEffect(() => {
    setPresentation(null);
    if (!state.editor.document || !canMountEditor()) return;
    let live = true, dirty = false, pumping = false, executing = false;
    let session: NativeEditorSession | null = null;
    const publish = (p: EditorPresentation) => { if (live) setPresentation(p); };
    const pump = async () => {
      dirty = true; if (!session || pumping) return; pumping = true;
      try { while (live && dirty) { dirty = false; publish(await session.update(latest.current)); } }
      catch { if (live) setPresentation(null); const failed = session; session = null; await failed?.dispose().catch(() => {}); }
      finally { pumping = false; }
    };
    pumpRef.current = () => { void pump(); };
    void mountEditor(latest.current, { onPresentation: publish, onCommand: async command => {
      let result: Omit<EditorSurfaceResult, "state"> = { status: "stale", error: null };
      if (live && command.surfaceId === latest.current.surfaceId && command.revision === latest.current.revision && !executing) {
        executing = true;
        try { result = await handler.current(command); }
        catch (error) { result = { status: "failed", error: error instanceof Error ? error.message : String(error) }; }
        finally { executing = false; }
      }
      return { ...result, state: latest.current };
    } }).then(acquired => {
      if (!live) { void acquired?.dispose().catch(() => {}); return; }
      session = acquired; if (session) publish(session.presentation);
      if (dirty) void pump();
    }).catch(() => { if (live) setPresentation(null); });
    return () => { live = false; pumpRef.current = null; void session?.dispose().catch(() => {}); };
  }, [state.surfaceId]);
  const active = presentation?.surfaceId === state.surfaceId && presentation.active;
  return { active: !!active, insets: active ? presentation.insets : empty };
}
