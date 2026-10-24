// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { createContext, useCallback, useContext, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Dispatch, ReactNode, SetStateAction } from "react";
import { convert } from "mdo-n2";
import type { N2Data } from "mdo-n2";
import { createEditorService } from "../application/editor";
import type { EditorService } from "../application/editor";
import { applyExtraFields } from "../utils/diagramFile";
import type { DiagramJSON } from "../utils/diagramFile";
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
    let cached: { documentId: string; revision: number; data: N2Data } | null = null;
    const readModel = () => {
      const state = latest.current.getDocumentState();
      if (!state) { cached = null; return null; }
      // The acknowledged render already owns the exact model (including diagnostic
      // irregularities conversion may normalize). Only reconstruct between renders.
      if (latest.current.documentId === state.documentId && latest.current.revision === state.revision) return latest.current.n2Data;
      if (!cached || cached.documentId !== state.documentId || cached.revision !== state.revision) {
        // This is the foundation's synchronous snapshot, including same-turn mutations.
        // Conversion is once per model revision, never per pan/zoom frame.
        const captured = latest.current.captureDocumentSnapshot();
        if (!captured) return null;
        const json = JSON.parse(captured.content) as DiagramJSON;
        const { data } = convert(json);
        applyExtraFields(data, json);
        cached = { documentId: captured.documentId, revision: captured.revision, data };
      }
      return cached.data;
    };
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
  useLayoutEffect(() => { service.refresh(); }, [service, diagram]);
  useNavigationGuard("editor", {
    // Exclude navigation-derived enablement: a transition must not invalidate itself.
    revision: () => {
      const state = service.getSnapshot();
      return JSON.stringify([latest.current.getDocumentState(), state.mode, state.selection, state.processDraft.steps, state.processDraft.arrowheads, state.modal, state.canvasAttached]);
    },
    blocked: () => service.getSnapshot().modal || service.getSnapshot().busy || latest.current.hasPendingDocumentSaves(),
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
