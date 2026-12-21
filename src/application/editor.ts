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

import { buildVisibilityMap } from "mdo-n2";
import type { N2Data } from "mdo-n2";
import type { DocumentState, DocumentVersion, DocumentSaveResult } from "./document";
import type { NavigationService } from "./navigation";
import type { EditorSceneFormsAdapter } from "./editorCanvas";
import { snapshotGroup } from "../utils/groupSnapshot";
import type { GroupSnapshot } from "../utils/groupSnapshot";
import { CONTAINER_TYPES, walkElements } from "../utils/elementTree";
import { isProcessStep, mergeRepeats, stepsFor } from "../utils/processSteps";

export type EditorMode = "pan" | "select" | "connections" | "processes" | "export";
export interface EditorItem { readonly id: string; readonly name: string }
export interface EditorCanvasSummary {
  readonly zoom: number | null;
  readonly activeViewId: string | null;
}
/** Private in-process adapter; never sent over a native bridge. */
export interface EditorCanvasAdapter extends EditorSceneFormsAdapter {
  readonly documentId: string | null;
  readonly summary: () => EditorCanvasSummary;
  readonly requestSaveGroup?: (snapshot: GroupSnapshot) => void;
}
export interface EditorDependencies {
  readonly getDocumentState: () => DocumentState | null;
  readonly isDocumentCurrent: (version: DocumentVersion) => boolean;
  /** Reads the current synchronous document, not React's previous model. */
  readonly readModel: () => N2Data | null;
  readonly history: () => { canUndo: boolean; canRedo: boolean };
  readonly saveDocument: (saveAs?: boolean) => Promise<DocumentSaveResult | null>;
  readonly hasPendingDocumentSaves: () => boolean;
  readonly undo: () => void;
  readonly redo: () => void;
  readonly addProcess: (steps: string[], arrow: boolean) => void;
  readonly wrapInContainer: (ids: string[], type: "group" | "partition", name: string, id: string) => void;
  readonly canSaveGroup: () => boolean;
  readonly problemCounts: () => { error: number; warning: number; note: number };
  readonly navigation: NavigationService;
}
export interface EditorSnapshot {
  readonly schemaVersion: 1;
  readonly stateRevision: number;
  readonly document: (DocumentVersion & { readonly label: string; readonly dirty: boolean; readonly savedRevision: number | null }) | null;
  readonly mode: EditorMode;
  readonly enabled: boolean;
  readonly canvasAttached: boolean;
  readonly modal: boolean;
  readonly busy: boolean;
  readonly error: string | null;
  readonly canSave: boolean;
  readonly canSaveAs: boolean;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly canSetMode: boolean;
  readonly canNavigate: boolean;
  readonly selection: readonly EditorItem[];
  readonly canWrapGroup: boolean;
  readonly canWrapPartition: boolean;
  readonly savableGroupId: string | null;
  readonly canSaveGroup: boolean;
  readonly processDraft: { readonly steps: readonly (EditorItem & { readonly occurrence: number })[]; readonly arrowheads: boolean; readonly canCommit: boolean };
  readonly problems: { readonly open: boolean; readonly counts: { readonly error: number; readonly warning: number; readonly note: number }; readonly canToggle: boolean };
  readonly views: { readonly open: boolean; readonly canToggle: boolean };
  readonly canvas: EditorCanvasSummary;
}
export type EditorCommand =
  | { readonly kind: "save" | "saveAs" | "undo" | "redo" | "clearSelection" | "requestSaveGroup" | "toggleProblems" | "toggleViews" | "cancelProcess" | "commitProcess" | "trimProcess" }
  | { readonly kind: "setMode"; readonly mode: EditorMode }
  | { readonly kind: "navigate"; readonly to: "home" | "settings" | "types" }
  | { readonly kind: "toggleSelection" | "deselect" | "addProcessStep"; readonly elementId: string }
  | { readonly kind: "saveGroup"; readonly elementId: string }
  | { readonly kind: "wrap"; readonly type: "group" | "partition" }
  | { readonly kind: "removeProcessStep"; readonly occurrence: number }
  | { readonly kind: "setProcessArrowheads"; readonly value: boolean };
/** Required even for DOM commands; local callers capture immediately before dispatch. */
export interface EditorIntent {
  readonly document: DocumentVersion | null;
  readonly stateRevision: number;
  readonly command: EditorCommand;
}
export interface EditorResult {
  readonly status: "applied" | "unchanged" | "blocked" | "stale" | "cancelled" | "failed" | "invalid";
  readonly document: DocumentVersion | null;
  readonly stateRevision: number;
  readonly error: string | null;
}
export interface EditorService {
  readonly getSnapshot: () => EditorSnapshot;
  readonly subscribe: (listener: () => void) => () => void;
  readonly refresh: () => void;
  /** Live in-process guard read; never publishes or includes navigation's own lock. */
  readonly isNavigationBlocked: () => boolean;
  readonly intent: (command: EditorCommand) => EditorIntent;
  readonly dispatch: (intent: EditorIntent) => Promise<EditorResult>;
  readonly registerCanvas: (adapter: EditorCanvasAdapter) => () => void;
  readonly dispose: () => void;
}

const modes = new Set<unknown>(["pan", "select", "connections", "processes", "export"]);
/** Runtime boundary accepts only exact, typed JSON shapes. No callbacks or model payloads. */
export function isEditorIntent(value: unknown): value is EditorIntent {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  const exact = (o: Record<string, unknown>, keys: string[]) => Object.keys(o).length === keys.length && keys.every(k => Object.prototype.hasOwnProperty.call(o, k));
  if (!exact(v, ["document", "stateRevision", "command"]) || !Number.isSafeInteger(v.stateRevision) || (v.stateRevision as number) < 0) return false;
  if (v.document !== null) {
    if (!v.document || typeof v.document !== "object") return false;
    const d = v.document as Record<string, unknown>;
    if (!exact(d, ["documentId", "revision"]) || typeof d.documentId !== "string" || !d.documentId || !Number.isSafeInteger(d.revision) || (d.revision as number) < 0) return false;
  }
  if (!v.command || typeof v.command !== "object") return false;
  const c = v.command as Record<string, unknown>;
  switch (c.kind) {
    case "save": case "saveAs": case "undo": case "redo": case "clearSelection": case "requestSaveGroup": case "toggleProblems": case "toggleViews": case "cancelProcess": case "commitProcess": case "trimProcess": return exact(c, ["kind"]);
    case "setMode": return exact(c, ["kind", "mode"]) && modes.has(c.mode);
    case "navigate": return exact(c, ["kind", "to"]) && ["home", "settings", "types"].includes(c.to as string);
    case "toggleSelection": case "deselect": case "addProcessStep": case "saveGroup": return exact(c, ["kind", "elementId"]) && typeof c.elementId === "string" && c.elementId.length > 0;
    case "wrap": return exact(c, ["kind", "type"]) && (c.type === "group" || c.type === "partition");
    case "removeProcessStep": return exact(c, ["kind", "occurrence"]) && Number.isSafeInteger(c.occurrence) && (c.occurrence as number) >= 0;
    case "setProcessArrowheads": return exact(c, ["kind", "value"]) && typeof c.value === "boolean";
    default: return false;
  }
}

function freeze<T>(value: T): T {
  if (value && typeof value === "object") { Object.values(value).forEach(freeze); Object.freeze(value); }
  return value;
}
const reuse = <T>(next: T, previous: T | undefined): T => previous !== undefined && JSON.stringify(next) === JSON.stringify(previous) ? previous : next;
const versionOf = (state: DocumentState | null): DocumentVersion | null => state ? { documentId: state.documentId, revision: state.revision } : null;

export function createEditorService(deps: EditorDependencies): EditorService {
  let mode: EditorMode = "pan";
  let selection: string[] = [];
  let steps: string[] = [];
  let arrowheads = true;
  let problemsOpen = false;
  let viewsOpen = false;
  let error: string | null = null;
  let operation: object | null = null;
  let canvas: { adapter: EditorCanvasAdapter; owner: object } | null = null;
  let documentId = deps.getDocumentState()?.documentId ?? null;
  let disposed = false;
  let revision = 0;
  let snapshot: EditorSnapshot;
  let refreshing = false;
  let unsubscribeNavigation: (() => void) | null = null;
  const listeners = new Set<() => void>();
  const currentCanvas = () => canvas?.adapter.documentId === documentId ? canvas.adapter : null;

  const refresh = () => {
    if (disposed || refreshing) return;
    refreshing = true;
    try {
      const state = deps.getDocumentState();
      if ((state?.documentId ?? null) !== documentId) {
        documentId = state?.documentId ?? null;
        mode = "pan"; selection = []; steps = []; arrowheads = true;
        problemsOpen = false; viewsOpen = false; error = null; operation = null;
        canvas?.adapter.reset();
      }
      const data = state ? deps.readModel() : null;
      const entries = data ? walkElements(data.disciplines).map(({ el }) => el) : [];
      const visible = data ? buildVisibilityMap(data.disciplines) : new Map<string, string>();
      selection = selection.filter(id => visible.get(id) === id);
      steps = mergeRepeats(steps.filter(id => entries.some(el => el.id === id && isProcessStep(el))));
      const adapter = currentCanvas();
      const modal = adapter?.blocked() ?? false;
      const busy = operation !== null || deps.hasPendingDocumentSaves();
      const enabled = (!!adapter || deps.navigation.getSnapshot().route === "/diagram") && !modal && !busy && !deps.navigation.getSnapshot().busy;
      const attached = !!adapter;
      const selected = entries.filter(el => selection.includes(el.id)).map(el => ({ id: el.id, name: el.name }));
      const groupId = selection.length === 1 && entries.some(el => el.id === selection[0] && CONTAINER_TYPES.has(el.type)) ? selection[0] : null;
      const history = deps.history();
      const canSave = enabled && !!state && !state.isTutorial;
      const body = {
        schemaVersion: 1 as const,
        document: state ? { ...versionOf(state)!, label: state.filePath?.split(/[\\/]/).pop() || "Untitled", dirty: state.dirty, savedRevision: state.savedRevision } : null,
        mode, enabled, canvasAttached: attached, modal, busy, error,
        canSave, canSaveAs: canSave,
        canUndo: enabled && (mode === "processes" && steps.length > 0 || history.canUndo),
        canRedo: enabled && history.canRedo,
        canSetMode: enabled && attached,
        canNavigate: enabled,
        selection: reuse(selected as readonly EditorItem[], snapshot?.selection),
        canWrapGroup: enabled && mode === "select" && selection.length > 0,
        canWrapPartition: enabled && mode === "select" && selection.length > 0,
        savableGroupId: groupId,
        canSaveGroup: enabled && mode === "select" && !!groupId && deps.canSaveGroup() && !!adapter?.requestSaveGroup,
        processDraft: reuse({ steps: reuse(steps.map((id, occurrence) => ({ id, name: entries.find(el => el.id === id)?.name ?? id, occurrence })) as EditorSnapshot["processDraft"]["steps"], snapshot?.processDraft.steps), arrowheads, canCommit: enabled && mode === "processes" && steps.length >= 2 }, snapshot?.processDraft),
        problems: { open: problemsOpen, counts: { ...deps.problemCounts() }, canToggle: enabled && attached },
        views: { open: viewsOpen, canToggle: enabled && attached && mode !== "export" },
        canvas: adapter ? { ...adapter.summary() } : { zoom: null, activeViewId: null },
      };
      if (snapshot && JSON.stringify(body) === JSON.stringify({ ...snapshot, stateRevision: undefined })) return;
      // Camera readouts are presentation updates, not a new command target.
      // Native round trips must remain usable while a pan/morph is settling.
      const changedCommandState = !snapshot || JSON.stringify({ ...body, canvas: undefined }) !== JSON.stringify({ ...snapshot, stateRevision: undefined, canvas: undefined });
      snapshot = freeze({ ...body, stateRevision: changedCommandState ? ++revision : revision });
    } finally { refreshing = false; }
    [...listeners].forEach(listener => listener());
  };
  const setMode = (next: EditorMode) => {
    mode = next;
    if (next !== "select") selection = [];
    if (next !== "processes") steps = [];
    if (next === "export") { problemsOpen = false; viewsOpen = false; }
  };
  const result = (status: EditorResult["status"], message: string | null = null): EditorResult => {
    refresh();
    return freeze({ status, document: versionOf(deps.getDocumentState()), stateRevision: snapshot.stateRevision, error: message });
  };
  const service: EditorService = {
    getSnapshot: () => snapshot,
    subscribe: listener => {
      if (disposed) return () => {};
      listeners.add(listener);
      unsubscribeNavigation ??= deps.navigation.subscribe(refresh);
      // Router layout effects can acknowledge a transition before React installs
      // this external-store subscription. Publish that missed state now.
      refresh();
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) { unsubscribeNavigation?.(); unsubscribeNavigation = null; }
      };
    },
    refresh,
    isNavigationBlocked: () => disposed || deps.hasPendingDocumentSaves() ||
      ((deps.getDocumentState()?.documentId ?? null) === documentId &&
        (operation !== null || (currentCanvas()?.blocked() ?? false))),
    intent: command => { refresh(); return { document: versionOf(deps.getDocumentState()), stateRevision: snapshot.stateRevision, command }; },
    dispatch: async intent => {
      if (disposed) return result("blocked");
      if (!isEditorIntent(intent)) return result("invalid");
      refresh();
      if (intent.stateRevision !== snapshot.stateRevision || (intent.document ? !deps.isDocumentCurrent(intent.document) : deps.getDocumentState() !== null)) return result("stale");
      if (!snapshot.enabled) return result("blocked");
      const c = intent.command;
      const before = snapshot.stateRevision;
      try {
        switch (c.kind) {
          case "save": case "saveAs": {
            if (!intent.document || !snapshot.canSave) return result("blocked");
            const token = {}; operation = token; error = null; refresh();
            let status: EditorResult["status"] = "applied";
            let message: string | null = null;
            try {
              const saved = await deps.saveDocument(c.kind === "saveAs");
              status = disposed || deps.getDocumentState()?.documentId !== intent.document.documentId ? "stale" : saved ? "applied" : "cancelled";
            } catch (err) {
              if (disposed || deps.getDocumentState()?.documentId !== intent.document.documentId) status = "stale";
              else { message = err instanceof Error ? err.message : String(err); error = message; status = "failed"; }
            } finally { if (operation === token) { operation = null; refresh(); } }
            return result(status, message);
          }
          case "navigate": {
            const to = { home: "/", settings: "/settings", types: "/types" } as const;
            const status = await deps.navigation.request({ kind: "route", to: to[c.to] });
            return result(status === "committed" ? "applied" : status);
          }
          // Both availability and history mutations read the foundation's synchronous refs.
          case "undo": if (mode === "processes" && steps.length) steps = steps.slice(0, -1); else deps.undo(); break;
          case "redo": deps.redo(); break;
          case "setMode": if (!currentCanvas()) return result("blocked"); setMode(c.mode); break;
          case "clearSelection": selection = []; break;
          case "deselect": selection = selection.filter(id => id !== c.elementId); break;
          case "toggleSelection": {
            if (mode !== "select") return result("blocked");
            const data = deps.readModel();
            if (!data || buildVisibilityMap(data.disciplines).get(c.elementId) !== c.elementId) return result("stale");
            selection = selection.includes(c.elementId) ? selection.filter(id => id !== c.elementId) : [...selection, c.elementId]; break;
          }
          case "wrap": {
            if (!snapshot.canWrapGroup) return result("blocked");
            const entries = walkElements(deps.readModel()!.disciplines);
            let n = 1; while (entries.some(({ el }) => el.id === `${c.type}_${n}`)) n++;
            deps.wrapInContainer([...selection], c.type, `${c.type === "group" ? "Group" : "Partition"} ${n}`, `${c.type}_${n}`);
            selection = []; break;
          }
          case "requestSaveGroup": case "saveGroup": {
            const id = c.kind === "saveGroup" ? c.elementId : snapshot.savableGroupId;
            const adapter = currentCanvas();
            if ((c.kind === "requestSaveGroup" && mode !== "select") || mode === "export" || !id || !deps.canSaveGroup() || !adapter?.requestSaveGroup || !CONTAINER_TYPES.has(deps.readModel()?.findElement(id)?.type ?? "")) return result("blocked");
            const group = snapshotGroup(deps.readModel()!, id);
            if (!group) return result("stale");
            adapter.requestSaveGroup(group); return result("applied");
          }
          case "toggleProblems":
            if (!snapshot.problems.canToggle) return result("blocked");
            if (mode === "export") setMode("pan");
            problemsOpen = !problemsOpen; if (problemsOpen) viewsOpen = false; break;
          case "toggleViews":
            if (!snapshot.views.canToggle) return result("blocked");
            viewsOpen = !viewsOpen; if (viewsOpen) problemsOpen = false; break;
          case "addProcessStep": {
            if (mode !== "processes") return result("blocked");
            const el = deps.readModel()?.findElement(c.elementId);
            if (!el) return result("stale");
            steps = mergeRepeats([...steps, ...stepsFor(el)]); break;
          }
          case "removeProcessStep":
            if (mode !== "processes") return result("blocked");
            if (c.occurrence >= steps.length) return result("stale");
            steps = mergeRepeats(steps.filter((_, i) => i !== c.occurrence)); break;
          case "trimProcess": if (mode !== "processes") return result("blocked"); steps = steps.slice(0, -1); break;
          case "cancelProcess": if (mode !== "processes") return result("blocked"); steps = []; break;
          case "commitProcess": if (!snapshot.processDraft.canCommit) return result("blocked"); deps.addProcess([...steps], arrowheads); steps = []; break;
          case "setProcessArrowheads": if (mode !== "processes") return result("blocked"); arrowheads = c.value; break;
        }
        refresh();
        return result(snapshot.stateRevision === before ? "unchanged" : "applied");
      } catch (err) { const message = err instanceof Error ? err.message : String(err); error = message; return result("failed", message); }
    },
    registerCanvas: adapter => {
      // Reconcile replacement while the previous scene's reset is still reachable.
      refresh();
      const owner = {}; canvas = { adapter, owner }; refresh();
      return () => {
        if (canvas?.owner !== owner) return;
        // React cleans up document-keyed effects before installing their replacements.
        refresh();
        // A refresh listener may have installed a newer scene in the meantime.
        if (canvas?.owner === owner) { canvas = null; refresh(); }
      };
    },
    dispose: () => { disposed = true; canvas = null; operation = null; listeners.clear(); unsubscribeNavigation?.(); unsubscribeNavigation = null; },
  };
  refresh();
  return service;
}
