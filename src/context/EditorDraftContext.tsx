// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { createContext, useContext, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import { createElementDraft } from "../application/elementDraft";
import { createConnectionDraft } from "../application/connectionDraft";
import { createProcessDraft } from "../application/processDraft";
import type { DraftDependencies } from "../application/editorDraft";
import { useDiagram } from "./DiagramContext";
import { useOptionalEditor } from "./EditorContext";
import { useNavigationGuard } from "./NavigationContext";

export interface EditorDrafts {
  element: ReturnType<typeof createElementDraft>;
  connection: ReturnType<typeof createConnectionDraft>;
  process: ReturnType<typeof createProcessDraft>;
  isOpen(): boolean;
  refresh(): void;
}
const Context = createContext<EditorDrafts | null>(null);
/** One owner inside Diagram/Navigation/Editor providers, outside Routes and DOM/native presenters. */
export function EditorDraftProvider({ children }: { children: ReactNode }) {
  const diagram = useDiagram(); const editor = useOptionalEditor();
  const latest = useRef(diagram); latest.current = diagram;
  const [drafts] = useState<EditorDrafts>(() => {
    const deps: DraftDependencies = {
      getCurrentModel: () => latest.current.getCurrentModel(),
      getDocumentState: () => latest.current.getDocumentState(),
      isDocumentCurrent: v => latest.current.isDocumentCurrent(v),
      addElement: (...args) => latest.current.addElement(...args),
      updateElementById: (...args) => latest.current.updateElementById(...args),
      moveElement: (...args) => latest.current.moveElement(...args),
      unlinkElement: (...args) => latest.current.unlinkElement(...args),
      addConnectionAutoVars: (...args) => latest.current.addConnectionAutoVars(...args),
      removeConnections: (...args) => latest.current.removeConnections(...args),
      updateProcess: (...args) => latest.current.updateProcess(...args),
      removeProcess: (...args) => latest.current.removeProcess(...args),
    };
    const element = createElementDraft(deps), connection = createConnectionDraft(deps), process = createProcessDraft(deps);
    const all = [element, connection, process];
    return { element, connection, process, isOpen: () => all.some(c => { const s = c.getSnapshot(); return s.open && s.document?.documentId === deps.getDocumentState()?.documentId; }), refresh: () => all.forEach(c => c.refresh()) };
  });
  useLayoutEffect(() => { drafts.refresh(); }, [drafts, diagram]);
  useLayoutEffect(() => {
    const cleanups = [drafts.element, drafts.connection, drafts.process].map(c => c.subscribe(() => editor?.refresh()));
    return () => cleanups.forEach(cleanup => cleanup());
  }, [drafts, editor]);
  useNavigationGuard("editorDrafts", {
    revision: () => JSON.stringify([drafts.element.getSnapshot(), drafts.connection.getSnapshot(), drafts.process.getSnapshot()].map(s => [s.draftId, s.draftRevision, s.open])),
    blocked: () => drafts.isOpen(),
  });
  const lifetime = useRef(0);
  useLayoutEffect(() => {
    const generation = ++lifetime.current;
    return () => { queueMicrotask(() => {
      if (lifetime.current === generation) [drafts.element, drafts.connection, drafts.process].forEach(c => c.dispose());
    }); };
  }, [drafts]);
  return <Context.Provider value={drafts}>{children}</Context.Provider>;
}
export const useOptionalEditorDrafts = () => useContext(Context);
export function useEditorDrafts() {
  const drafts = useOptionalEditorDrafts();
  if (!drafts) throw new Error("useEditorDrafts requires EditorDraftProvider");
  return drafts;
}
export function useDraftSnapshot<S>(controller: { subscribe: (listener: () => void) => () => void; getSnapshot: () => S }) {
  return useSyncExternalStore(controller.subscribe, controller.getSnapshot);
}
