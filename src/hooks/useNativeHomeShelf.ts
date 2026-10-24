// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp
import { useLayoutEffect, useRef, useState } from "react";
import { canMountHomeShelf, mountHomeShelf } from "../utils/desktop";
import type { NativeHomeShelfState, NativeHomeShelfSession, HomeShelfPresentation, HomeShelfCommand, HomeShelfResult } from "../platform/preludeHomeShelfContract";
const empty = { top: 0, right: 0, bottom: 0, left: 0 };
export function useNativeHomeShelf(enabled: boolean, state: Omit<NativeHomeShelfState, "revision">, execute: (command: HomeShelfCommand) => Promise<Omit<HomeShelfResult, "state">>) {
  const revision = useRef({ json: "", value: 0 });
  const json = JSON.stringify(state);
  const semantic = JSON.stringify([state.recent.map(r => r.id), state.recovery.map(r => r.id), state.busy, state.error, state.crash]);
  if (semantic !== revision.current.json) revision.current = { json: semantic, value: revision.current.value + 1 };
  const current: NativeHomeShelfState = { ...state, revision: revision.current.value };
  const latest = useRef(current); latest.current = current;
  const handler = useRef(execute); handler.current = execute;
  const [presentation, setPresentation] = useState<HomeShelfPresentation | null>(null);
  const pumpRef = useRef<(() => void) | null>(null);
  useLayoutEffect(() => { pumpRef.current?.(); }, [json]);
  useLayoutEffect(() => {
    setPresentation(null);
    if (!enabled || !canMountHomeShelf()) return;
    let live = true, dirty = false, pumping = false, executing = false;
    let session: NativeHomeShelfSession | null = null;
    const publish = (p: HomeShelfPresentation) => { if (live) setPresentation(p); };
    const pump = async () => {
      dirty = true; if (!session || pumping) return; pumping = true;
      try { while (live && dirty) { dirty = false; publish(await session.update(latest.current)); } }
      catch { if (live) setPresentation(null); const failed = session; session = null; await failed?.dispose().catch(() => {}); }
      finally { pumping = false; }
    };
    pumpRef.current = () => { void pump(); };
    void mountHomeShelf(latest.current, { onPresentation: publish, onCommand: async command => {
      let result: Omit<HomeShelfResult, "state"> = { status: "stale", error: null };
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
      if (dirty) void pump();
    }).catch(() => { if (live) setPresentation(null); });
    return () => { live = false; pumpRef.current = null; void session?.dispose().catch(() => {}); };
  }, [state.surfaceId, enabled]);
  const active = enabled && presentation?.surfaceId === state.surfaceId && presentation.active;
  return { active: !!active, insets: active ? presentation.insets : empty };
}
