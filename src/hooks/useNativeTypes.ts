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
import { canMountTypes, mountTypes } from "../utils/desktop";
import type { NativeTypesState, NativeTypesSession, TypesPresentation, TypesCommand, TypesResult } from "../platform/preludeTypesContract";
const empty = { top: 0, right: 0, bottom: 0, left: 0 };
export function useNativeTypes(state: Omit<NativeTypesState, "revision">, execute: (command: TypesCommand) => Promise<Omit<TypesResult, "state">>) {
  const revision = useRef({ json: "", value: 0 });
  const json = JSON.stringify(state);
  if (json !== revision.current.json) revision.current = { json, value: revision.current.value + 1 };
  const current: NativeTypesState = { ...state, revision: revision.current.value };
  const latest = useRef(current); latest.current = current;
  const handler = useRef(execute); handler.current = execute;
  const [presentation, setPresentation] = useState<TypesPresentation | null>(null);
  const pumpRef = useRef<(() => void) | null>(null);
  useLayoutEffect(() => { pumpRef.current?.(); }, [json]);
  useLayoutEffect(() => {
    setPresentation(null);
    if (!state.document || !canMountTypes()) return;
    let live = true, dirty = false, pumping = false, executing = false;
    let session: NativeTypesSession | null = null;
    const publish = (p: TypesPresentation) => { if (live) setPresentation(p); };
    const pump = async () => {
      dirty = true; if (!session || pumping) return; pumping = true;
      try { while (live && dirty) { dirty = false; publish(await session.update(latest.current)); } }
      catch { if (live) setPresentation(null); const failed = session; session = null; await failed?.dispose().catch(() => {}); }
      finally { pumping = false; }
    };
    pumpRef.current = () => { void pump(); };
    void mountTypes(latest.current, { onPresentation: publish, onCommand: async command => {
      let result: Omit<TypesResult, "state"> = { status: "stale", error: null };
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
  }, [state.surfaceId]);
  const active = presentation?.surfaceId === state.surfaceId && presentation.active;
  return { active: !!active, insets: active ? presentation.insets : empty };
}
