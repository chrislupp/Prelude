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

import { createContext, useCallback, useContext, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Dispatch, ReactNode, SetStateAction } from "react";
import type { N2Data } from "mdo-n2";
import { createEditorService } from "../application/editor";
import type { EditorService } from "../application/editor";
import { analyzeDiagram, problemCounts, problemsFromOpenWarnings } from "../utils/diagnostics";
import { hasFileStorage } from "../utils/desktop";
import { useDiagram } from "./DiagramContext";
import { useNavigation, useNavigationGuard } from "./NavigationContext";

const EditorContext = createContext<EditorService | null>(null);

/** Mount inside DiagramProvider + NavigationProvider, outside Routes/native presentation. */
export function EditorProvider({ children }: { children: ReactNode }) {
  const diagram = useDiagram();
  const navigation = useNavigation();
  const latest = useRef(diagram);
  latest.current = diagram;
  const [service] = useState(() => {
    const readModel = () => latest.current.getCurrentModel();
    let countsCache: { data: N2Data | null; warnings: unknown; dropped: unknown; dismissed: unknown; counts: ReturnType<typeof problemCounts> & { note: number } } | null = null;
    return createEditorService({
      getDocumentState: () => latest.current.getDocumentState(),
      isDocumentCurrent: version => latest.current.isDocumentCurrent(version),
      readModel,
      history: () => latest.current.getHistoryState(),
      saveDocument: saveAs => latest.current.saveDocument(saveAs),
      hasPendingDocumentSaves: () => latest.current.hasPendingDocumentSaves(),
      undo: () => latest.current.undo(), redo: () => latest.current.redo(),
      addProcess: (steps, arrow) => latest.current.addProcess(steps, arrow),
      wrapInContainer: (ids, type, name, id) => latest.current.wrapInContainer(ids, type, name, id),
      canSaveGroup: hasFileStorage,
      problemCounts: () => {
        const { openWarnings: warnings, openDropped: dropped, dismissedOpenWarnings: dismissed } = latest.current;
        const data = readModel();
        if (!countsCache || countsCache.data !== data || countsCache.warnings !== warnings || countsCache.dropped !== dropped || countsCache.dismissed !== dismissed) {
          const problems = [...analyzeDiagram(data), ...problemsFromOpenWarnings(warnings, data, dropped, dismissed)];
          countsCache = { data, warnings, dropped, dismissed, counts: { ...problemCounts(problems), note: problems.filter(problem => problem.severity === "note").length } };
        }
        return countsCache.counts;
      },
      navigation,
    });
  });
  useLayoutEffect(() => diagram.subscribeDocumentSaves(service.refresh), [service, diagram.subscribeDocumentSaves]);
  useLayoutEffect(() => { service.refresh(); }, [service, diagram]);
  useNavigationGuard("editor", {
    // Exclude navigation-derived enablement: a transition must not invalidate itself.
    revision: () => {
      const state = service.getSnapshot();
      return JSON.stringify([latest.current.getDocumentState(), state.mode, state.selection, state.processDraft.steps, state.processDraft.arrowheads, state.modal, state.canvasAttached]);
    },
    blocked: () => service.isNavigationBlocked(),
  });
  // Defer disposal by one microtask so React StrictMode's effect replay retains the service.
  const lifetime = useRef(0);
  useLayoutEffect(() => {
    const generation = ++lifetime.current;
    return () => { queueMicrotask(() => { if (lifetime.current === generation) service.dispose(); }); };
  }, [service]);
  return <EditorContext.Provider value={service}>{children}</EditorContext.Provider>;
}

export function useOptionalEditor() { return useContext(EditorContext); }
export function useEditor(): EditorService {
  const service = useOptionalEditor();
  if (!service) throw new Error("useEditor must be used within an EditorProvider");
  return service;
}
export function useEditorSnapshot() {
  const service = useEditor();
  return useSyncExternalStore(service.subscribe, service.getSnapshot);
}

/** Local form/popup refs must block same-turn commands before React commits. */
export function useEditorSceneState<T>(initial: T): [T, Dispatch<SetStateAction<T>>, { current: T }] {
  const [state, setState] = useState(initial);
  const current = useRef(state);
  const editor = useEditor();
  const set = useCallback<Dispatch<SetStateAction<T>>>((value) => {
    const next = typeof value === "function" ? (value as (previous: T) => T)(current.current) : value;
    current.current = next;
    setState(next);
    editor.refresh();
  }, [editor]);
  return [state, set, current];
}
