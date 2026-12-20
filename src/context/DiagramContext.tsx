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

import { createContext, useContext, useState, useCallback, useRef } from "react";
import type { ReactNode } from "react";
import { N2Data, N2Element, N2Template, convert } from "mdo-n2";
import type { N2Input } from "mdo-n2";
import { serializeN2Data, applyExtraFields } from "../utils/diagramFile";
import { applyInterface, managesInterface, connectionError, detachConfiguration, inactiveOf, reconcileConnections, projectInstance } from "../utils/configuredElements";
import { resolveConfiguration } from "../utils/configuration";
import type { Choices } from "../utils/configuration";
import { copyTemplate, definitionFor, setTemplateMetadata } from "../utils/templateMetadata";
import { pruneElementVersion, setElementVersion } from "../utils/elementVersion";
import type { TemplateMetadata } from "../utils/templateMetadata";
import type { DiagramJSON, SavedView, N2DataWithViews, N2ElementWithTab, GroupTabAnchor } from "../utils/diagramFile";
import { generateTemplateId, linkTemplate } from "../utils/diagramTemplates";
import { instantiateGroup } from "../utils/groupSnapshot";
import { isProcessStep, memberSteps, mergeRepeats, solverScope, withSolverLoop } from "../utils/processSteps";
import { relocate } from "../utils/elementMove";
import { CONTAINER_TYPES } from "../utils/elementTree";
import { numberedElementId } from "../utils/elementNaming";
import type { GroupFileJSON } from "../utils/groupSnapshot";
import { loopFeedback } from "../utils/diagnostics";
import type { DocumentVersion, DocumentState, DocumentSnapshot, DocumentSaveResult, SaveAcknowledgment } from "../application/document";
import { createDocumentSaveQueue } from "../application/documentSaves";
import { createIdentity } from "../utils/identity";
import type { DroppedConnection } from "../utils/diagnostics";

function cloneN2Data(original: N2Data): N2Data {
  return Object.assign(new N2Data(), original);
}

const MAX_HISTORY = 100;

// History uses the existing serializer, detached even for nested style fields.
const serializeSnapshot = (data: N2Data): DiagramJSON => JSON.parse(JSON.stringify(serializeN2Data(data)));

export interface DiagramContextValue {
  n2Data: N2Data | null;
  /**
   * IN-PROCESS READ-ONLY: reads the exact current model, including same-turn
   * changes before React renders. Mutate only through DiagramContext methods;
   * never send this model over a native wire. This is not a detached snapshot.
   */
  getCurrentModel: () => N2Data | null;
  /** Stays temporary after the guide closes, until the document is replaced. */
  openTutorial: (data: N2Data) => void;
  isTutorial: boolean;
  /**
   * Replaces the diagram and resets the dirty flag (use for new/open).
   * `openWarnings` are what mdo-n2 reported while converting the file.
   */
  setN2Data: (data: N2Data | null, openWarnings?: string[], openDropped?: DroppedConnection[]) => void;
  /**
   * mdo-n2's conversion warnings for the diagram last opened. They describe
   * what already happened on the way in, so edits and undo keep them; opening
   * another diagram or dismissing them clears them.
   */
  openWarnings: string[];
  /** The connections opening the file dropped, both ends included; see `droppedConnections`. */
  openDropped: DroppedConnection[];
  /** Indices into `openWarnings` dismissed one at a time. */
  dismissedOpenWarnings: number[];
  dismissOpenWarning: (index: number) => void;
  dismissOpenWarnings: () => void;
  filePath: string | null;
  setFilePath: (path: string | null, suggestedName?: string) => void;
  dirty: boolean;
  documentId: string | null;
  revision: number;
  savedRevision: number | null;
  getDocumentState: () => DocumentState | null;
  /** Check immediately before a synchronous command; never across an await. */
  isDocumentCurrent: (version: DocumentVersion) => boolean;
  captureDocumentSnapshot: () => DocumentSnapshot | null;
  /** Capture bytes and target now, then queue write/recents/acknowledgment. Null means no document or cancellation; I/O errors reject. */
  saveDocument: (saveAs?: boolean) => Promise<DocumentSaveResult | null>;
  /** Drains all editor/guard saves, including requests added while waiting; never rejects. */
  waitForDocumentSaves: () => Promise<void>;
  hasPendingDocumentSaves: () => boolean;
  /** Observe enqueue/settlement; read hasPendingDocumentSaves for current state. No initial call; listener errors are isolated. Cleanup is idempotent. */
  subscribeDocumentSaves: (listener: () => void) => () => void;
  /** Acknowledgment primitive. Save callers use saveDocument so writes and acknowledgments stay ordered. Never clears newer dirty edits. */
  markSaved: (snapshot: DocumentSnapshot, path: string) => SaveAcknowledgment;
  /** Marks the diagram as having unsaved changes: one restored from a recovery snapshot, whose changes never were saved. */
  markUnsaved: () => void;
  /**
   * `template` is the type to link to, given as the type itself rather than an
   * id: it may come from the library and not yet exist in this diagram, in
   * which case it is copied in as part of the same commit. `version` is the
   * version of that type chosen for the element; omitted, it follows the
   * type's default.
   */
  addElement: (name: string, id: string, type: string, index?: number, inputs?: string[], outputs?: string[], template?: N2Template, parentId?: string, version?: string, choices?: Choices) => void;
  removeElementById: (elementId: string) => void;
  /** Removes several elements as one edit, so one undo brings them all back. */
  removeElementsById: (elementIds: string[]) => void;
  /**
   * Updates an element anywhere in the tree; newParentId moves it (null = top
   * level, undefined = keep), and version sets the version of its type it uses
   * ("" follows the type's default, undefined = keep).
   */
  updateElementById: (elementId: string, name: string, id: string, type: string, inputs?: string[], outputs?: string[], newParentId?: string | null, version?: string, choices?: Choices) => void;
  /** Move to a gap after removal, or append when changing parents without a gap. */
  moveElement: (elementId: string, newParentId: string | null, index?: number) => void;
  /** Wraps sibling elements in a new group/partition placed where the first one was. */
  wrapInContainer: (elementIds: string[], type: "group" | "partition", name: string, id: string) => void;
  unwrapContainer: (elementId: string) => void;
  /**
   * Places a group saved in the library, ids renumbered around whatever the
   * diagram already uses. Returns the placed group's id, or null if the file
   * could not be read as a group.
   */
  insertGroup: (json: GroupFileJSON, index?: number, parentId?: string | null) => string | null;
  /** Toggles the collapsed state of a group/partition (no-op for other types). */
  toggleCollapsed: (elementId: string) => void;
  /** Docks a group/partition's name tab to a boundary slot (no-op otherwise). */
  setGroupTabAnchor: (elementId: string, anchor: GroupTabAnchor) => void;
  /** Saved views (camera + collapse state); persisted in the diagram file. */
  views: SavedView[];
  /** Adds a view and returns its generated id (null if there is no diagram). */
  addView: (name: string, transform: { k: number; x: number; y: number }, collapsedIds: string[]) => string | null;
  renameView: (viewId: string, name: string) => void;
  /** Recaptures an existing view's camera + collapse state. */
  updateView: (viewId: string, transform: { k: number; x: number; y: number }, collapsedIds: string[]) => void;
  removeView: (viewId: string) => void;
  /** Sets each container's collapsed flag to match the set exactly. Returns true if anything changed (and was committed). */
  applyViewCollapse: (collapsedIds: string[]) => boolean;
  addConnection: (sourceId: string, targetId: string, outputName: string, inputName: string) => void;
  /** Adds the connection, creating the output/input variables if they don't exist yet */
  addConnectionAutoVars: (sourceId: string, targetId: string, outputName: string, inputName: string) => void;
  removeConnection: (sourceId: string, targetId: string, outputName: string, inputName: string) => void;
  /** Removes several of one element's connections as a single undo step. */
  removeConnections: (sourceId: string, connections: { targetId: string; outputName: string; inputName: string }[]) => void;
  /**
   * Points an element's connections back at the element's current id. A
   * connection records its source id when it is made and the file is written
   * from that record, so after a rename they would be lost on reopen.
   */
  repairConnectionSources: (elementId: string) => void;
  /**
   * Removes one step from a process. Neighbours the removal brings together
   * are merged, since the same element twice in a row is never a sequence, and
   * a process left with fewer than two steps is removed.
   */
  removeProcessStep: (processIndex: number, stepIndex: number) => void;
  /**
   * Replaces a step that names a group or partition with the elements inside
   * it, in diagonal order. A process visits elements; a container is only the
   * boundary around them.
   */
  expandProcessStep: (processIndex: number, stepIndex: number) => void;
  /**
   * Gives every element but the first that has this id a fresh one of its
   * own. Whatever names the id — connections into it, process steps, views —
   * already resolves to the first, so it stays there; each renumbered element
   * keeps its own outgoing connections.
   */
  renumberDuplicates: (id: string) => void;
  /**
   * Adds a solver first in the container (null: the top level), wires the
   * loop's feedback through it, and makes every stretch of a process through
   * what it converges a loop through it — solver first, back to it after —
   * since a process that doesn't cycle shows a loop that never iterates. One
   * undo step. Returns the new solver's id.
   */
  addSolver: (containerId: string | null) => string | null;
  /** Routes the loop's feedback in the solver's container through it, replacing the direct feedback. */
  routeThroughSolver: (solverId: string, containerId: string | null) => void;
  /** Loops each stretch of the process through a container's elements through its solver: solver first, back to it after. */
  loopThroughSolver: (processIndex: number, solverId: string, containerId: string | null) => void;
  /** Declares variables a connection already uses on the element, as its outputs or inputs. */
  declareVariables: (elementId: string, side: "output" | "input", names: string[]) => void;
  updateConnection: (oldSourceId: string, oldTargetId: string, oldOutput: string, oldInput: string, newSourceId: string, newTargetId: string, newOutput: string, newInput: string) => void;
  addProcess: (steps: string[], arrow?: boolean) => void;
  removeProcess: (index: number) => void;
  updateProcess: (index: number, steps: string[], arrow?: boolean) => void;
  /** Returns the generated template id so callers can reveal the new row. */
  /** `metadata` is where the type comes from (origin, authors, license); every field is optional. */
  addTemplate: (name: string, type: string, inputs: string[], outputs: string[], metadata?: Partial<TemplateMetadata>) => string;
  /** Each field of `metadata` replaces the type's own ("" or [] clears it); a field left out is kept. */
  updateTemplate: (templateId: string, name: string, type: string, inputs: string[], outputs: string[], metadata?: Partial<TemplateMetadata>) => void;
  removeTemplate: (templateId: string) => void;
  unlinkElement: (elementId: string) => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  /** Reads history availability immediately, including before React renders a mutation. */
  getHistoryState: () => { canUndo: boolean; canRedo: boolean };
}

const DiagramContext = createContext<DiagramContextValue | null>(null);

function findAllElements(disciplines: N2Element[]): N2Element[] {
  const result: N2Element[] = [];
  const walk = (elems: N2Element[]) => {
    for (const el of elems) {
      result.push(el);
      walk(el.children);
    }
  };
  walk(disciplines);
  return result;
}

/** Returns the array (top-level or a container's children) holding the element. */
function findContainingArray(disciplines: N2Element[], elementId: string): N2Element[] | null {
  if (disciplines.some((e) => e.id === elementId)) return disciplines;
  for (const el of disciplines) {
    const found = findContainingArray(el.children, elementId);
    if (found) return found;
  }
  return null;
}

/**
 * Sends a loop's feedback through its solver instead of straight back up the
 * diagonal: the solver passes its guess to the element that takes the value,
 * and the element that computes it hands it back to the solver. Feed-forward
 * connections stay as they are. Driver-style connections carry one name on
 * both ends, so each leg is named for the variable at its element's end.
 */
function routeThroughSolver(data: N2Data, solver: N2Element, containerId: string | null) {
  const all = findAllElements(data.disciplines);
  for (const f of loopFeedback(data, containerId)) {
    const source = all.find((e) => e.id === f.sourceId);
    if (!source) continue;
    solver.addConnection(f.targetId, f.inputName, f.inputName);
    source.addConnection(solver.id, f.outputName, f.outputName);
    source.removeConnection(f.targetId, f.outputName, f.inputName);
  }
}

const cleanNames = (names: string[]) => [...new Set(names.map((v) => v.trim()).filter(Boolean))];

/**
 * Sets an element's variable lists, dropping only the connections whose
 * variable is gone: its own on a removed output, and other elements' into a
 * removed input.
 *
 * mdo-n2's removeInput/removeOutput can't do this. removeOutput drops every
 * connection on the name, so rebuilding the lists by removing and re-adding
 * each one wiped the element's couplings on every save of the editor (#34);
 * removeInput filters the element's own outgoing connections by input name,
 * and leaves the inbound ones it should drop.
 */
function setVariables(data: N2Data, el: N2Element, inputs: string[], outputs: string[]) {
  const nextIn = cleanNames(inputs);
  const nextOut = cleanNames(outputs);
  const droppedOut = new Set(el.outputs.filter((v) => !nextOut.includes(v)));
  const droppedIn = new Set(el.inputs.filter((v) => !nextIn.includes(v)));
  if (droppedOut.size > 0) el.conn = el.conn.filter((c) => !droppedOut.has(c.outputName));
  if (droppedIn.size > 0) {
    for (const other of findAllElements(data.disciplines)) {
      other.conn = other.conn.filter((c) => !(c.targetElementId === el.id && droppedIn.has(c.inputName)));
    }
  }
  el.inputs = nextIn;
  el.outputs = nextOut;
}

/**
 * Points everything that names an element by id at its new one (#35): the
 * source its own connections recorded when they were made — which is what the
 * file is written from — connections into it, process steps, and saved views.
 */
function renameReferences(data: N2Data, el: N2Element, oldId: string, newId: string) {
  for (const other of findAllElements(data.disciplines)) {
    for (const c of inactiveOf(other)) if (c.targetElementId === oldId) c.targetElementId = newId;
  }
  for (const c of el.conn) c.sourceElementId = newId;
  for (const other of findAllElements(data.disciplines)) {
    for (const c of other.conn) if (c.targetElementId === oldId) c.targetElementId = newId;
  }
  data.processes = data.processes.map((p) => (p.steps.includes(oldId) ? { ...p, steps: p.steps.map((s) => (s === oldId ? newId : s)) } : p));
  const withViews = data as N2DataWithViews;
  if (withViews.views) {
    withViews.views = withViews.views.map((v) =>
      v.collapsedIds.includes(oldId) ? { ...v, collapsedIds: v.collapsedIds.map((c) => (c === oldId ? newId : c)) } : v,
    );
  }
}

/**
 * Drops what still names elements that are gone (#35): connections into
 * them, process steps through them, and views collapsing them. A process
 * whose removed step brings the same element together twice merges it, and
 * one left with fewer than two steps goes, as removing a step does.
 */
function dropReferences(data: N2Data, removed: Set<string>) {
  for (const el of findAllElements(data.disciplines)) {
    el.conn = el.conn.filter((c) => !removed.has(c.targetElementId));
  }
  data.processes = data.processes
    .map((p) => ({ ...p, steps: mergeRepeats(p.steps.filter((s) => !removed.has(s))) }))
    .filter((p) => p.steps.length >= 2);
  const withViews = data as N2DataWithViews;
  if (withViews.views) {
    withViews.views = withViews.views.map((v) => ({ ...v, collapsedIds: v.collapsedIds.filter((c) => !removed.has(c)) }));
  }
}

export function DiagramProvider({ children }: { children: ReactNode }) {
  const [n2Data, _setN2Data] = useState<N2Data | null>(null);
  const [filePath, _setFilePath] = useState<string | null>(null);
  const [isTutorial, setIsTutorial] = useState(false);
  const [dirty, _setDirty] = useState(false);
  const [documentId, setDocumentId] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [savedRevision, setSavedRevision] = useState<number | null>(null);
  const currentRef = useRef<N2Data | null>(null);
  const getCurrentModel = useCallback(() => currentRef.current, []);
  const stateRef = useRef({ documentId: null as string | null, revision: 0, savedRevision: null as number | null, filePath: null as string | null, suggestedName: undefined as string | undefined, dirty: false, isTutorial: false });
  const lastDirtyRevision = useRef(0);

  const advanceRevision = useCallback(() => {
    stateRef.current.revision++;
    setRevision(stateRef.current.revision);
  }, []);
  const setDirty = useCallback((value: boolean) => {
    if (value && stateRef.current.isTutorial) return;
    stateRef.current.dirty = value;
    _setDirty(value);
  }, []);
  const setFilePath = useCallback((path: string | null, suggestedName?: string) => {
    stateRef.current.suggestedName = path ? undefined : suggestedName;
    stateRef.current.filePath = path;
    _setFilePath(path);
  }, []);
  const [openWarnings, setOpenWarnings] = useState<string[]>([]);
  const [openDropped, setOpenDropped] = useState<DroppedConnection[]>([]);
  const [dismissedOpenWarnings, setDismissedOpenWarnings] = useState<number[]>([]);

  // Undo/redo history: snapshots are plain JSON (via serializeN2Data) because
  // mutators modify N2Data in place, so object references can't serve as history.
  const pastRef = useRef<DiagramJSON[]>([]);
  const futureRef = useRef<DiagramJSON[]>([]);
  const snapshotRef = useRef<DiagramJSON | null>(null);

  const dismissOpenWarnings = useCallback(() => {
    setOpenWarnings([]);
    setOpenDropped([]);
    setDismissedOpenWarnings([]);
  }, []);

  // Recorded, not removed: the rows are matched to dropped connections by
  // their place in the list, and removing one would shift the rest
  const dismissOpenWarning = useCallback((index: number) => {
    setDismissedOpenWarnings((d) => (d.includes(index) ? d : [...d, index]));
  }, []);

  const setN2Data = useCallback((data: N2Data | null, warnings: string[] = [], dropped: DroppedConnection[] = [], tutorial = false) => {
    stateRef.current.suggestedName = undefined;
    stateRef.current.isTutorial = tutorial;
    setIsTutorial(tutorial);
    currentRef.current = data;
    const id = data ? createIdentity() : null;
    stateRef.current.documentId = id;
    setDocumentId(id);
    advanceRevision();
    stateRef.current.savedRevision = data ? stateRef.current.revision : null;
    setSavedRevision(stateRef.current.savedRevision);
    lastDirtyRevision.current = stateRef.current.revision;
    _setN2Data(data);
    setOpenWarnings(warnings);
    setOpenDropped(dropped);
    setDismissedOpenWarnings([]);
    setDirty(false);
    pastRef.current = [];
    futureRef.current = [];
    snapshotRef.current = data ? serializeSnapshot(data) : null;
  }, [advanceRevision, setDirty]);

  const openTutorial = useCallback((data: N2Data) => {
    setFilePath(null);
    setN2Data(data, [], [], true);
  }, [setFilePath, setN2Data]);

  const getDocumentState = useCallback((): DocumentState | null => {
    const state = stateRef.current;
    return state.documentId ? { ...state, documentId: state.documentId } : null;
  }, []);

  const isDocumentCurrent = useCallback((version: DocumentVersion) => {
    const state = stateRef.current;
    return state.documentId !== null && version.documentId === state.documentId && version.revision === state.revision;
  }, []);

  const captureDocumentSnapshot = useCallback((): DocumentSnapshot | null => {
    const state = getDocumentState();
    const data = currentRef.current;
    if (!state || state.isTutorial || !data) return null;
    return Object.freeze({ documentId: state.documentId, revision: state.revision, filePath: state.filePath, suggestedName: state.suggestedName, content: JSON.stringify(serializeN2Data(data), null, 2) });
  }, [getDocumentState]);

  const markSaved = useCallback((snapshot: DocumentSnapshot, path: string): SaveAcknowledgment => {
    const state = stateRef.current;
    if (snapshot.documentId !== state.documentId) return "document-replaced";
    if (snapshot.revision > state.revision) return "obsolete-save";
    if (state.savedRevision !== null && snapshot.revision < state.savedRevision) {
      // An overlapping older write may have overwritten the current file.
      // Keep the latest path/revision, but demand another save to that target.
      if (path === state.filePath) setDirty(true);
      return "obsolete-save";
    }
    state.savedRevision = snapshot.revision;
    setSavedRevision(snapshot.revision);
    setFilePath(path);
    // Collapse-only commits still advance revision, but do not demand a save.
    const newerChanges = lastDirtyRevision.current > snapshot.revision;
    setDirty(newerChanges);
    return newerChanges ? "newer-changes" : "saved";
  }, [setDirty, setFilePath]);

  const saves = useRef<ReturnType<typeof createDocumentSaveQueue> | null>(null);
  if (!saves.current) saves.current = createDocumentSaveQueue(markSaved);
  const saveListeners = useRef(new Set<() => void>());
  const subscribeDocumentSaves = useCallback((listener: () => void) => {
    saveListeners.current.add(listener);
    return () => { saveListeners.current.delete(listener); };
  }, []);
  const notifyDocumentSaves = useCallback(() => {
    for (const listener of [...saveListeners.current]) {
      try { listener(); } catch { /* Observers cannot change save outcomes or starve other observers. */ }
    }
  }, []);
  const saveDocument = useCallback((saveAs = false): Promise<DocumentSaveResult | null> => {
    const snapshot = captureDocumentSnapshot();
    if (!snapshot) return Promise.resolve(null);
    const result = saves.current!.save(snapshot, saveAs ? null : snapshot.filePath);
    // The queue's tail is assigned before observers can enqueue another save.
    notifyDocumentSaves();
    return result.finally(notifyDocumentSaves);
  }, [captureDocumentSnapshot, notifyDocumentSaves]);
  const waitForDocumentSaves = useCallback(() => saves.current!.drain(), []);
  const hasPendingDocumentSaves = useCallback(() => saves.current!.hasPending(), []);

  const markUnsaved = useCallback(() => {
    if (!currentRef.current) return;
    advanceRevision();
    lastDirtyRevision.current = stateRef.current.revision;
    setDirty(true);
  }, [advanceRevision, setDirty]);

  // markDirty=false is for view manipulation (collapse/expand, applying a
  // view): like code folding in an editor, it's undoable and written on the
  // next real save, but doesn't by itself demand one.
  const commit = useCallback((data: N2Data, markDirty = true) => {
    reconcileConnections(data);
    if (snapshotRef.current) {
      pastRef.current.push(snapshotRef.current);
      if (pastRef.current.length > MAX_HISTORY) pastRef.current.shift();
    }
    futureRef.current = [];
    snapshotRef.current = serializeSnapshot(data);
    if (!stateRef.current.documentId) {
      const id = createIdentity();
      stateRef.current.documentId = id;
      setDocumentId(id);
    }
    advanceRevision();
    currentRef.current = cloneN2Data(data);
    _setN2Data(currentRef.current);
    if (markDirty) {
      lastDirtyRevision.current = stateRef.current.revision;
      setDirty(true);
    }
  }, [advanceRevision, setDirty]);

  const restore = useCallback((json: DiagramJSON) => {
    // Conversion can retain nested input references; history must remain detached.
    const input = JSON.parse(JSON.stringify(json)) as DiagramJSON;
    const { data } = convert(input as N2Input);
    applyExtraFields(data, input);
    snapshotRef.current = json;
    currentRef.current = data;
    advanceRevision();
    lastDirtyRevision.current = stateRef.current.revision;
    _setN2Data(data);
    setDirty(true);
  }, [advanceRevision, setDirty]);

  const undo = useCallback(() => {
    const prev = pastRef.current.pop();
    if (!prev) return;
    if (snapshotRef.current) futureRef.current.push(snapshotRef.current);
    restore(prev);
  }, [restore]);

  const redo = useCallback(() => {
    const next = futureRef.current.pop();
    if (!next) return;
    if (snapshotRef.current) pastRef.current.push(snapshotRef.current);
    restore(next);
  }, [restore]);

  const getHistoryState = useCallback(() => ({
    canUndo: pastRef.current.length > 0,
    canRedo: futureRef.current.length > 0,
  }), []);
  // Recomputed on every render; commands can also read the same refs immediately.
  const { canUndo, canRedo } = getHistoryState();

  const addElement = useCallback(
    (name: string, id: string, type: string, index?: number, inputs?: string[], outputs?: string[], template?: N2Template, parentId?: string, version?: string, choices?: Choices) => {
      const n2Data = currentRef.current;
      const current = n2Data ?? new N2Data();
      const elem = new N2Element(name, id, type);
      const actual = template && (current.templates.find(t => t.name === template.name) ?? template);
      const configured = actual && managesInterface(actual) ? resolveConfiguration(definitionFor(actual, version), choices) : undefined;
      if (configured?.errors.length) return;
      if (template) elem.templateId = linkTemplate(current, template);
      // Checked against the diagram's own copy of the type, which is the one
      // the element links to and may list other versions than the library's.
      if (version) setElementVersion(elem, version, current.templates.find((t) => t.id === elem.templateId));
      if (inputs) inputs.forEach((v) => elem.addInput(v));
      if (outputs) outputs.forEach((v) => elem.addOutput(v));
      if (configured) applyInterface(elem, configured, choices ?? {});
      const parent = parentId ? findAllElements(current.disciplines).find((e) => e.id === parentId) : undefined;
      const target = parent ? parent.children : current.disciplines;
      if (index !== undefined && index >= 0 && index <= target.length) {
        target.splice(index, 0, elem);
      } else {
        target.push(elem);
      }
      commit(current);
    },
    [commit],
  );

  const removeElementById = useCallback(
    (elementId: string) => {
      const n2Data = currentRef.current;
      if (!n2Data) return;
      const arr = findContainingArray(n2Data.disciplines, elementId);
      if (!arr) return;
      const [removedEl] = arr.splice(arr.findIndex((e) => e.id === elementId), 1);
      dropReferences(n2Data, new Set(findAllElements([removedEl]).map((e) => e.id)));
      commit(n2Data);
    },
    [commit],
  );

  const removeElementsById = useCallback(
    (elementIds: string[]) => {
      const n2Data = currentRef.current;
      if (!n2Data) return;
      const removed: N2Element[] = [];
      for (const id of elementIds) {
        // One inside a container that has already gone went with it
        const arr = findContainingArray(n2Data.disciplines, id);
        if (!arr) continue;
        removed.push(...arr.splice(arr.findIndex((e) => e.id === id), 1));
      }
      if (removed.length === 0) return;
      dropReferences(n2Data, new Set(findAllElements(removed).map((e) => e.id)));
      commit(n2Data);
    },
    [commit],
  );

  const updateElementById = useCallback(
    (elementId: string, name: string, id: string, type: string, inputs?: string[], outputs?: string[], newParentId?: string | null, version?: string, choices?: Choices) => {
      const n2Data = currentRef.current;
      if (!n2Data) return;
      const elem = findAllElements(n2Data.disciplines).find((e) => e.id === elementId);
      if (!elem) return;
      const template = n2Data.templates.find(t => t.id === elem.templateId);
      const projection = template && managesInterface(template)
        ? projectInstance(elem, template, template, version, choices) : undefined;
      if (projection?.result.errors.length) return;
      // A view that kept the old id would silently expand the renamed
      // container when applied; a connection or step that kept it would point
      // at nothing
      if (id !== elementId) renameReferences(n2Data, elem, elementId, id);
      elem.name = name;
      elem.id = id;
      elem.type = type;
      if (version !== undefined) setElementVersion(elem, version, n2Data.templates.find((t) => t.id === elem.templateId));
      // The editor shows no variables for a group or partition and submits
      // empty lists for one, which can't mean "remove them all"
      if (projection) applyInterface(elem, projection.result, projection.overrides);
      else if ((inputs || outputs) && !CONTAINER_TYPES.has(type)) {
        setVariables(n2Data, elem, inputs ?? elem.inputs, outputs ?? elem.outputs);
      }
      if (newParentId !== undefined) {
        const currentArr = findContainingArray(n2Data.disciplines, elem.id)!;
        const newParent = newParentId ? findAllElements(n2Data.disciplines).find((e) => e.id === newParentId) : undefined;
        const targetArr = newParent ? newParent.children : n2Data.disciplines;
        // Reject moves into the element's own subtree
        if (targetArr !== currentArr && (!newParent || !findAllElements(elem.children).some((e) => e.id === newParent.id)) && newParent?.id !== elem.id) {
          currentArr.splice(currentArr.findIndex((e) => e.id === elem.id), 1);
          targetArr.push(elem);
        }
      }
      commit(n2Data);
    },
    [commit],
  );

  const moveElement = useCallback(
    (elementId: string, newParentId: string | null, index?: number) => {
      const data = currentRef.current;
      if (data && relocate(data.disciplines, elementId, newParentId, index)) commit(data);
    },
    [commit],
  );

  const wrapInContainer = useCallback(
    (elementIds: string[], type: "group" | "partition", name: string, id: string) => {
      const n2Data = currentRef.current;
      if (!n2Data || elementIds.length === 0) return;
      const ids = new Set(elementIds);
      // Collect selected elements in document order, skipping descendants of
      // other selected elements (they come along with their ancestor)
      const roots: N2Element[] = [];
      const collect = (els: N2Element[]) => {
        for (const el of els) {
          if (ids.has(el.id)) roots.push(el);
          else collect(el.children);
        }
      };
      collect(n2Data.disciplines);
      if (roots.length === 0) return;
      // The container takes the place of the first selected element
      const anchorArr = findContainingArray(n2Data.disciplines, roots[0].id)!;
      const insertAt = anchorArr.findIndex((e) => e.id === roots[0].id);
      const container = new N2Element(name, id, type);
      for (const r of roots) {
        const arr = findContainingArray(n2Data.disciplines, r.id)!;
        arr.splice(arr.findIndex((e) => e.id === r.id), 1);
        container.children.push(r);
      }
      anchorArr.splice(Math.min(insertAt, anchorArr.length), 0, container);
      commit(n2Data);
    },
    [commit],
  );

  const unwrapContainer = useCallback(
    (elementId: string) => {
      const n2Data = currentRef.current;
      if (!n2Data) return;
      const elem = findAllElements(n2Data.disciplines).find((e) => e.id === elementId);
      if (!elem) return;
      const arr = findContainingArray(n2Data.disciplines, elementId)!;
      // A step through the container becomes a step through each of its
      // members, which stay; anything else naming the container goes with it
      const members = memberSteps(elem);
      n2Data.processes = n2Data.processes.map((p) =>
        p.steps.includes(elementId) ? { ...p, steps: mergeRepeats(p.steps.flatMap((s) => (s === elementId ? members : [s]))) } : p,
      );
      // The container's children take its place, preserving order
      arr.splice(arr.findIndex((e) => e.id === elementId), 1, ...elem.children);
      dropReferences(n2Data, new Set([elementId]));
      commit(n2Data);
    },
    [commit],
  );

  const insertGroup = useCallback(
    (json: GroupFileJSON, index?: number, parentId?: string | null) => {
      const n2Data = currentRef.current;
      const current = n2Data ?? new N2Data();
      // Types the group's members use are brought in as part of this same
      // commit, so one undo takes the whole import back — element tree,
      // connections, and any type it introduced.
      const root = instantiateGroup(json, current);
      if (!root) return null;
      const parent = parentId ? findAllElements(current.disciplines).find((e) => e.id === parentId) : undefined;
      const target = parent ? parent.children : current.disciplines;
      if (index !== undefined && index >= 0 && index <= target.length) {
        target.splice(index, 0, root);
      } else {
        target.push(root);
      }
      commit(current);
      return root.id;
    },
    [commit],
  );

  const toggleCollapsed = useCallback(
    (elementId: string) => {
      const n2Data = currentRef.current;
      if (!n2Data) return;
      const elem = findAllElements(n2Data.disciplines).find((e) => e.id === elementId);
      if (!elem || (elem.type !== "group" && elem.type !== "partition")) return;
      elem.collapsed = !elem.collapsed;
      commit(n2Data, false);
    },
    [commit],
  );

  const setGroupTabAnchor = useCallback(
    (elementId: string, anchor: GroupTabAnchor) => {
      const n2Data = currentRef.current;
      if (!n2Data) return;
      const el = findAllElements(n2Data.disciplines).find((e) => e.id === elementId) as N2ElementWithTab | undefined;
      if (!el || (el.type !== "group" && el.type !== "partition")) return;
      if (anchor === "top-left") delete el.tabAnchor; // default stays out of saved files
      else el.tabAnchor = anchor;
      commit(n2Data);
    },
    [commit],
  );

  const views = (n2Data as N2DataWithViews | null)?.views ?? [];

  const addView = useCallback(
    (name: string, transform: { k: number; x: number; y: number }, collapsedIds: string[]) => {
      const n2Data = currentRef.current;
      if (!n2Data) return null;
      const data = n2Data as N2DataWithViews;
      const existing = data.views ?? [];
      const ids = new Set(existing.map((v) => v.id));
      let n = 1;
      while (ids.has(`view_${n}`)) n++;
      const id = `view_${n}`;
      data.views = [...existing, { id, name, transform: { ...transform }, collapsedIds: [...collapsedIds] }];
      commit(n2Data);
      return id;
    },
    [commit],
  );

  const updateView = useCallback(
    (viewId: string, transform: { k: number; x: number; y: number }, collapsedIds: string[]) => {
      const n2Data = currentRef.current;
      if (!n2Data) return;
      const data = n2Data as N2DataWithViews;
      if (!data.views?.some((v) => v.id === viewId)) return;
      data.views = data.views.map((v) => (v.id === viewId ? { ...v, transform: { ...transform }, collapsedIds: [...collapsedIds] } : v));
      commit(n2Data);
    },
    [commit],
  );

  const renameView = useCallback(
    (viewId: string, name: string) => {
      const n2Data = currentRef.current;
      if (!n2Data) return;
      const data = n2Data as N2DataWithViews;
      if (!data.views?.some((v) => v.id === viewId)) return;
      data.views = data.views.map((v) => (v.id === viewId ? { ...v, name } : v));
      commit(n2Data);
    },
    [commit],
  );

  const removeView = useCallback(
    (viewId: string) => {
      const n2Data = currentRef.current;
      if (!n2Data) return;
      const data = n2Data as N2DataWithViews;
      if (!data.views?.some((v) => v.id === viewId)) return;
      data.views = data.views.filter((v) => v.id !== viewId);
      commit(n2Data);
    },
    [commit],
  );

  const applyViewCollapse = useCallback(
    (collapsedIds: string[]) => {
      const n2Data = currentRef.current;
      if (!n2Data) return false;
      const wanted = new Set(collapsedIds);
      let changed = false;
      for (const el of findAllElements(n2Data.disciplines)) {
        if (el.type !== "group" && el.type !== "partition") continue;
        const target = wanted.has(el.id);
        if ((el.collapsed ?? false) !== target) {
          el.collapsed = target;
          changed = true;
        }
      }
      if (changed) commit(n2Data, false);
      return changed;
    },
    [commit],
  );

  const addConnection = useCallback(
    (sourceId: string, targetId: string, outputName: string, inputName: string) => {
      const n2Data = currentRef.current;
      if (!n2Data) return;
      const allElems = findAllElements(n2Data.disciplines);
      const source = allElems.find((e) => e.id === sourceId);
      if (!source) return;
      source.addConnection(targetId, outputName, inputName);
      commit(n2Data);
    },
    [commit],
  );

  const addConnectionAutoVars = useCallback(
    (sourceId: string, targetId: string, outputName: string, inputName: string) => {
      const n2Data = currentRef.current;
      if (!n2Data) return;
      const allElems = findAllElements(n2Data.disciplines);
      const source = allElems.find((e) => e.id === sourceId);
      const target = allElems.find((e) => e.id === targetId);
      if (!source || !target || connectionError(source, target, outputName, inputName)) return;
      source.addOutput(outputName);
      target.addInput(inputName);
      source.addConnection(targetId, outputName, inputName);
      commit(n2Data);
    },
    [commit],
  );

  const removeConnection = useCallback(
    (sourceId: string, targetId: string, outputName: string, inputName: string) => {
      const n2Data = currentRef.current;
      if (!n2Data) return;
      const allElems = findAllElements(n2Data.disciplines);
      const source = allElems.find((e) => e.id === sourceId);
      if (!source) return;
      source.removeConnection(targetId, outputName, inputName);
      commit(n2Data);
    },
    [commit],
  );

  const removeConnections = useCallback(
    (sourceId: string, connections: { targetId: string; outputName: string; inputName: string }[]) => {
      const n2Data = currentRef.current;
      if (!n2Data) return;
      const source = findAllElements(n2Data.disciplines).find((e) => e.id === sourceId);
      if (!source) return;
      for (const c of connections) source.removeConnection(c.targetId, c.outputName, c.inputName);
      commit(n2Data);
    },
    [commit],
  );

  const repairConnectionSources = useCallback(
    (elementId: string) => {
      const n2Data = currentRef.current;
      if (!n2Data) return;
      const el = findAllElements(n2Data.disciplines).find((e) => e.id === elementId);
      if (!el || el.conn.every((c) => c.sourceElementId === el.id)) return;
      for (const c of el.conn) c.sourceElementId = el.id;
      commit(n2Data);
    },
    [commit],
  );

  const removeProcessStep = useCallback(
    (processIndex: number, stepIndex: number) => {
      const n2Data = currentRef.current;
      if (!n2Data) return;
      const process = n2Data.processes[processIndex];
      if (!process || stepIndex < 0 || stepIndex >= process.steps.length) return;
      const steps = mergeRepeats(process.steps.filter((_, i) => i !== stepIndex));
      if (steps.length < 2) n2Data.processes.splice(processIndex, 1);
      else n2Data.processes[processIndex] = { ...process, steps };
      commit(n2Data);
    },
    [commit],
  );

  const expandProcessStep = useCallback(
    (processIndex: number, stepIndex: number) => {
      const n2Data = currentRef.current;
      if (!n2Data) return;
      const process = n2Data.processes[processIndex];
      const container = process ? findAllElements(n2Data.disciplines).find((e) => e.id === process.steps[stepIndex]) : undefined;
      if (!process || !container || isProcessStep(container)) return;
      const steps = mergeRepeats([...process.steps.slice(0, stepIndex), ...memberSteps(container), ...process.steps.slice(stepIndex + 1)]);
      if (steps.length < 2) n2Data.processes.splice(processIndex, 1);
      else n2Data.processes[processIndex] = { ...process, steps };
      commit(n2Data);
    },
    [commit],
  );

  const addSolver = useCallback(
    (containerId: string | null) => {
      const n2Data = currentRef.current;
      if (!n2Data) return null;
      const all = findAllElements(n2Data.disciplines);
      const parent = containerId === null ? null : all.find((e) => e.id === containerId);
      if (containerId !== null && !parent) return null;
      const id = numberedElementId("Solver", all.map((e) => e.id));
      // Named generically; the element editor gives it the solver's real name
      const solver = new N2Element("Solver", id, "solver");
      (parent ? parent.children : n2Data.disciplines).unshift(solver);
      // Wired to the loop at once, or it would converge nothing
      routeThroughSolver(n2Data, solver, containerId);
      const inScope = solverScope(n2Data.disciplines, containerId);
      n2Data.processes = n2Data.processes.map((p) => ({ ...p, steps: withSolverLoop(p.steps, id, inScope) }));
      commit(n2Data);
      return id;
    },
    [commit],
  );

  const routeThroughSolverFix = useCallback(
    (solverId: string, containerId: string | null) => {
      const n2Data = currentRef.current;
      if (!n2Data) return;
      const solver = findAllElements(n2Data.disciplines).find((e) => e.id === solverId);
      if (!solver) return;
      routeThroughSolver(n2Data, solver, containerId);
      commit(n2Data);
    },
    [commit],
  );

  const loopThroughSolver = useCallback(
    (processIndex: number, solverId: string, containerId: string | null) => {
      const n2Data = currentRef.current;
      const process = n2Data?.processes[processIndex];
      if (!n2Data || !process) return;
      const steps = withSolverLoop(process.steps, solverId, solverScope(n2Data.disciplines, containerId));
      if (steps.length === process.steps.length && steps.every((s, i) => s === process.steps[i])) return;
      n2Data.processes[processIndex] = { ...process, steps };
      commit(n2Data);
    },
    [commit],
  );

  const declareVariables = useCallback(
    (elementId: string, side: "output" | "input", names: string[]) => {
      const n2Data = currentRef.current;
      if (!n2Data) return;
      const el = findAllElements(n2Data.disciplines).find((e) => e.id === elementId);
      if (!el || managesInterface(n2Data.templates.find(t => t.id === el.templateId))) return;
      for (const name of names) {
        if (side === "output") el.addOutput(name);
        else el.addInput(name);
      }
      commit(n2Data);
    },
    [commit],
  );

  const renumberDuplicates = useCallback(
    (id: string) => {
      const n2Data = currentRef.current;
      if (!n2Data) return;
      const all = findAllElements(n2Data.disciplines);
      const same = all.filter((e) => e.id === id);
      if (same.length < 2) return;
      const taken = all.map((e) => e.id);
      for (const el of same.slice(1)) {
        const next = numberedElementId(id, taken);
        taken.push(next);
        el.id = next;
        // The file is written from the source each connection recorded, which
        // still reads as the shared id
        for (const c of el.conn) c.sourceElementId = next;
      }
      commit(n2Data);
    },
    [commit],
  );

  const updateConnection = useCallback(
    (oldSourceId: string, oldTargetId: string, oldOutput: string, oldInput: string, newSourceId: string, newTargetId: string, newOutput: string, newInput: string) => {
      const n2Data = currentRef.current;
      if (!n2Data) return;
      const allElems = findAllElements(n2Data.disciplines);
      const oldSource = allElems.find((e) => e.id === oldSourceId);
      if (oldSource) oldSource.removeConnection(oldTargetId, oldOutput, oldInput);
      const newSource = allElems.find((e) => e.id === newSourceId);
      if (newSource) newSource.addConnection(newTargetId, newOutput, newInput);
      commit(n2Data);
    },
    [commit],
  );

  const addProcess = useCallback(
    (steps: string[], arrow?: boolean) => {
      const n2Data = currentRef.current;
      const current = n2Data ?? new N2Data();
      current.addProcess(steps, arrow);
      commit(current);
    },
    [commit],
  );

  const removeProcess = useCallback(
    (index: number) => {
      const n2Data = currentRef.current;
      if (!n2Data || index < 0 || index >= n2Data.processes.length) return;
      n2Data.processes.splice(index, 1);
      commit(n2Data);
    },
    [commit],
  );

  const updateProcess = useCallback(
    (index: number, steps: string[], arrow?: boolean) => {
      const n2Data = currentRef.current;
      if (!n2Data || index < 0 || index >= n2Data.processes.length) return;
      n2Data.processes[index] = { steps, arrow };
      commit(n2Data);
    },
    [commit],
  );

  const addTemplate = useCallback(
    (name: string, type: string, inputs: string[], outputs: string[], metadata?: Partial<TemplateMetadata>) => {
      const n2Data = currentRef.current;
      const current = n2Data ?? new N2Data();
      const id = generateTemplateId(name, current.templates);
      const tmpl = new N2Template(id, name, type);
      tmpl.inputs = [...inputs];
      tmpl.outputs = [...outputs];
      if (metadata) setTemplateMetadata(tmpl, metadata);
      current.templates.push(tmpl);
      commit(current);
      return id;
    },
    [commit],
  );

  const updateTemplate = useCallback(
    (templateId: string, name: string, type: string, inputs: string[], outputs: string[], metadata?: Partial<TemplateMetadata>) => {
      const n2Data = currentRef.current;
      if (!n2Data) return;
      const tmpl = n2Data.templates.find((t) => t.id === templateId);
      if (!tmpl) return;
      const next = copyTemplate(tmpl, templateId, name);
      next.inputs = [...inputs];
      next.outputs = [...outputs];
      next.type = type;
      if (metadata) setTemplateMetadata(next, metadata);
      const linked = findAllElements(n2Data.disciplines).filter(el => el.templateId === templateId);
      const projected = linked.map(el => projectInstance(el, tmpl, next));
      if (projected.some(p => p.result.errors.length)) return;
      n2Data.templates[n2Data.templates.indexOf(tmpl)] = next;
      // Propagate to all linked elements, keeping the connections of every
      // variable the type still has
      for (const { el, overrides, result } of projected) {
        el.type = type;
        if (managesInterface(next)) applyInterface(el, result, overrides);
        else {
          detachConfiguration(el);
          setVariables(n2Data, el, result.inputs, result.outputs);
        }
        pruneElementVersion(el, next);
      }
      commit(n2Data);
    },
    [commit],
  );

  const removeTemplate = useCallback(
    (templateId: string) => {
      const n2Data = currentRef.current;
      if (!n2Data) return;
      // Unlink all elements that reference this template
      const allElems = findAllElements(n2Data.disciplines);
      for (const el of allElems) {
        if (el.templateId === templateId) {
          el.templateId = undefined;
          detachConfiguration(el);
          // A version is a version of a type; with no type there is none.
          pruneElementVersion(el, undefined);
        }
      }
      n2Data.templates = n2Data.templates.filter((t) => t.id !== templateId);
      commit(n2Data);
    },
    [commit],
  );

  const unlinkElement = useCallback(
    (elementId: string) => {
      const n2Data = currentRef.current;
      if (!n2Data) return;
      const allElems = findAllElements(n2Data.disciplines);
      const el = allElems.find((e) => e.id === elementId);
      if (el) {
        el.templateId = undefined;
        detachConfiguration(el);
        pruneElementVersion(el, undefined);
        commit(n2Data);
      }
    },
    [commit],
  );

  return (
    <DiagramContext.Provider value={{ n2Data, getCurrentModel, openTutorial, isTutorial, setN2Data, openWarnings, openDropped, dismissedOpenWarnings, dismissOpenWarning, dismissOpenWarnings, filePath, setFilePath, dirty, documentId, revision, savedRevision, getDocumentState, isDocumentCurrent, captureDocumentSnapshot, saveDocument, waitForDocumentSaves, hasPendingDocumentSaves, subscribeDocumentSaves, markSaved, markUnsaved, addElement, removeElementById, removeElementsById, updateElementById, moveElement, wrapInContainer, unwrapContainer, insertGroup, toggleCollapsed, setGroupTabAnchor, views, addView, renameView, updateView, removeView, applyViewCollapse, addConnection, addConnectionAutoVars, removeConnection, removeConnections, repairConnectionSources, removeProcessStep, expandProcessStep, renumberDuplicates, addSolver, routeThroughSolver: routeThroughSolverFix, loopThroughSolver, declareVariables, updateConnection, addProcess, removeProcess, updateProcess, addTemplate, updateTemplate, removeTemplate, unlinkElement, undo, redo, canUndo, canRedo, getHistoryState }}>
      {children}
    </DiagramContext.Provider>
  );
}

export function useDiagram(): DiagramContextValue {
  const ctx = useContext(DiagramContext);
  if (!ctx) {
    throw new Error("useDiagram must be used within a DiagramProvider");
  }
  return ctx;
}
