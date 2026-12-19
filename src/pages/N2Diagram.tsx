// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import ModalSurface from "../components/ModalSurface";
import { useNativeCanvas, canvasControl } from "../hooks/useNativeCanvas";
import { createIdentity } from "../utils/identity";
import { libraryMutations } from "../application/libraryMutations";
import { connectionInspectionPairs } from "../utils/connectionInspection";
import { renderLibraryPNG } from "../platform/preludeLibraryPreview";
import { uniqueGroupName } from "../utils/savedGroups";
import { groupFileName, withGroupMeta } from "../utils/groupSnapshot";
import { useNativeEditor } from "../hooks/useNativeEditor";
import { useNativeFormSheet } from "../hooks/useNativeEditorForms";
import { problemText } from "../utils/diagnostics";
import type { EditorSurfaceCommand } from "../platform/preludeEditorContract";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { EditorProvider, useEditor, useOptionalEditor, useEditorSnapshot, useEditorSceneState } from "../context/EditorContext";
import type { EditorCommand } from "../application/editor";
import type { EditorViewsCanvasAdapter, EditorProblemsCanvasAdapter, EditorExportCanvasAdapter } from "../application/editorCanvas";
import * as d3 from "d3";
import { N2Data, isCollapsedContainer, buildVisibilityMap, remapProcessSteps } from "mdo-n2";
import type { N2StyleInput, N2Element } from "mdo-n2";
import Toolbar from "../components/Toolbar";
import { downloadFrameSVG, downloadFramePDF, holdTextSize } from "../utils/exportDiagram";
import ExportControls from "../components/ExportControls";
import type { ExportFormat } from "../components/ExportControls";
import AddElementModal from "../components/AddElementModal";
import type { ElementValues } from "../components/AddElementModal";
import { EditorDraftProvider, useOptionalEditorDrafts, useEditorDrafts, useDraftSnapshot } from "../context/EditorDraftContext";
import { current, version } from "../application/editorDraft";
import AddElementMenu from "../components/AddElementMenu";
import ConfirmDialog from "../components/ConfirmDialog";
import type { N2Template } from "mdo-n2";
import ConnectionPopover, { isDriverLike } from "../components/ConnectionPopover";
import type { PopoverPlacement } from "../components/ConnectionPopover";
import ProcessModal from "../components/ProcessModal";
import ProcessDraftBar from "../components/ProcessDraftBar";
import SelectionBar from "../components/SelectionBar";
import ElementContextMenu from "../components/ElementContextMenu";
import type { ContextMenuItem } from "../components/ElementContextMenu";
import SaveGroupModal from "../components/SaveGroupModal";
import SaveDiagramModal from "../components/SaveDiagramModal";
import ViewControls from "../components/ViewControls";
import ProblemsPanel from "../components/ProblemsPanel";
import type { RevealDepth } from "../components/ProblemsPanel";
import { analyzeDiagram, problemsFromOpenWarnings } from "../utils/diagnostics";
import type { Problem, ProblemTarget } from "../utils/diagnostics";
import { SEVERITY_COLORS } from "../theme/severity";
import { canvasColor } from "../theme/palette";
import type { SavedView, N2ElementWithTab } from "../utils/diagramFile";
import { elementVersion } from "../utils/elementVersion";
import { captureGeometry, morphDiagram, appleEase } from "../utils/diagramMorph";
import type { DiagramGeometry } from "../utils/diagramMorph";
import { useTheme } from "../context/ThemeContext";
import { useDiagramStyle } from "../context/DiagramStyleContext";
import { useDiagram } from "../context/DiagramContext";
import { useTemplateLibrary, elementTypeChoices } from "../hooks/useTemplateLibrary";
import { useGroupLibrary } from "../hooks/useGroupLibrary";
import type { GroupSnapshot } from "../utils/groupSnapshot";
import type { SavedGroup } from "../utils/savedGroups";
import { canMountEditor, cloudStore, hasFileStorage, selectionFeedback } from "../utils/desktop";
import { connectedCloudProviders } from "../utils/cloudAccounts";
import { useCloudAccounts } from "../hooks/useCloudAccounts";
import type { CloudProviderId } from "../utils/desktop";
import { diagramFileLabel, saveDiagramFile, saveDiagramToCloud } from "../utils/diagramFile";
import { setMenuChecked } from "../utils/appMenu";
import { CONTAINER_TYPES, ancestorIds, walkElements, walkVisibleElements } from "../utils/elementTree";
import { numberedElementId } from "../utils/elementNaming";
import { anchoredTransform, fitTransform, panIntoView, panIntoViewAtZoom, unionBoxes } from "../utils/camera";
import { clearStripInsets, placeInView, setStripInsets } from "../utils/uncovered";
import { isProcessStep } from "../utils/processSteps";
import type { Box, CameraTransform } from "../utils/camera";
import { createWheelNavigationClassifier, wheelZoomFactor } from "../utils/wheelNavigation";
import { formatActionShortcut, formatKey, formatShiftKey, isActionChord } from "../utils/shortcuts";
import { lastPointerIsTouch } from "../utils/inputKind";
import { currentTour, endTour, onTourChange } from "../utils/tour";
import { tutorialById } from "../tutorials";
import TourLayer from "../components/TourLayer";
import { CHROME_GAP, useResizeTick, type BarLanes } from "../hooks/useClearance";
import { useBarStrip } from "../hooks/useBarStrip";
import {
  styleContainerBoundaries,
  recolorForDarkCanvas,
  drawContainerTabs,
  applyDiagramStyle,
  appendGroupTab,
  boundaryStroke,
  nearestTabSlot,
} from "../utils/diagramStyle";

const PTS_PER_INCH = 72;
const UNIT_TO_INCHES: Record<string, number> = { in: 1, mm: 1 / 25.4, cm: 1 / 2.54 };

type CursorStyle = "default" | "grabbing" | "zoom-in" | "zoom-out";



/**
 * Screen sizes of the on-canvas controls, in CSS pixels. They are held at every
 * zoom: the controls live in the diagram's coordinates so they ride the camera,
 * but a zoomed-out diagram is exactly when a 7px button is hardest to hit.
 */
const CONTROL_PX = {
  /** The "+" that snaps between elements. */
  add: 20,
  /** Screen offset beyond the last corner, keeping the touch target clear of the element. */
  appendOffset: 18,
  /** Delete, save-to-library, and collapse discs on a corner. */
  corner: 18,
  /** Pointer radius that counts as "on" a corner disc. */
  hit: 14,
  /** Center-to-center spacing when two discs share a corner. */
  spacing: 26,
  /** Diameter of the area a finger can land in and still hit a control. */
  touch: 44,
} as const;

/**
 * A group that cancels the camera's zoom, so what is drawn in it keeps its
 * screen size. The zoom handler rescales every one of them on each camera move.
 */
function appendZoomFixed(parent: d3.Selection<SVGGElement, unknown, null, undefined>, k: number) {
  return parent.append("g").attr("class", "zoom-fixed").attr("transform", `scale(${1 / k})`);
}

/**
 * Hover-reveal behavior for on-canvas corner buttons: grow-in on a fresh
 * appearance, fade-out on leave. `inner` is drawn around its own origin;
 * `base` is any offset it carries before the grow-in scale.
 */
function makeHoverReveal(
  group: d3.Selection<SVGGElement, unknown, null, undefined>,
  inner: d3.Selection<SVGGElement, unknown, null, undefined>,
  base = "",
) {
  let visible = false;
  let hiding = false;
  const show = () => {
    hiding = false;
    group.interrupt().style("opacity", 1).style("pointer-events", "all");
    // Only grow-in on a fresh appearance — staying on the element (or
    // crossing onto the button itself) shouldn't replay the animation
    if (!visible) {
      visible = true;
      inner
        .interrupt()
        .attr("transform", `${base} scale(0.3)`)
        .style("opacity", 0.4)
        .transition()
        .duration(140)
        .ease(d3.easeCubicOut)
        .attr("transform", `${base} scale(1)`)
        .style("opacity", 1);
    }
  };
  const hide = () => {
    if (!visible || hiding) return;
    hiding = true;
    group
      .interrupt()
      .transition()
      .duration(120)
      .style("opacity", 0)
      .on("end", () => {
        visible = false;
        hiding = false;
        group.style("pointer-events", "none");
      });
  };
  return { show, hide };
}

/**
 * Bounds of the CURRENTLY VISIBLE layout — a collapsed container is a single
 * cell, so its (stale) children are skipped. Read from the laid-out data rather
 * than the DOM, which mid-morph still holds the previous layout and its ghosts.
 */
function visibleLayoutBounds(data: N2Data): { x: number; y: number; width: number; height: number } | null {
  if (data.disciplines.length === 0) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const walk = (elements: N2Element[]) => {
    for (const el of elements) {
      minX = Math.min(minX, el.x);
      minY = Math.min(minY, el.y);
      maxX = Math.max(maxX, el.x + el.width);
      maxY = Math.max(maxY, el.y + el.height);
      if (el.children.length > 0 && !isCollapsedContainer(el)) walk(el.children);
    }
  };
  walk(data.disciplines);
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/**
 * The camera a diagram opens with: 100%, centered in the canvas. The Home
 * button returns here, so both read it from this one place.
 *
 * On a phone (`phone`: native controls, or the toolbar in a device strip) a
 * centered diagram starts off the left edge, so there it opens on its first
 * element instead: top-left in the part the controls leave, at 100% if the
 * whole diagram fits, otherwise at a readable zoom, panned rather than shrunk.
 */
function homeTransform(data: N2Data, width: number, height: number, insets: Insets = NO_INSETS, phone = false): d3.ZoomTransform {
  const b = visibleLayoutBounds(data) ?? { x: 0, y: 0, width: 0, height: 0 };
  if (phone) return toZoomTransform(anchoredTransform(b, { width, height }, cameraInsets(insets)));
  const top = insets.top ?? 0, bottom = insets.bottom ?? 0;
  return d3.zoomIdentity.translate(insets.left + (width - insets.left - insets.right - b.width) / 2 - b.x, top + (height - top - bottom - b.height) / 2 - b.y);
}

/**
 * Canvas covered by chrome on each side, in svg pixels. The document bar
 * and native bars can also cover the top or foot of the canvas.
 */
interface Insets {
  left: number;
  right: number;
  top?: number;
  bottom?: number;
}

const NO_INSETS: Insets = { left: 0, right: 0 };

/** The camera's margins for `insets`. */
const cameraInsets = (insets: Insets) => ({ insetLeft: insets.left, insetRight: insets.right, insetTop: insets.top ?? 0, insetBottom: insets.bottom ?? 0 });

/** Long enough not to fire on a tap, short enough not to feel stuck. */
const LONG_PRESS_MS = 500;

/** The toolbar strip plus its gap: what a fit leaves clear on the left. */
const TOOLBAR_INSET = 60;

const toZoomTransform = (t: CameraTransform) => d3.zoomIdentity.translate(t.x, t.y).scale(t.k);

/** Whether two cameras show the same thing, to within what a glide's rounding leaves. */
const sameCamera = (a: d3.ZoomTransform, b: d3.ZoomTransform) =>
  Math.abs(a.k - b.k) < 1e-3 && Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5;

/**
 * The route a connection takes, the same geometry as mdo-n2's
 * computeConnectionEndpoints: out of the source's side edge, an elbow at the
 * target's column center, into the target's top or bottom edge.
 */
function connectionRoute(src: N2Element, tgt: N2Element): { d: string; elbow: { x: number; y: number } } {
  const x1 = src.x < tgt.x ? src.x + src.width : src.x;
  const y1 = src.y + src.height / 2;
  const xMid = tgt.x + tgt.width / 2;
  const y2 = src.x < tgt.x ? tgt.y : tgt.y + tgt.height;
  return { d: `M ${x1},${y1} L ${xMid},${y1} L ${xMid},${y2}`, elbow: { x: xMid, y: y1 } };
}

/**
 * The visible part of one process segment, on the route mdo-n2's
 * renderProcess draws: across from the source to the target's column, then to
 * the target's top or bottom edge, whichever faces the source. mdo-n2 starts
 * at the source's center, under the box; this starts where the line comes out
 * of it, so a highlight along it doesn't cover the source's name.
 */
function processRoute(src: N2Element, tgt: N2Element): string {
  const srcCy = src.y + src.height / 2;
  const tgtCx = tgt.x + tgt.width / 2;
  const down = tgt.y + tgt.height / 2 > srcCy;
  const edge = down ? tgt.y : tgt.y + tgt.height;
  // Leaving by the side the target's column is on, or straight out of the
  // top or bottom when that column runs through the source itself
  if (tgtCx > src.x + src.width) return `M ${src.x + src.width},${srcCy} L ${tgtCx},${srcCy} L ${tgtCx},${edge}`;
  if (tgtCx < src.x) return `M ${src.x},${srcCy} L ${tgtCx},${srcCy} L ${tgtCx},${edge}`;
  return `M ${tgtCx},${down ? src.y + src.height : src.y} L ${tgtCx},${edge}`;
}

const boxOf = (el: N2Element): Box => ({ x: el.x, y: el.y, width: el.width, height: el.height });

/**
 * Where a problem sits in the laid-out diagram. Anything hidden inside a
 * collapsed container stands in as that container, so the same answer serves
 * a reveal that expands nothing and one that has just expanded everything.
 */
function problemBox(data: N2Data, target: NonNullable<ProblemTarget>): Box | null {
  const vis = buildVisibilityMap(data.disciplines);
  const shown = (id: string) => {
    const rep = vis.get(id);
    return rep ? data.findElement(rep) : null;
  };
  if (target.kind === "elements") {
    return unionBoxes(target.ids.map(shown).filter((el): el is N2Element => el !== null).map(boxOf));
  }
  const src = shown(target.sourceId);
  const tgt = shown(target.targetId);
  if (!src || !tgt) return unionBoxes([src, tgt].filter((el): el is N2Element => el !== null).map(boxOf));
  return unionBoxes([boxOf(src), boxOf(tgt), { x: tgt.x, y: src.y, width: tgt.width, height: src.height }]);
}

/**
 * What a form is about, as the canvas shows it: the element being edited, or the
 * coupling cell whose connections are, where its row and column cross. A member of a
 * collapsed container is shown by that container.
 */
function formSubjectBox(data: N2Data, subject: { kind: "element"; id: string } | { kind: "cell"; sourceId: string; targetId: string }): Box | null {
  if (subject.kind === "element") return problemBox(data, { kind: "elements", ids: [subject.id] });
  const vis = buildVisibilityMap(data.disciplines);
  const shown = (id: string) => { const rep = vis.get(id); return rep ? data.findElement(rep) : null; };
  const src = shown(subject.sourceId), tgt = shown(subject.targetId);
  return src && tgt ? { x: tgt.x, y: src.y, width: tgt.width, height: src.height } : null;
}

/** Compatibility mount until App installs the root provider; an existing root always wins. */
export default function N2Diagram() {
  const editor = useOptionalEditor();
  return editor ? <DraftCanvas /> : <EditorProvider><DraftCanvas /></EditorProvider>;
}
function DraftCanvas() {
  const drafts = useOptionalEditorDrafts();
  return drafts ? <EditorCanvas /> : <EditorDraftProvider><EditorCanvas /></EditorDraftProvider>;
}

function EditorCanvas() {
  // A tutorial asked for on Home runs over this editor until it is ended. It
  // holds every key and pointer meanwhile, so the editor cannot be left
  // with one still running.
  const tourRun = useSyncExternalStore(onTourChange, currentTour, () => null);
  const tutorial = tourRun ? tutorialById(tourRun.id) : undefined;
  const editor = useEditor();
  const drafts = useEditorDrafts();
  const diagram = useDiagram();
  const sceneVersion = version(diagram);
  const elementDraft = useDraftSnapshot(drafts.element);
  const connectionDraft = useDraftSnapshot(drafts.connection);
  const processDraft = useDraftSnapshot(drafts.process);
  const editorState = useEditorSnapshot();
  const dispatch = (command: EditorCommand) => {
    const intent = editor.intent(command);
    // A delayed D3 hit/long-press belongs to the document that installed it.
    // Local commands use the latest feature revision, but may never rebind an old hit to a new document.
    const document = editorState.document && intent.document
      ? { documentId: editorState.document.documentId, revision: intent.document.revision }
      : null;
    return editor.dispatch({ ...intent, document });
  };
  const toolMode = editorState.mode;
  const selectedIds = useMemo(() => editorState.selection.map(item => item.id), [editorState.selection]);
  const draftSteps = useMemo(() => editorState.processDraft.steps.map(step => step.id), [editorState.processDraft.steps]);
  const draftArrow = editorState.processDraft.arrowheads;
  const problemsOpen = editorState.problems.open;
  const viewsOpen = editorState.views.open;
  const dispatchRef = useRef(dispatch);
  dispatchRef.current = dispatch;
  const setToolMode = (mode: typeof toolMode) => { void dispatchRef.current({ kind: "setMode", mode }); };
  // The selection is the editor service's. Handlers drawn into the canvas by
  // an earlier render read it live, as they read the page's other refs.
  const liveSelection = () => editor.getSnapshot().selection.map((item) => item.id);
  const selectedIdsRef = { get current() { return liveSelection(); } };
  /** Makes `ids` the whole selection, in that order. */
  const setSelection = (ids: readonly string[]) => {
    const now = liveSelection();
    if (now.length === ids.length && now.every((id, i) => id === ids[i])) return;
    if (now.length > 0) void dispatchRef.current({ kind: "clearSelection" });
    for (const id of ids) void dispatchRef.current({ kind: "toggleSelection", elementId: id });
  };
  const selectOnlyRef = useRef((id: string) => setSelection([id]));
  selectOnlyRef.current = (id: string) => setSelection([id]);
  const svgRef = useRef<SVGSVGElement>(null);
  const appendButtonRef = useRef<HTMLButtonElement>(null);
  const zoomBehaviorRef = useRef<d3.ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const [cursor, setCursor] = useState<CursorStyle>("default");
  const [zoomLevel, setZoomLevel] = useState(1);
  const toolModeRef = useRef(toolMode);
  toolModeRef.current = toolMode;
  const [insertIndex, setInsertIndex, insertIndexState] = useEditorSceneState<number | null>(null);
  const [insertParentId, setInsertParentId] = useState<string | null>(null);
  const [menuAnchor, setMenuAnchor, menuAnchorState] = useEditorSceneState<{ x: number; y: number } | null>(null);
  /** Where a secondary click opened the element menu, in window pixels. */
  const [elementMenu, setElementMenu] = useState<{ x: number; y: number } | null>(null);
  /**
   * The insertion point a tap pinned the "+" to. Kept outside the effect that
   * draws it, which runs again whenever the selection changes — and the same
   * tap that places the "+" also clears the selection.
   */
  const touchGapRef = useRef<{ index: number; parentId: string | null } | null>(null);
  const n2GroupRef = useRef<d3.Selection<SVGGElement, unknown, null, undefined> | null>(null);
  const restoringCanvas = useRef(false);
  const canvasTarget = useRef<{ row: string; column: string } | null>(null);
  const [canvasLabel, setCanvasLabel] = useState("");
  const [hintAbove, setHintAbove] = useState(false);
  const dataRef = useRef<N2Data>(new N2Data());
  // Keep a real button in the tab order immediately after the canvas. Move
  // it with the D3 camera, including during a glide, without React renders.
  const positionAppendButton = (camera: d3.ZoomTransform) => {
    const button = appendButtonRef.current;
    if (!button) return;
    const elements = dataRef.current.disciplines;
    const last = elements[elements.length - 1];
    if (!last) return;
    const x = camera.applyX(last.x + last.width) + CONTROL_PX.appendOffset;
    const y = camera.applyY(last.y + last.height) + CONTROL_PX.appendOffset;
    button.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
  };
  const [editingElement, setEditingElementState] = useState<{ id: string; values: ElementValues } | null>(null);
  const editingElementId = editingElement?.id ?? null;
  // The inspector does not block the canvas, so another element can be clicked
  // while it holds unsaved edits; that click waits here for a decision.
  const editorDirtyRef = useRef(false);
  const [pendingEdit, setPendingEdit, pendingEditState] = useEditorSceneState<{ id: string; values: ElementValues } | null>(null);
  const editingElementIdRef = useRef<string | null>(null);
  editingElementIdRef.current = editingElementId;
  const [pendingDelete, setPendingDelete, pendingDeleteState] = useEditorSceneState<{ id: string; name: string; count: number; x: number; y: number; above?: boolean } | null>(null);
  const [savingGroup, setSavingGroup, savingGroupState] = useEditorSceneState<GroupSnapshot | null>(null);
  const [groupFields, setGroupFields] = useState({ name: "", description: "" });
  const [groupPNG, setGroupPNG] = useState<string | null>(null);
  const groupSession = useMemo(() => savingGroup ? createIdentity() : null, [savingGroup]);
  const [saveGroupError, setSaveGroupError] = useState<string | null>(null);
  /** The save sheet, open while choosing where a diagram goes. */
  const [choosingSaveTarget, setChoosingSaveTarget, choosingSaveTargetState] = useEditorSceneState(false);
  const [saveTargetError, setSaveTargetError] = useState<string | null>(null);
  const [connCell, setConnCellState] = useState<{ sourceId: string; targetId: string; x: number; y: number; placement?: PopoverPlacement } | null>(null);
  const [hoverConn, setHoverConn] = useState<{ x: number; y: number; sourceId: string; targetId: string; conns: { outputName: string; inputName: string }[] } | null>(null);
  const [pinnedConns, setPinnedConns] = useState<{ sourceId: string; targetId: string; dx?: number; dy?: number }[]>([]);
  // The element, connection and process forms present the shared draft
  // controllers: the React inspector, popover and dialog below, or UIKit's
  // forms where those are showing. A session begun here is what either edits.
  const nativeEditorActive = useRef(false);
  /** Which forms have a draft session this page began. */
  const began = useRef({ element: false, connection: false, process: false });
  const endDraft = (form: "element" | "connection" | "process") => {
    began.current[form] = false;
    if (!drafts[form].getSnapshot().open) return;
    if (form === "element") drafts.element.dispatch(drafts.element.intent({ kind: "cancel" }));
    else if (form === "connection") drafts.connection.dispatch(drafts.connection.intent({ kind: "cancel" }));
    else drafts.process.dispatch(drafts.process.intent({ kind: "cancel" }));
  };
  const setEditingElement = (value: { id: string; values: ElementValues } | null) => {
    if (!value) endDraft("element");
    else {
      if (!drafts.element.begin({ elementId: value.id })) return;
      began.current.element = true;
      canvasTarget.current = { row: value.id, column: value.id };
    }
    setEditingElementState(value);
  };
  const requestEdit = (next: { id: string; values: ElementValues }) => {
    if (editingElementIdRef.current === next.id) return;
    if (editorDirtyRef.current) setPendingEdit(next);
    else setEditingElement(next);
  };
  const requestEditRef = useRef(requestEdit);
  requestEditRef.current = requestEdit;
  const setConnCell = (value: { sourceId: string; targetId: string; x: number; y: number; placement?: PopoverPlacement } | null, expected = sceneVersion) => {
    if (!value) endDraft("connection");
    else {
      if (!current(diagram, expected) || !drafts.connection.begin(value.sourceId, value.targetId)) return;
      began.current.connection = true;
    }
    if (value) canvasTarget.current = { row: value.sourceId, column: value.targetId };
    setConnCellState(value);
  };
  const setEditingProcess = (value: { index: number } | null, expected = sceneVersion) => {
    if (!value) endDraft("process");
    else {
      if (!expected || !drafts.process.begin({ document: expected, index: value.index })) return;
      began.current.process = true;
    }
  };
  // A session that ended somewhere else — committed or cancelled in its form,
  // natively, or closed because its document was replaced — takes this page's
  // copy with it.
  useLayoutEffect(() => {
    const ended = began.current;
    if (!elementDraft.open && ended.element) {
      ended.element = false;
      setEditingElementState(null);
      editorDirtyRef.current = false;
      if (insertIndexState.current !== null && menuAnchorState.current === null) { setInsertIndex(null); setInsertParentId(null); }
    }
    if (!connectionDraft.open && ended.connection) { ended.connection = false; setConnCellState(null); }
    if (!processDraft.open && ended.process) ended.process = false;
  }, [elementDraft.open, connectionDraft.open, processDraft.open]);
  /**
   * Whether a form holds the editor. The process dialog does. The docked
   * inspector and the connection popover do not: another element can be
   * clicked, selected or saved past the one, and a click outside the other
   * puts it away before it lands, as they always could. Natively each form is
   * a sheet over the canvas, and holds it.
   */
  const formBlocks = () => {
    const documentId = diagram.getDocumentState()?.documentId;
    const open = (snapshot: { open: boolean; document: { documentId: string } | null }) => snapshot.open && snapshot.document?.documentId === documentId;
    if (open(drafts.process.getSnapshot())) return true;
    return nativeEditorActive.current && (open(drafts.connection.getSnapshot()) || open(drafts.element.getSnapshot()));
  };
  const formBlocksRef = useRef(formBlocks);
  formBlocksRef.current = formBlocks;
  /** Navigation leaves the inspector and the popover behind, as it always has; their sessions go first. */
  const leaveInspector = () => {
    if (nativeEditorActive.current) return;
    if (began.current.element) setEditingElement(null);
    if (began.current.connection) setConnCell(null);
  };
  const nativeCameraInsets = useRef<Insets>({ left: 0, right: 0 });
  /** The camera the diagram was first drawn with, until native controls take over or it moves. */
  const openingCameraRef = useRef<d3.ZoomTransform | null>(null);
  const exportBusyRef = useRef(false);
  const [exportBusy, setExportBusy] = useState(false);
  const exportCamera = useRef<d3.ZoomTransform | null>(null);
  const exportPanelRef = useRef<HTMLDivElement>(null);
  const [exportedName, setExportedName] = useState<string | null>(null);
  useEffect(() => {
    if (!exportedName) return;
    const timer = setTimeout(() => setExportedName(null), 3500);
    return () => clearTimeout(timer);
  }, [exportedName]);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportFrame, setExportFrame] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [figureWidth, setFigureWidth] = useState(6.5);
  const [figureHeight, setFigureHeight] = useState(4.5);
  const [figureUnit, setFigureUnit] = useState<"in" | "mm" | "cm">("in");
  const [exportFormat, setExportFormat] = useState<ExportFormat>("svg");
  const [autoFit, setAutoFit] = useState(false);
  const [clipped, setClipped] = useState(false);
  const [diagramScale, setDiagramScale] = useState(1);
  const [exportFontPt, setExportFontPt] = useState(14);
  // When linked, the export scale grows the whole diagram uniformly (text
  // included). When unlinked, text is counter-scaled to hold its point size.
  const [linkFontToScale, setLinkFontToScale] = useState(true);
  const originalStyleRef = useRef<{ saved: boolean; style: N2StyleInput | undefined }>({ saved: false, style: undefined });
  const { n2Data, openWarnings, openDropped, dismissedOpenWarnings, dismissOpenWarning, dismissOpenWarnings, filePath, dirty, addElement, removeElementById, removeElementsById, unwrapContainer, insertGroup, toggleCollapsed, setGroupTabAnchor, views, addView, renameView, updateView, removeView, applyViewCollapse, removeConnections, repairConnectionSources, removeProcessStep, expandProcessStep, renumberDuplicates, addSolver, routeThroughSolver, loopThroughSolver, declareVariables, documentId } = diagram;
  const { theme, tokens, appearanceMode, toolbarLabels } = useTheme();
  const { styleInput: diagramStyleInput, boundary: styleBoundary } = useDiagramStyle();
  const { library } = useTemplateLibrary();
  useEffect(() => {
    let live = true; setGroupPNG(null);
    if (savingGroup && canMountEditor()) void renderLibraryPNG(JSON.stringify(withGroupMeta(savingGroup.json, groupFields.name, groupFields.description)), { style: diagramStyleInput, container: { groupStroke: styleBoundary.groupStroke, groupDash: styleBoundary.groupDash }, background: tokens.chrome[950], dark: theme === "dark" }).then(value => { if (live) setGroupPNG(value); });
    return () => { live = false; };
  }, [savingGroup, groupFields, diagramStyleInput, styleBoundary, tokens, theme]);
  const { groups } = useGroupLibrary();
  // The library is only reachable where there is somewhere to write it.
  const canUseGroupLibrary = hasFileStorage();
  // Keyed on n2Data rather than its templates array, which every commit mutates
  // in place — the identity that actually changes is the diagram's.
  const typeChoices = useMemo(
    () => elementTypeChoices(n2Data?.templates ?? [], library),
    [n2Data, library],
  );
  // Problems panel. The analysis is keyed on n2Data for the same reason as the
  // type choices: every commit yields a new diagram object and nothing else.
  const [activeProblemKey, setActiveProblemKey] = useState<string | null>(null);
  // The Views flyout shares the strip beside the toolbar, so only one is open
  const documentBarRef = useRef<HTMLDivElement>(null);
  const problemsPanelRef = useRef<HTMLDivElement | null>(null);
  // The panel hangs from the toolbar's top edge; measured, since the toolbar
  // is centered and its height depends on the pointer (touch-roomy)
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const viewControlsRef = useRef<HTMLDivElement | null>(null);
  const resizes = useResizeTick();
  // On a device that keeps toolbars in a strip along one edge (iPhone Duo),
  // the toolbar stands there, and the chrome around it keeps clear of it. A
  // window too short for the toolbar's column keeps it, and spills into More.
  const deviceStrip = useBarStrip();
  const strip = deviceStrip;
  const stripRef = useRef(strip);
  stripRef.current = strip;
  const [stripInset, setStripInset] = useState<number | undefined>(undefined);
  const stripInsetRef = useRef(stripInset);
  stripInsetRef.current = stripInset;
  useLayoutEffect(() => {
    const rect = strip ? toolbarRef.current?.getBoundingClientRect() : undefined;
    // jsdom lays nothing out
    if (!strip || !rect || rect.width === 0) {
      setStripInset(undefined);
      clearStripInsets();
      return;
    }
    const inset = strip.side === "right" ? window.innerWidth - rect.left + CHROME_GAP : rect.right + CHROME_GAP;
    setStripInset(inset);
    // For the popovers and panels that float over the canvas
    setStripInsets(strip.side === "left" ? inset : 0, strip.side === "right" ? inset : 0);
  }, [strip, resizes]);
  useEffect(() => clearStripInsets, []);
  const [toolbarTop, setToolbarTop] = useState<number | undefined>(undefined);
  useLayoutEffect(() => {
    if (!problemsOpen) return;
    const measure = () => {
      const top = toolbarRef.current?.getBoundingClientRect().top;
      // jsdom lays nothing out; leave the panel to center itself there
      setToolbarTop(top && top > 0 ? top : undefined);
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [problemsOpen, strip]);
  // Set when the panel opened an editor — the connection popover or the
  // process editor — so closing it hands the keyboard back to the list
  const openedFromPanelRef = useRef(false);
  const problems = useMemo(
    () => [...analyzeDiagram(n2Data), ...problemsFromOpenWarnings(openWarnings, n2Data, openDropped, dismissedOpenWarnings)],
    [n2Data, openWarnings, openDropped, dismissedOpenWarnings],
  );
  const activeProblem = useMemo(() => problems.find((p) => p.key === activeProblemKey) ?? null, [problems, activeProblemKey]);
  useEffect(() => {
    // The service clears the selection itself outside Select; what the page
    // keeps about it goes with it.
    if (toolMode !== "select") {
      setElementMenu(null);
      touchGapRef.current = null;
    }
  }, [toolMode]);

  // The inspector and the selection name the same element: opening another
  // one from the canvas moves a selection of one along with it, so the bar
  // that comes back when the inspector closes is about what was just edited.
  useEffect(() => {
    if (!editingElementId) return;
    const ids = editor.getSnapshot().selection;
    if (ids.length === 1 && ids[0].id !== editingElementId) selectOnlyRef.current(editingElementId);
  }, [editingElementId]);

  // The artboard has no room for the panel, and no outline may reach an
  // export; the service closes the panel, and the page lets go of its row.
  useEffect(() => {
    if (toolMode === "export") setActiveProblemKey(null);
  }, [toolMode]);

  // Beside a strip, the bars center in the space between the zoom bar and the
  // strip, not on the window, or in the space beside the strip at the top
  const [barLanes, setBarLanes] = useState<BarLanes | undefined>(undefined);
  useLayoutEffect(() => {
    if (!strip || stripInset === undefined) {
      setBarLanes(undefined);
      return;
    }
    const left = strip.side === "left" ? stripInset : 0;
    const right = strip.side === "right" ? stripInset : 0;
    const pill = viewControlsRef.current?.getBoundingClientRect();
    const pillEnd = pill && pill.width > 0 ? pill.right + CHROME_GAP : left;
    setBarLanes({ top: { left, right }, bottom: { left: Math.max(left, pillEnd), right } });
  }, [strip, stripInset, toolMode, resizes]);

  // Only a connected cloud is somewhere to save. One that is not is never
  // offered here, with a sign-in or without: connecting is Settings' to do.
  const cloudAccounts = useCloudAccounts();
  const clouds = useMemo(
    () => connectedCloudProviders(cloudAccounts).map((id) => ({ id, label: cloudStore(id).label })),
    [cloudAccounts],
  );

  const handleSave = async (saveAs = false) => {
    if (!n2Data || editor.isNavigationBlocked()) return;
    if (drafts.element.hasChanges() && drafts.element.dispatch(drafts.element.intent({ kind: "commit" })).status !== "applied") {
      alert("Finish or cancel the element edit before saving.");
      return;
    }
    // A new diagram, or Save As, has to be told where to go. With a connected
    // cloud to offer, the save sheet asks; otherwise the file dialog does.
    if ((saveAs || !diagram.getDocumentState()?.filePath) && clouds.length > 0) {
      setSaveTargetError(null);
      setChoosingSaveTarget(true);
      return;
    }
    const result = await dispatch({ kind: saveAs ? "saveAs" : "save" });
    if (result.status === "failed") alert(`Failed to save: ${result.error}`);
  };

  /**
   * Writes the diagram where the save sheet chose and acknowledges the bytes
   * that went: the snapshot is taken in the same turn the write serializes
   * the model, so an edit made while it is in flight stays unsaved.
   */
  const saveFromSheet = async (write: (data: N2Data) => Promise<string | null>) => {
    const snapshot = diagram.captureDocumentSnapshot();
    const data = diagram.getCurrentModel();
    if (!snapshot || !data) return;
    try {
      const saved = await write(data);
      // Cancelling the file dialog goes back to the sheet, not out of saving.
      if (!saved) return;
      diagram.markSaved(snapshot, saved);
      setChoosingSaveTarget(false);
    } catch (err) {
      setSaveTargetError((err as Error).message ?? String(err));
    }
  };
  const saveToCloud = (provider: CloudProviderId, name: string) => saveFromSheet((data) => saveDiagramToCloud(data, provider, name));
  const saveToFile = (name: string) => saveFromSheet((data) => saveDiagramFile(data, null, name));

  /** What the save sheet starts from: the open document's name, without its extension. */
  const saveTargetName = filePath ? diagramFileLabel(filePath).name.replace(/\.json$/i, "") : "Untitled Diagram";
  const handleSaveRef = useRef(handleSave);
  handleSaveRef.current = handleSave;
  const navigateFromEditor = (to: "home" | "settings" | "types") => {
    if (drafts.element.hasChanges()) {
      // Keep the draft intact if the user backs out of navigation. The
      // inspector is non-modal, so its buttons and the toolbar can both act.
      alert("Finish or cancel the element edit before leaving the diagram.");
      return;
    }
    leaveInspector();
    void dispatch({ kind: "navigate", to });
  };
  const handleHome = () => navigateFromEditor("home");
  const handleHomeRef = useRef(handleHome);
  handleHomeRef.current = handleHome;
  const openSettings = () => navigateFromEditor("settings");
  const openLibrary = () => navigateFromEditor("types");
  const openLibraryRef = useRef(openLibrary);
  openLibraryRef.current = openLibrary;
  const openSettingsRef = useRef(openSettings);
  openSettingsRef.current = openSettings;

  // A view whose collapse state differs triggers a full redraw; the camera
  // transition is deferred through this ref and played after the redraw.
  // "home" is resolved then, because it centers on the layout being drawn; so
  // is a function, which is handed that layout and returns where to go (null
  // stays put).
  const pendingCameraRef = useRef<d3.ZoomTransform | "home" | ((data: N2Data) => d3.ZoomTransform | null) | null>(null);
  // Layout morph across the next redraw: snapshot of the previous geometry
  // plus the requested duration (set by collapse toggles and view loads).
  const lastGeometryRef = useRef<DiagramGeometry | null>(null);
  const morphDurationRef = useRef<number | null>(null);
  // When the last layout morph settles (performance.now() time). Overlays
  // drawn at final geometry wait for it rather than framing empty space while
  // expanded elements are still fading in.
  const morphSettlesAtRef = useRef(0);

  // Freeform-style highlight of the view the camera currently shows; cleared
  // by any manual pan/zoom gesture.
  const [activeViewId, setActiveViewId] = useState<string | null>(null);

  const currentViewSnapshot = () => {
    if (!svgRef.current || !n2Data) return null;
    const t = d3.zoomTransform(svgRef.current);
    const collapsedIds = walkElements(n2Data.disciplines)
      .filter(({ el }) => isCollapsedContainer(el))
      .map(({ el }) => el.id);
    return { transform: { k: t.k, x: t.x, y: t.y }, collapsedIds };
  };

  const captureView = () => {
    const snap = currentViewSnapshot();
    if (!snap) return;
    const id = addView(`View ${views.length + 1}`, snap.transform, snap.collapsedIds);
    if (id) setActiveViewId(id);
  };

  const updateSavedView = (viewId: string) => {
    const snap = currentViewSnapshot();
    if (!snap) return;
    updateView(viewId, snap.transform, snap.collapsedIds);
    setActiveViewId(viewId);
  };

  const applySavedView = (view: SavedView) => {
    const target = d3.zoomIdentity.translate(view.transform.x, view.transform.y).scale(view.transform.k);
    setActiveViewId(view.id);
    if (applyViewCollapse(view.collapsedIds)) {
      morphDurationRef.current = 700; // layout morph paces the camera glide
      pendingCameraRef.current = target;
    } else if (svgRef.current && zoomBehaviorRef.current) {
      const svgSelection = d3.select(svgRef.current);
      svgSelection.interrupt();
      svgSelection.transition().duration(700).ease(appleEase).call(zoomBehaviorRef.current.transform, target);
    }
  };
  const applySavedViewRef = useRef(applySavedView);
  applySavedViewRef.current = applySavedView;
  // The camera's two resets, for the keyboard handler; filled in once the
  // handlers below are defined.
  const cameraResetRef = useRef({ actualSize: () => {}, fit: () => {} });
  const viewsRef = useRef(views);
  viewsRef.current = views;

  const wrapSelection = (type: "group" | "partition") => { void dispatch({ kind: "wrap", type }); };
  const wrapSelectionRef = useRef(wrapSelection);
  wrapSelectionRef.current = wrapSelection;

  // The service validates the document and container before invoking this local sheet seam.
  const presentSaveGroup = (snapshot: GroupSnapshot) => {
    setSaveGroupError(null);
    setGroupFields({ name: uniqueGroupName(groupFileName(snapshot.json), groups), description: "" });
    setSavingGroup(snapshot);
  };
  const requestSaveGroup = (elementId: string) => { void dispatch({ kind: "saveGroup", elementId }); };

  /** What the inspector opens on for element `id`, as the canvas has it now. */
  const editRequestFor = (id: string): { id: string; values: ElementValues } | null => {
    const entry = walkElements(dataRef.current.disciplines).find(({ el }) => el.id === id);
    if (!entry) return null;
    const { el, parentId } = entry;
    return {
      id: el.id,
      values: { name: el.name, id: el.id, type: el.type, inputs: [...el.inputs], outputs: [...el.outputs], templateId: el.templateId, parentId, version: elementVersion(el) },
    };
  };

  /** Opens the one selected element in the inspector. */
  const editSelection = () => {
    const ids = selectedIdsRef.current;
    if (ids.length !== 1) return;
    const request = editRequestFor(ids[0]);
    if (request) requestEditRef.current(request);
  };
  const editSelectionRef = useRef(editSelection);
  editSelectionRef.current = editSelection;

  /**
   * Deletes what is selected, as one undo step. One container with something
   * in it is a choice first — its wrapper, or everything — asked beside
   * `near`: the button that was pressed, or the element when it was a key.
   */
  const deleteSelection = (near?: Element | null) => {
    const ids = selectedIdsRef.current;
    if (ids.length === 0) return;
    if (ids.length === 1) {
      const el = dataRef.current.findElement(ids[0]);
      if (el && el.children.length > 0) {
        const anchor =
          near ?? svgRef.current?.querySelector(`g.element-group > rect#${CSS.escape(el.id)}`) ?? svgRef.current;
        const box = anchor?.getBoundingClientRect();
        setPendingDelete({ id: el.id, name: el.name, count: el.children.length, x: box?.left ?? 0, y: box?.top ?? 0, above: near != null });
        return;
      }
    }
    removeElementsById(ids);
    setSelection([]);
  };
  const deleteSelectionRef = useRef(deleteSelection);
  deleteSelectionRef.current = deleteSelection;

  const closeProblems = () => {
    if (editor.getSnapshot().problems.open) void dispatch({ kind: "toggleProblems" });
    setActiveProblemKey(null);
  };
  const toggleProblems = () => { void dispatch({ kind: "toggleProblems" }); };
  const toggleProblemsRef = useRef(toggleProblems);
  toggleProblemsRef.current = toggleProblems;

  // Opening the panel over the diagram moves the camera just far enough to
  // clear it, so the list never hides the elements its rows name. Where a
  // slide would only push the far side of the diagram off the window — an
  // iPad held upright has no width to spare — the camera pulls back instead
  // until the whole diagram fits beside the panel. Closing puts the camera
  // back where it was when the panel opened, the trips the panel made to its
  // problems included — unless the user has moved it since, in which case the
  // diagram is where they want it.
  const panelCameraRef = useRef<{ before: d3.ZoomTransform; last: d3.ZoomTransform } | null>(null);
  useEffect(() => {
    const svg = svgRef.current;
    const zb = zoomBehaviorRef.current;
    if (!svg || !zb) return;
    const glide = (to: d3.ZoomTransform) => d3.select(svg).transition().duration(700).ease(appleEase).call(zb.transform, to);
    if (!problemsOpen) {
      const camera = panelCameraRef.current;
      panelCameraRef.current = null;
      const now = d3.zoomTransform(svg);
      if (camera && sameCamera(now, camera.last) && !sameCamera(now, camera.before)) glide(camera.before);
      return;
    }
    const before = d3.zoomTransform(svg);
    panelCameraRef.current = { before, last: before };
    // Beside a strip on the right the panel stands on that side, and the
    // camera's insets already keep the diagram clear of it.
    if (stripRef.current?.side === "right") return;
    const panelRight = problemsPanelRef.current?.getBoundingClientRect().right ?? 0;
    const content = svg.querySelector<SVGGElement>("g#n2")?.getBoundingClientRect();
    if (!panelRight || !content || content.width === 0) return;
    const overlap = panelRight + 24 - content.left;
    if (overlap <= 0) return;
    const frame = svg.getBoundingClientRect();
    const wasInView = content.left >= frame.left && content.right <= frame.right;
    const bounds = visibleLayoutBounds(dataRef.current);
    let after = before.translate(overlap / before.k, 0);
    if (wasInView && content.right + overlap > frame.right - 16 && bounds) {
      after = toZoomTransform(
        fitTransform(bounds, { width: svg.clientWidth, height: svg.clientHeight }, { insetLeft: panelRight - frame.left + 8, padding: 24, maxScale: before.k }),
      );
    }
    panelCameraRef.current.last = after;
    glide(after);
  }, [problemsOpen]);

  // The inspector docks on the right; when the element it edits would sit
  // under it, the camera slides left just far enough to keep it in view, and
  // slides back on close unless the camera has moved since.
  const inspectorShiftRef = useRef<{ dx: number; after: d3.ZoomTransform } | null>(null);
  useEffect(() => {
    const svg = svgRef.current;
    const zb = zoomBehaviorRef.current;
    if (!svg || !zb) return;
    if (!editingElementId || nativeEditorActive.current) {
      const shift = inspectorShiftRef.current;
      inspectorShiftRef.current = null;
      const now = d3.zoomTransform(svg);
      if (shift && now.x === shift.after.x && now.y === shift.after.y && now.k === shift.after.k) {
        d3.select(svg).transition().duration(700).ease(appleEase).call(zb.translateBy, shift.dx / now.k, 0);
      }
      return;
    }
    const box = svg.querySelector<SVGRectElement>(`g.element-group > rect#${CSS.escape(editingElementId)}`)?.getBoundingClientRect();
    if (!box || box.width === 0) return;
    // m-4 margin + w-80 panel + a 24px breath
    const panelLeft = window.innerWidth - 16 - 320 - 24;
    const overlap = box.right - panelLeft;
    if (overlap <= 0) return;
    const before = d3.zoomTransform(svg);
    const after = before.translate(-overlap / before.k, 0);
    inspectorShiftRef.current = { dx: overlap + (inspectorShiftRef.current?.dx ?? 0), after };
    d3.select(svg).transition().duration(700).ease(appleEase).call(zb.transform, after);
  }, [editingElementId]);

  const canvasCallbacks = useRef({ presentSaveGroup });
  canvasCallbacks.current = { presentSaveGroup };
  const canvasSummary = useRef({ zoom: zoomLevel, activeViewId });
  canvasSummary.current = { zoom: zoomLevel, activeViewId };
  useLayoutEffect(() => editor.registerCanvas({
    documentId,
    // The add menu is a popover a click outside dismisses; only the native
    // one, a sheet, holds the editor.
    blocked: () => exportBusyRef.current || formBlocksRef.current() || (nativeEditorActive.current && menuAnchorState.current !== null) || pendingDeleteState.current !== null ||
      savingGroupState.current !== null || choosingSaveTargetState.current || pendingEditState.current !== null,
    summary: () => canvasSummary.current,
    requestSaveGroup: snapshot => canvasCallbacks.current.presentSaveGroup(snapshot),
    reset: () => {
      drafts.refresh();
      setInsertIndex(null); setInsertParentId(null); setMenuAnchor(null); setEditingElement(null);
      setPendingEdit(null); editorDirtyRef.current = false; setElementMenu(null); touchGapRef.current = null;
      setChoosingSaveTarget(false); setSaveTargetError(null);
      setPendingDelete(null); setSavingGroup(null); setSaveGroupError(null); setConnCell(null);
      setEditingProcess(null); setHoverConn(null); setPinnedConns([]); setActiveProblemKey(null);
      setActiveViewId(null); canvasSummary.current = { ...canvasSummary.current, activeViewId: null };
      pendingCameraRef.current = null; lastGeometryRef.current = null;
      morphDurationRef.current = null; morphSettlesAtRef.current = 0; openedFromPanelRef.current = false;
      originalStyleRef.current = { saved: false, style: undefined }; setExportFrame(null);
      setFigureWidth(6.5); setFigureHeight(4.5); setFigureUnit("in"); setExportFormat("svg");
      setDiagramScale(1); setExportFontPt(14); setLinkFontToScale(true);
    },
  }), [editor, documentId]);
  useLayoutEffect(() => { editor.refresh(); }, [editor, zoomLevel, activeViewId]);

  /** The strip's width on its side, where the toolbar stands in one. */
  const stripInsets = (): Insets | null => {
    if (nativeEditorActive.current) return nativeCameraInsets.current;
    const side = stripRef.current?.side;
    const width = stripInsetRef.current;
    if (!side || width === undefined) return null;
    return side === "right" ? { left: 0, right: width } : { left: width, right: 0 };
  };

  const documentBarInset = (viewport: DOMRect) =>
    Math.max(0, (documentBarRef.current?.getBoundingClientRect().bottom ?? viewport.top) - viewport.top);

  /** The canvas the toolbar leaves uncovered, in svg pixels. */
  const toolbarInsets = (): Insets => {
    const svg = svgRef.current;
    return stripInsets() ?? {
      left: toolbarRef.current?.getBoundingClientRect().right || TOOLBAR_INSET, right: 0,
      top: svg ? documentBarInset(svg.getBoundingClientRect()) : 0,
    };
  };

  /** Where the camera's home centers the diagram: clear of a strip, otherwise the whole canvas. */
  const homeInsets = (): Insets => stripInsets() ?? NO_INSETS;
  /** The camera's home on this canvas; anchored at the top-left on a phone, centered elsewhere. */
  const homeCamera = (data: N2Data, svg: SVGSVGElement) =>
    homeTransform(data, svg.clientWidth, svg.clientHeight, homeInsets(), nativeEditorActive.current || !!stripRef.current);

  /** The canvas the toolbar and the Problems panel beside it leave uncovered, in svg pixels. */
  const panelInsets = (): Insets => {
    const svg = svgRef.current;
    const panel = problemsPanelRef.current;
    const toolbar = toolbarInsets();
    if (!svg || !panel) return toolbar;
    const box = svg.getBoundingClientRect();
    const rect = panel.getBoundingClientRect();
    if (rect.width === 0) return toolbar;
    // Beside a strip on the right, the panel covers that side instead
    if (stripRef.current?.side === "right") return { ...toolbar, right: box.right - rect.left + 8 };
    return { ...toolbar, left: rect.right - box.left + 8 };
  };

  /** Opens the connection popover over a cell, as seen through `transform`. */
  const openCellAt = (data: N2Data, sourceId: string, targetId: string, transform: d3.ZoomTransform, expected = sceneVersion) => {
    const svg = svgRef.current;
    const src = data.findElement(sourceId);
    const tgt = data.findElement(targetId);
    if (!svg || !src || !tgt) return;
    const rect = svg.getBoundingClientRect();
    const [cx, cy] = transform.apply([tgt.x + tgt.width / 2, src.y + src.height / 2]);
    const panelRight = problemsPanelRef.current?.getBoundingClientRect().right ?? 0;
    openedFromPanelRef.current = true;
    setConnCell({ sourceId, targetId, x: Math.max(rect.left + cx, panelRight + 8), y: rect.top + cy }, expected);
  };

  /**
   * Takes the camera to a problem. A soft reveal pans to it as the diagram
   * stands, settling on the collapsed container that hides it; a full one
   * first expands that container — one undo step, not a dirtying edit, the
   * same as applying a saved view — and glides once the new layout exists.
   * Zoom is kept if the problem fits, and never goes past 100% to get closer.
   */
  const revealProblem = (problem: Problem, depth: RevealDepth, openCell?: { sourceId: string; targetId: string }) => {
    setActiveProblemKey(problem.key);
    const target = problem.target;
    const svg = svgRef.current;
    const zoomBehavior = zoomBehaviorRef.current;
    if (!target || !n2Data || !svg || !zoomBehavior) return;
    setActiveViewId(null);

    const insets = panelInsets();
    const k = d3.zoomTransform(svg).k;
    let revealVersion = sceneVersion;
    const land = (data: N2Data): d3.ZoomTransform | null => {
      const box = problemBox(data, target);
      if (!box) return null;
      const transform = toZoomTransform(
        fitTransform(box, { width: svg.clientWidth, height: svg.clientHeight }, { ...cameraInsets(insets), padding: 48, maxScale: Math.max(k, 1) }),
      );
      if (openCell) openCellAt(data, openCell.sourceId, openCell.targetId, transform, revealVersion);
      // A trip the panel made: closing the panel still knows the way back.
      if (panelCameraRef.current) panelCameraRef.current.last = transform;
      return transform;
    };

    if (depth === "full") {
      const ids = target.kind === "elements" ? target.ids : [target.sourceId, target.targetId];
      const hiding = new Set(
        ids.flatMap((id) => ancestorIds(n2Data.disciplines, id)).filter((id) => {
          const el = n2Data.findElement(id);
          return el !== null && isCollapsedContainer(el);
        }),
      );
      if (hiding.size > 0) {
        const keep = walkElements(n2Data.disciplines)
          .filter(({ el }) => isCollapsedContainer(el) && !hiding.has(el.id))
          .map(({ el }) => el.id);
        if (applyViewCollapse(keep)) {
          revealVersion = version(diagram);
          morphDurationRef.current = 700;
          pendingCameraRef.current = land;
          return;
        }
      }
    }

    const transform = land(dataRef.current);
    if (!transform) return;
    const svgSelection = d3.select(svg);
    svgSelection.interrupt();
    svgSelection.transition().duration(700).ease(appleEase).call(zoomBehavior.transform, transform);
  };

  const fixProblem = (problem: Problem) => {
    const fix = problem.fix;
    if (!fix) return;
    switch (fix.kind) {
      case "remove-connections":
        removeConnections(fix.ownerId, fix.connections);
        break;
      case "repair-source-ids":
        repairConnectionSources(fix.ownerId);
        break;
      case "expand-process-step":
        expandProcessStep(fix.processIndex, fix.stepIndex);
        break;
      case "remove-process-step":
        removeProcessStep(fix.processIndex, fix.stepIndex);
        break;
      case "add-solver":
        addSolver(fix.containerId);
        break;
      case "route-through-solver":
        routeThroughSolver(fix.solverId, fix.containerId);
        break;
      case "loop-through-solver":
        loopThroughSolver(fix.processIndex, fix.solverId, fix.containerId);
        break;
      case "declare-variables":
        declareVariables(fix.elementId, fix.side, fix.names);
        break;
      case "renumber-duplicates":
        renumberDuplicates(fix.id);
        break;
      case "dismiss-open-warning":
        dismissOpenWarning(fix.index);
        break;
    }
    // The row just fixed is gone, and the keyboard with it; keep it in the list
    problemsPanelRef.current?.focus({ preventScroll: true });
  };

  const returnFocusToPanel = () => {
    if (!openedFromPanelRef.current) return;
    openedFromPanelRef.current = false;
    problemsPanelRef.current?.focus({ preventScroll: true });
  };

  const restoreCanvasFocus = () => {
    restoringCanvas.current = document.activeElement?.matches(":focus-visible") ?? false;
    svgRef.current?.focus({ preventScroll: true });
    restoringCanvas.current = false;
  };

  const closeConnCell = () => {
    if (drafts.connection.getSnapshot().open) drafts.connection.dispatch(drafts.connection.intent({ kind: "cancel" }));
    setConnCell(null);
    if (!openedFromPanelRef.current && toolMode === "connections") restoreCanvasFocus();
    returnFocusToPanel();
  };

  const closeProcessEditor = () => {
    if (drafts.process.getSnapshot().open) drafts.process.dispatch(drafts.process.intent({ kind: "cancel" }));
    setEditingProcess(null);
    returnFocusToPanel();
  };

  /**
   * Opens the editor a problem is fixed in, with the camera on the problem
   * behind it: the connection popover over the cell, or the process the bad
   * step is in. Each of those editors marks what is wrong itself.
   */
  const openProblem = (problem: Problem) => {
    const open = problem.open;
    if (!open || !n2Data || !current(diagram, sceneVersion)) return;
    if (open.kind === "connection") {
      revealProblem(problem, "full", { sourceId: open.sourceId, targetId: open.targetId });
      return;
    }
    const proc = n2Data.processes[open.processIndex];
    if (!proc) return;
    revealProblem(problem, "full");
    openedFromPanelRef.current = true;
    setEditingProcess({ index: open.processIndex }, version(diagram));
  };

  // Esc in the panel closes what the panel opened before the panel itself
  const handleProblemsEscape = () => {
    if (connCell) closeConnCell();
    else closeProblems();
  };

  // The menu bar's checkmarks: the mode, and whether Problems is showing
  useEffect(() => {
    setMenuChecked([`mode-${toolMode}`, ...(problemsOpen ? ["problems"] : [])]);
  }, [toolMode, problemsOpen]);
  useEffect(() => () => setMenuChecked([]), []);

  // Keyboard shortcuts for tool modes and zoom
  useEffect(() => {
    const zoomBy = (factor: number) => {
      const svg = svgRef.current;
      const zb = zoomBehaviorRef.current;
      if (svg && zb) d3.select(svg).call(zb.scaleBy, factor);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) return;
      if ((e.metaKey || e.ctrlKey) && e.key === ",") {
        e.preventDefault();
        openSettingsRef.current();
        return;
      }
      // Shift as well as the action key: plain ⌘H is the system's Hide on
      // macOS, claimed by the app menu before the page is ever told about it,
      // so a shortcut bound there would work on Windows and Linux and appear
      // broken on the Mac.
      if (isActionChord(e, "h", { shift: true })) {
        e.preventDefault();
        handleHomeRef.current();
        return;
      }
      // VS Code's Problems chord. Shift keeps it clear of ⌘M, Minimize.
      if (isActionChord(e, "m", { shift: true })) {
        e.preventDefault();
        toggleProblemsRef.current();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        handleSaveRef.current(e.shiftKey);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        void dispatchRef.current({ kind: e.shiftKey ? "redo" : "undo" });
        return;
      }
      // Saving a selected group is the third thing done to a group, after
      // making one (⌘G) and making a partition (⇧⌘G). Matched before them,
      // and through isActionChord, so the plain chords do not swallow it.
      if (isActionChord(e, "g", { alt: true })) {
        e.preventDefault();
        void dispatchRef.current({ kind: "requestSaveGroup" });
        return;
      }
      if (isActionChord(e, "g") || isActionChord(e, "g", { shift: true })) {
        e.preventDefault();
        if (editor.getSnapshot().mode === "select") wrapSelectionRef.current(e.shiftKey ? "partition" : "group");
        return;
      }
      // Cmd/Ctrl zoom, matched before the guard below drops every chord on
      // the action key (#39). iPadOS gives web content no way to see a
      // trackpad pinch, so on a Magic Keyboard this is the only zoom the hands
      // can reach without leaving the keyboard for the on-screen controls.
      if ((e.metaKey || e.ctrlKey) && !e.altKey) {
        if (e.key === "+" || e.key === "=") {
          e.preventDefault();
          zoomBy(1.2);
          return;
        }
        if (e.key === "-" || e.key === "_") {
          e.preventDefault();
          zoomBy(1 / 1.2);
          return;
        }
        // The same reset as the pill's 1:1 and ⇧0, so "Actual Size" is one
        // command whether it comes from the menu bar, the keys, or the pill.
        if (e.key === "0" && !e.shiftKey) {
          e.preventDefault();
          cameraResetRef.current.actualSize();
          return;
        }
      }
      // Don't let modifier combos (e.g. Cmd+C) trigger single-key tool shortcuts
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      // With the inspector open Escape closes that and no more: the selection
      // it was opened from is still what the bar is about when it comes back.
      if (e.key === "Escape" && toolModeRef.current === "select" && selectedIdsRef.current.length > 0 && editingElementIdRef.current === null) {
        void dispatchRef.current({ kind: "clearSelection" });
        return;
      }
      // What the selection bar's Edit and Delete do, from the keys. A key
      // pressed on a focused button is that button's, not the selection's.
      if (toolModeRef.current === "select" && selectedIdsRef.current.length > 0 && !e.shiftKey && !(e.target instanceof HTMLButtonElement)) {
        if (e.key === "Backspace" || e.key === "Delete") {
          e.preventDefault();
          deleteSelectionRef.current();
          return;
        }
        if (e.key === "Enter" && selectedIdsRef.current.length === 1 && editingElementIdRef.current === null) {
          e.preventDefault();
          editSelectionRef.current();
          return;
        }
      }
      if (e.key === "Escape" && toolModeRef.current === "export") {
        setToolMode("pan");
        return;
      }
      // Digits jump to the Nth saved view (view manipulation → pan mode only)
      if (editor.getSnapshot().mode === "pan" && /^[1-9]$/.test(e.key)) {
        const view = viewsRef.current[Number(e.key) - 1];
        if (view) {
          e.preventDefault();
          applySavedViewRef.current(view);
          return;
        }
      }
      // ⇧0 and ⇧1 are the camera's two resets, as in most canvas apps. Matched
      // on the physical key, since Shift turns "1" into "!" on most layouts.
      if (e.shiftKey && (e.code === "Digit0" || e.code === "Digit1")) {
        e.preventDefault();
        if (e.code === "Digit0") cameraResetRef.current.actualSize();
        else cameraResetRef.current.fit();
        return;
      }
      if (e.key === "a") setToolMode("select");
      if (e.key === "v") setToolMode("pan");
      if (e.key === "c") setToolMode("connections");
      if (e.key === "x") setToolMode("processes");
      if (e.key === "e") setToolMode("export");
      if (e.key === "t") openLibraryRef.current();
      // Shift alone zooms too: no modifier claims it on any host.
      if (e.shiftKey && (e.key === "+" || e.key === "=")) {
        e.preventDefault();
        zoomBy(1.2);
      }
      if (e.shiftKey && (e.key === "-" || e.key === "_")) {
        e.preventDefault();
        zoomBy(1 / 1.2);
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, []);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;

    // Preserve existing zoom transform so the view doesn't reset on re-render
    const existingTransform = (svg as unknown as { __zoom?: d3.ZoomTransform }).__zoom ?? null;

    const svgSelection = d3.select(svg);
    svgSelection.selectAll("*").remove();

    // Background rect for capturing mouse events on empty space
    svgSelection
      .append("rect")
      .attr("width", "100%")
      .attr("height", "100%")
      .attr("fill", canvasColor(tokens, theme));

    // Group that receives pan/zoom transform
    const n2 = svgSelection.append("g").attr("id", "n2");

    // Render diagram into the group
    const data = n2Data ?? new N2Data();
    data.annotate = true;
    // Export mode shows the sheet, whatever the theme: what is on screen is what
    // the figure will look like.
    data.isDarkMode = theme === "dark" && toolModeRef.current !== "export";
    data.style = diagramStyleInput;
    data.createDiagram(0, 0, n2);
    // App-level diagram styling: container boundaries first, then (on the dark
    // canvas) lift the style's white-sheet colors to legible tints. Name tabs
    // are drawn after the morph below so they can ride the layout motion.
    styleContainerBoundaries(n2, data);
    if (data.isDarkMode) recolorForDarkCanvas(n2, data);

    // Morph the fresh render from the previous layout when a collapse toggle
    // or view load asked for it (theme changes and edits redraw instantly)
    const nextGeometry = captureGeometry(data, n2);
    const morphMs = morphDurationRef.current;
    morphDurationRef.current = null;
    if (morphMs && lastGeometryRef.current) {
      morphSettlesAtRef.current = performance.now() + morphMs;
      morphDiagram(n2, lastGeometryRef.current, nextGeometry, morphMs);
      drawContainerTabs(n2, data, { prev: lastGeometryRef.current, next: nextGeometry, duration: morphMs });
    } else {
      drawContainerTabs(n2, data);
    }
    lastGeometryRef.current = nextGeometry;

    // Store refs for the add-button effect
    n2GroupRef.current = n2;
    dataRef.current = data;

    // The camera is drawn on every input, because deferring it costs a frame
    // of lag. Only the zoom readout waits for the next frame: re-rendering it
    // on each zoom step is React work and layout the diagram doesn't need.
    let readoutFrame: number | null = null;
    let readoutScale = existingTransform?.k ?? 1;
    const showZoomLevel = (k: number) => {
      if (k === readoutScale || readoutFrame !== null) return;
      readoutFrame = requestAnimationFrame(() => {
        readoutFrame = null;
        readoutScale = d3.zoomTransform(svg).k;
        setZoomLevel(readoutScale);
      });
    };

    // Set up d3.zoom for drag-to-pan and touch gestures
    const zoomBehavior = d3
      .zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.3, 5])
      .filter((event) => {
        // Allow programmatic calls (no sourceEvent)
        if (!event) return true;
        // Block drag-to-pan unless in pan or export mode
        if (event.type === "mousedown" || event.type === "touchstart") {
          return toolModeRef.current === "pan" || toolModeRef.current === "export";
        }
        return true;
      })
      .on("start", (event) => {
        if (event.sourceEvent && event.sourceEvent.type !== "wheel") {
          setCursor("grabbing");
        }
      })
      .on("zoom", (event: d3.D3ZoomEvent<SVGSVGElement, unknown>) => {
        n2.attr("transform", event.transform.toString());
        n2.selectAll<SVGGElement, unknown>(".zoom-fixed").attr("transform", `scale(${1 / event.transform.k})`);
        positionAppendButton(event.transform);
        showZoomLevel(event.transform.k);

        if (event.sourceEvent) {
          // A manual pan/zoom means the camera no longer matches a saved view
          setActiveViewId(null);
          if (event.sourceEvent.type === "wheel") {
            setCursor(event.sourceEvent.deltaY < 0 ? "zoom-in" : "zoom-out");
          } else {
            setCursor("grabbing");
          }
        }
      })
      .on("end", () => setCursor("default"));

    svgSelection.call(zoomBehavior);
    zoomBehaviorRef.current = zoomBehavior;

    // Restore previous transform or center the diagram on first render. A
    // canvas with no size yet has no center to find, so it keeps the identity.
    if (existingTransform) {
      n2.attr("transform", existingTransform.toString());
      // The redraw may have cancelled a readout update the camera was owed.
      setZoomLevel(existingTransform.k);
      (svg as unknown as { __zoom: d3.ZoomTransform }).__zoom = existingTransform;
    } else if (svg.clientWidth > 0 && svg.clientHeight > 0) {
      const centerTransform = homeCamera(data, svg);
      n2.attr("transform", centerTransform.toString());
      (svg as unknown as { __zoom: d3.ZoomTransform }).__zoom = centerTransform;
      openingCameraRef.current = centerTransform;
    }

    positionAppendButton(d3.zoomTransform(svg));

    // A saved view or Home was applied with a collapse change: the redraw has
    // landed, now glide the camera to where it asked to go
    const pendingCamera = pendingCameraRef.current;
    if (pendingCamera) {
      pendingCameraRef.current = null;
      const target =
        pendingCamera === "home"
          ? homeCamera(data, svg)
          : typeof pendingCamera === "function"
            ? pendingCamera(data)
            : pendingCamera;
      if (target) svgSelection.transition().duration(700).ease(appleEase).call(zoomBehavior.transform, target);
    }

    // Remove d3.zoom's built-in wheel handler so we can fully control it
    svgSelection.on("wheel.zoom", null);

    // The web platform reports mouse wheels and touchpad scrolling through the
    // same event type, so classify each gesture from its delta characteristics.
    const classifyWheelNavigation = createWheelNavigationClassifier();

    // WebKit reports a pinch through its own GestureEvent rather than the
    // Ctrl-modified wheel stream Chromium uses, so on iPadOS the pinch arrives
    // as an unmodified wheel and the classifier reads it as a two-finger pan.
    // While a gesture is running the wheel stream is ignored entirely, so the
    // two paths cannot both act on the same pinch.
    let gestureScaleAtStart = 0;
    let gestureAnchor: [number, number] = [0, 0];
    const gestureActive = () => gestureScaleAtStart > 0;

    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (gestureActive()) return;

      if (classifyWheelNavigation(event) === "pan") {
        // Two-finger touchpad scroll — preserve both movement axes.
        const t = d3.zoomTransform(svg);
        const newTransform = d3.zoomIdentity
          .translate(t.x - event.deltaX, t.y - event.deltaY)
          .scale(t.k);
        svgSelection.call(zoomBehavior.transform, newTransform);
      } else {
        // Physical wheel or touchpad pinch — zoom toward the pointer.
        const point = d3.pointer(event, svg);
        svgSelection.call(zoomBehavior.scaleBy, wheelZoomFactor(event), point);
      }
    };

    svg.addEventListener("wheel", handleWheel, { passive: false });

    // A pinch reaches us two ways and both land here, so they cannot drift:
    // WebKit's GestureEvent for a pinch on the screen, and PreludeViewController
    // forwarding a trackpad pinch that web content is never told about. Both
    // report scale cumulatively against the gesture's start.
    const beginPinch = (x: number, y: number) => {
      gestureScaleAtStart = d3.zoomTransform(svg).k;
      gestureAnchor = [x, y];
    };

    // Anchor on the transform captured at the start rather than compounding per
    // event; compounding drifts badly over a long pinch.
    const updatePinch = (scale: number) => {
      if (!gestureActive()) return;
      svgSelection.call(zoomBehavior.scaleTo, gestureScaleAtStart * scale, gestureAnchor);
    };

    const endPinch = () => {
      gestureScaleAtStart = 0;
    };

    // GestureEvent is WebKit-only and absent from lib.dom.
    const gestureScale = (event: Event) => (event as Event & { scale?: number }).scale ?? 1;

    // d3.zoom's filter admits touchstart in pan and export mode, so there it
    // already runs its own pinch handling for screen touches. Acting on the
    // gesture as well would zoom twice; only take over where it declines.
    const d3OwnsScreenPinch = () => toolModeRef.current === "pan" || toolModeRef.current === "export";

    const handleGestureStart = (event: Event) => {
      if (d3OwnsScreenPinch()) return;
      event.preventDefault();
      const [x, y] = d3.pointer(event, svg);
      beginPinch(x, y);
    };

    const handleGestureChange = (event: Event) => {
      event.preventDefault();
      updatePinch(gestureScale(event));
    };

    const handleGestureEnd = (event: Event) => {
      event.preventDefault();
      endPinch();
    };

    svg.addEventListener("gesturestart", handleGestureStart, { passive: false });
    svg.addEventListener("gesturechange", handleGestureChange, { passive: false });
    svg.addEventListener("gestureend", handleGestureEnd, { passive: false });

    // Called from PreludeViewController with the pinch centre in CSS pixels.
    // The native recognizer covers the whole web view, so a pinch that started
    // over the toolbar is ignored rather than zooming the diagram behind it.
    const nativePinch = (phase: string, scale: number, x: number, y: number) => {
      if (phase === "start") {
        const hit = document.elementFromPoint(x, y);
        if (hit !== svg && !(hit !== null && svg.contains(hit))) return;
        const [px, py] = d3.pointer({ clientX: x, clientY: y }, svg);
        beginPinch(px, py);
      } else if (phase === "change") {
        updatePinch(scale);
      } else {
        endPinch();
      }
    };
    (window as unknown as { __preludePinch?: typeof nativePinch }).__preludePinch = nativePinch;

    return () => {
      if (readoutFrame !== null) cancelAnimationFrame(readoutFrame);
      svg.removeEventListener("wheel", handleWheel);
      svg.removeEventListener("gesturestart", handleGestureStart);
      svg.removeEventListener("gesturechange", handleGestureChange);
      svg.removeEventListener("gestureend", handleGestureEnd);
      delete (window as unknown as { __preludePinch?: typeof nativePinch }).__preludePinch;
    };
  }, [n2Data, theme, tokens, diagramStyleInput, styleBoundary]);

  // Update SVG background rect when switching to/from export mode
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const bgRect = d3.select(svg).select<SVGRectElement>(":scope > rect");
    if (!bgRect.empty()) {
      bgRect.attr("fill", toolMode === "export" ? tokens.chrome[800] : canvasColor(tokens, theme));
    }
  }, [toolMode, tokens]);

  // Add/remove "+" buttons when tool mode changes (without re-rendering the diagram)
  useEffect(() => {
    const n2 = n2GroupRef.current;
    if (!n2) return;

    n2.selectAll(".add-element-btn").remove();
    n2.selectAll(".add-target-outline").remove();
    n2.selectAll(".delete-element-btn").remove();
    n2.selectAll(".save-group-btn").remove();
    n2.selectAll(".edit-click-handle").remove();
    n2.selectAll(".select-highlight").remove();
    n2.selectAll(".edit-highlight").remove();
    if (svgRef.current) {
      d3.select(svgRef.current)
        .on("mousemove.addgap", null)
        .on("pointerdown.addgap", null)
        .on("pointerup.addgap", null);
    }

    if (toolMode !== "select") return;

    const data = dataRef.current;
    const elems = data.disciplines;
    const k0 = svgRef.current ? d3.zoomTransform(svgRef.current).k : 1;
    const btnSize = CONTROL_PX.add;

    // Click-to-edit handles go in first so add/delete buttons stay clickable on
    // top of them; containers before their children so children stay clickable too
    const allElems = walkVisibleElements(data.disciplines);
    const toggleSelection = (id: string) => { void dispatch({ kind: "toggleSelection", elementId: id }); };

    for (const { el: elem, parentId } of allElems) {
      // A long press stands in for Cmd+click on a bare tablet. Set by the
      // press timer and read by the click that follows, so the press does not
      // also open the editor.
      let longPressed = false;
      // Whether the click now arriving was a finger's. Read off the press
      // rather than the click: not every engine gives a click a pointerType.
      let touchDown = false;
      let pressTimer: ReturnType<typeof setTimeout> | undefined;
      const editValues = (): ElementValues => ({
        name: elem.name,
        id: elem.id,
        type: elem.type,
        inputs: [...elem.inputs],
        outputs: [...elem.outputs],
        templateId: elem.templateId,
        parentId,
        version: elementVersion(elem),
      });
      const cancelPress = () => {
        if (pressTimer !== undefined) clearTimeout(pressTimer);
        pressTimer = undefined;
      };

      n2.append("rect")
        .attr("class", "edit-click-handle")
        .attr("x", elem.x)
        .attr("y", elem.y)
        .attr("width", elem.width)
        .attr("height", elem.height)
        .attr("fill", "transparent")
        .style("cursor", "pointer")
        .on("pointerdown", (event: PointerEvent) => {
          // Mouse and trackpad already have Cmd+click, and starting a timer for
          // them would make a slow, ordinary click select instead of edit.
          touchDown = event.pointerType !== "mouse";
          if (!touchDown) return;
          longPressed = false;
          cancelPress();
          pressTimer = setTimeout(() => {
            longPressed = true;
            selectionFeedback();
            toggleSelection(elem.id);
          }, LONG_PRESS_MS);
        })
        .on("pointerup pointercancel pointerleave", cancelPress)
        .on("click", (event: MouseEvent) => {
          event.stopPropagation();
          cancelPress();
          // The press already toggled the selection; opening the editor now
          // would bury the thing the user was selecting.
          if (longPressed) {
            longPressed = false;
            return;
          }
          // A finger that lands on an element's edge presses the canvas beside it, and WebKit
          // then hands the click to the element as the nearest thing to tap: this handle saw no
          // press of its own, so the last pointer anywhere answers for it.
          const byTouch = touchDown || lastPointerIsTouch();
          touchDown = false;
          // Cmd/Ctrl+click builds a multi-selection for wrapping in a group/partition
          if (event.metaKey || event.ctrlKey) {
            toggleSelection(elem.id);
            return;
          }
          // A finger selects, and the selection bar carries what a pointer
          // finds on the element's corners. There is no hover to say which
          // element a tap is about to act on, so the first tap only says
          // which; a tap on the one already selected opens it.
          if (byTouch && editingElementIdRef.current === null) {
            const ids = selectedIdsRef.current;
            if (ids.length > 1) {
              toggleSelection(elem.id);
              return;
            }
            if (ids[0] !== elem.id) {
              selectOnlyRef.current(elem.id);
              return;
            }
          }
          requestEditRef.current({ id: elem.id, values: editValues() });
        })
        .on("contextmenu", (event: MouseEvent) => {
          // A secondary click: the same actions the selection bar carries,
          // where the pointer is. A finger's long press already means
          // "select", so it is not given a second meaning here.
          event.preventDefault();
          event.stopPropagation();
          if (lastPointerIsTouch()) return;
          if (!selectedIdsRef.current.includes(elem.id)) selectOnlyRef.current(elem.id);
          setElementMenu({ x: event.clientX, y: event.clientY });
        });
    }

    // Selection highlights sit above the handles but don't intercept clicks.
    // A ring stood off the box rather than a stroke on it: painted over the
    // border it hid the type color, the one thing that says what is selected.
    const ringGap = 3;
    // The element open in the editor is ringed too: the dialog dims the
    // canvas rather than hiding it, so what is being edited stays findable.
    const ringed = new Set(selectedIds);
    if (editingElementId) ringed.add(editingElementId);
    for (const { el: elem } of allElems) {
      if (!ringed.has(elem.id)) continue;
      n2.append("rect")
        .attr("class", selectedIds.includes(elem.id) ? "select-highlight" : "edit-highlight")
        .attr("x", elem.x - ringGap)
        .attr("y", elem.y - ringGap)
        .attr("width", elem.width + ringGap * 2)
        .attr("height", elem.height + ringGap * 2)
        .attr("rx", elem.radius + ringGap)
        .attr("fill", "none")
        .attr("stroke", tokens.accent[500])
        .attr("stroke-width", 2)
        .attr("pointer-events", "none");
    }

    // Top-level gaps, plus the center of an empty container and the gaps
    // between children of expanded containers.
    const gaps: { x: number; y: number; index: number; parentId: string | null }[] = [];
    if (elems.length === 0) {
      gaps.push({ x: 0, y: 0, index: 0, parentId: null });
    } else {
      gaps.push({ x: elems[0].x, y: elems[0].y, index: 0, parentId: null });
      for (let i = 0; i < elems.length; i++) {
        gaps.push({ x: elems[i].x + elems[i].width, y: elems[i].y + elems[i].height, index: i + 1, parentId: null });
      }
    }
    for (const { el } of allElems) {
      if (!CONTAINER_TYPES.has(el.type)) continue;
      // No insertion points inside a collapsed container — its interior is hidden
      if (isCollapsedContainer(el)) continue;
      if (el.children.length === 0) {
        gaps.push({ x: el.x + el.width / 2, y: el.y + el.height / 2, index: 0, parentId: el.id });
      } else {
        // Between consecutive children only — the container's own corners stay
        // reserved for inserting next to the group at its parent level
        for (let i = 0; i < el.children.length - 1; i++) {
          const c = el.children[i];
          gaps.push({ x: c.x + c.width, y: c.y + c.height, index: i + 1, parentId: el.id });
        }
      }
    }

    // The end has a permanent button. Keep that gap in the proximity
    // calculation so approaching it never reveals a second nearby button.
    const appendGap = gaps[elems.length];
    // Solid, never dashed: a dashed outline is how a group boundary is drawn,
    // and this one marks a destination, not a container.
    const outlineGap = 4;
    const targetOutline = n2
      .append("rect")
      .attr("class", "add-target-outline")
      .attr("fill", tokens.accent[500])
      .attr("fill-opacity", 0.06)
      .attr("stroke", tokens.accent[500])
      .attr("stroke-opacity", 0.6)
      .attr("stroke-width", 1.5)
      .attr("pointer-events", "none")
      .style("display", "none");

    const addBtn = n2
      .append("g")
      .attr("class", "add-element-btn")
      .style("cursor", "pointer")
      .style("display", "none");

    // Inner group carries the grow-in animation so the outer group's
    // translate (repositioning while visible) stays instant; the group between
    // them holds the button's screen size against the camera's zoom.
    const addBtnInner = appendZoomFixed(addBtn, k0).append("g");

    addBtnInner
      .append("circle")
      .attr("r", btnSize / 2)
      .attr("fill", tokens.solid.fill)
      .attr("stroke", tokens.solid.ink)
      .attr("stroke-width", 1.5);

    addBtnInner
      .append("line")
      .attr("x1", 0)
      .attr("y1", -btnSize * 0.25)
      .attr("x2", 0)
      .attr("y2", btnSize * 0.25)
      .attr("stroke", tokens.solid.ink)
      .attr("stroke-width", 1.75)
      .attr("stroke-linecap", "round");

    addBtnInner
      .append("line")
      .attr("x1", -btnSize * 0.25)
      .attr("y1", 0)
      .attr("x2", btnSize * 0.25)
      .attr("y2", 0)
      .attr("stroke", tokens.solid.ink)
      .attr("stroke-width", 1.75)
      .attr("stroke-linecap", "round");

    // Under a finger the button answers across a 44pt circle. It is switched
    // on only when a tap revealed the button, so a pointer still has to be on
    // the disc itself, as it always has. Appended last: the disc stays the
    // first circle, which is the one the hover handlers recolor.
    const addHit = addBtnInner
      .append("circle")
      .attr("class", "add-element-hit")
      .attr("r", CONTROL_PX.touch / 2)
      .attr("fill", "transparent")
      .attr("pointer-events", "none");

    addBtn
      .on("mouseenter", function () {
        d3.select(this).select("circle").attr("fill", tokens.solid.hover);
      })
      .on("mouseleave", function () {
        d3.select(this).select("circle").attr("fill", tokens.solid.fill);
      });

    let activeGap = gaps[0];
    let addVisible = false;
    const hideAdd = () => {
      addVisible = false;
      addBtn.style("display", "none");
      targetOutline.style("display", "none");
    };
    const showAt = (gap: (typeof gaps)[number], options: { byTouch?: boolean; animate?: boolean } = {}) => {
      if (gap === appendGap && elems.length && !nativeEditorActive.current) {
        touchGapRef.current = null;
        hideAdd();
        return;
      }
      // Re-play the grow-in whenever the button appears OR jumps to a new gap,
      // so every materialization reads as the button growing from its center
      const grow = options.animate !== false && (!addVisible || activeGap !== gap);
      activeGap = gap;
      addVisible = true;
      addHit.attr("pointer-events", options.byTouch ? "all" : "none");
      const siblings = gap.parentId ? data.findElement(gap.parentId)?.children ?? [] : elems;
      const insertTarget = siblings[gap.index] ?? siblings[siblings.length - 1];
      addBtn.attr("data-native-control", canvasControl(JSON.stringify(["insert", gap.parentId, gap.index]), "insert", "Insert element here", { kind: "insert", targetId: insertTarget?.id ?? gap.parentId, placement: insertTarget ? gap.index < siblings.length ? "before" : "after" : gap.parentId ? "inside" : "end" }));
      addBtn.attr("transform", `translate(${gap.x}, ${gap.y})`).style("display", null);
      if (grow) {
        addBtnInner
          .interrupt()
          .attr("transform", "scale(0.3)")
          .style("opacity", 0.4)
          .transition()
          .duration(140)
          .ease(d3.easeCubicOut)
          .attr("transform", "scale(1)")
          .style("opacity", 1);
      }
      // Inserting into a container is disambiguated by outlining the target
      const target = gap.parentId ? allElems.find(({ el }) => el.id === gap.parentId) : undefined;
      if (target) {
        targetOutline
          .attr("x", target.el.x - outlineGap)
          .attr("y", target.el.y - outlineGap)
          .attr("width", target.el.width + outlineGap * 2)
          .attr("height", target.el.height + outlineGap * 2)
          .attr("rx", target.el.radius + outlineGap)
          .style("display", null);
      } else {
        targetOutline.style("display", "none");
      }
    };

    addBtn.on("click", (event: MouseEvent) => {
      event.stopPropagation();
      touchGapRef.current = null;
      setInsertIndex(activeGap.index);
      setInsertParentId(activeGap.parentId);
      setMenuAnchor({ x: event.clientX, y: event.clientY });
    });

    // Corner-button reveal (delete, collapse toggle) is driven by the same
    // svg-level mousemove as the "+" (not per-rect mouseenter, which
    // overlapping SVG nodes can steal/delay). All buttons of the innermost
    // hovered element show together; each has its own off-corner hit circle.
    const delSize = CONTROL_PX.corner;
    const delControls: { id: string; x: number; y: number; w: number; h: number; onButton: (px: number, py: number, k: number) => boolean; show: () => void; hide: () => void }[] = [];

    if (elems.length === 0) {
      showAt(gaps[0], { byTouch: lastPointerIsTouch() });
    } else if (svgRef.current) {
      const nearestGap = (px: number, py: number) => {
        let best = gaps[0];
        let bestD = Infinity;
        for (const g of gaps) {
          const d = Math.hypot(g.x - px, g.y - py);
          if (d < bestD) {
            bestD = d;
            best = g;
          }
        }
        return { gap: best, distance: bestD };
      };

      const revealNear = (event: MouseEvent | PointerEvent) => {
        const node = n2.node();
        if (!node || !svgRef.current) return;
        const [px, py] = d3.pointer(event, node);
        const k = d3.zoomTransform(svgRef.current).k;

        // Innermost element under the pointer gets its corner buttons; the
        // buttons sit half outside the element, so include their hit circles
        let hoveredId: string | null = null;
        for (const c of delControls) {
          const onElement = px >= c.x && px <= c.x + c.w && py >= c.y && py <= c.y + c.h;
          if (onElement || c.onButton(px, py, k)) hoveredId = c.id;
        }
        for (const c of delControls) {
          if (hoveredId !== null && c.id === hoveredId) c.show();
          else c.hide();
        }

        const { gap, distance } = nearestGap(px, py);
        // Over an element the "+" only appears right at a corner, so it doesn't
        // pop up while the user is focused on the element itself
        const limit = hoveredId !== null ? 28 : 60;
        if (distance * k < limit) showAt(gap);
        else hideAdd();
      };

      const svgSel = d3.select(svgRef.current);
      // After a tap WebKit sends the page a mousemove of its own, for sites
      // that only know about mice. Revealing a button from that one makes the
      // engine decide the tap was a hover and withhold the click, so the first
      // tap on anything did nothing but show a control. Only a pointer that
      // can hover reveals by hovering.
      svgSel.on("mousemove.addgap", (event: MouseEvent) => {
        if (lastPointerIsTouch()) return;
        revealNear(event);
      });

      // A finger has no hover, so it is given no hover-revealed controls: a
      // tap on an element selects it, and delete, save, and edit are on the
      // selection bar, where a miss costs nothing. What a finger still needs
      // on the canvas is the "+", which belongs to a place rather than to an
      // element. A tap on bare canvas puts it at the nearest insertion point,
      // and it stays there, pinned, until it is used or the tap moves it.
      //
      // Keyed on pointerType rather than a media query, so an iPad with a
      // trackpad still gets true hover and a Mac with a touchscreen still gets
      // taps. Mouse input returns early, leaving desktop behavior unchanged.
      const TAP_SLOP = 10;
      let tapOrigin: { x: number; y: number } | null = null;
      const onElementOrControl = (target: EventTarget | null) =>
        target instanceof Element && target.closest(".edit-click-handle, .add-element-btn, .group-name-tab") !== null;

      const pinned = touchGapRef.current;
      const pinnedGap = pinned && gaps.find((g) => g.index === pinned.index && g.parentId === pinned.parentId);
      if (pinnedGap && lastPointerIsTouch()) showAt(pinnedGap, { byTouch: true, animate: false });
      else touchGapRef.current = null;

      svgSel
        .on("pointerdown.addgap", (event: PointerEvent) => {
          if (event.pointerType === "mouse") return;
          tapOrigin = { x: event.clientX, y: event.clientY };
          // Whatever a trackpad left revealed is put away before a finger
          // lands near it: a corner button nobody is looking at is armed.
          for (const c of delControls) c.hide();
        })
        .on("pointerup.addgap", (event: PointerEvent) => {
          if (event.pointerType === "mouse" || !tapOrigin) return;
          // Anything past the slop was a pan or a pinch, not a tap; revealing
          // controls under the finger that just dragged the canvas is noise.
          const travelled = Math.hypot(event.clientX - tapOrigin.x, event.clientY - tapOrigin.y);
          tapOrigin = null;
          if (travelled > TAP_SLOP) return;
          // A tap on an element is that element's business, and one on the
          // "+" is about to use it.
          if (onElementOrControl(event.target)) return;
          const node = n2.node();
          if (!node || !svgRef.current) return;
          const [px, py] = d3.pointer(event, node);
          const k = d3.zoomTransform(svgRef.current).k;
          const { gap, distance } = nearestGap(px, py);
          if (distance * k < 60) {
            touchGapRef.current = { index: gap.index, parentId: gap.parentId };
            showAt(gap, { byTouch: true });
          } else {
            touchGapRef.current = null;
            hideAdd();
          }
          // Bare canvas is also where a selection is let go of.
          if (selectedIdsRef.current.length > 0) void dispatch({ kind: "clearSelection" });
        });
    }
    // Delete buttons cover every element, nested ones included; they stay
    // hidden until the element (or the button itself) is hovered. A disc is
    // anchored on its corner and sized in screen pixels, so its offset from a
    // neighbour is in pixels too and is drawn inside the zoom-fixed group.
    for (const { el: elem } of allElems) {
      const delGroup = n2
        .append("g")
        .attr("class", "delete-element-btn")
        .attr("data-native-control", canvasControl(`delete:${elem.id}`, "delete", `Delete ${elem.name}`, { kind: "element", id: elem.id, action: "delete" }))
        .attr("transform", `translate(${elem.x + elem.width}, ${elem.y})`)
        .style("cursor", "pointer")
        .style("opacity", 0)
        .style("pointer-events", "none");

      const delInner = appendZoomFixed(delGroup, k0).append("g");

      // Quiet at rest — a neutral disc in the control-border ink — and red
      // only under the pointer, so the destructive control never outshouts
      // the element it sits on.
      delInner
        .append("circle")
        .attr("r", delSize / 2)
        .attr("fill", tokens.chrome[900])
        .attr("stroke", tokens.chrome[500])
        .attr("stroke-width", 1.5);

      const arm = delSize * 0.17;
      for (const [x1, y1, x2, y2] of [
        [-arm, -arm, arm, arm],
        [arm, -arm, -arm, arm],
      ]) {
        delInner
          .append("line")
          .attr("x1", x1)
          .attr("y1", y1)
          .attr("x2", x2)
          .attr("y2", y2)
          .attr("stroke", tokens.chrome[200])
          .attr("stroke-width", 1.5)
          .attr("stroke-linecap", "round");
      }

      const danger = SEVERITY_COLORS[theme].error[500];
      delGroup
        .on("mouseenter", function () {
          const g = d3.select(this);
          g.select("circle").attr("fill", danger).attr("stroke", danger);
          g.selectAll("line").attr("stroke", "#ffffff");
        })
        .on("mouseleave", function () {
          const g = d3.select(this);
          g.select("circle").attr("fill", tokens.chrome[900]).attr("stroke", tokens.chrome[500]);
          g.selectAll("line").attr("stroke", tokens.chrome[200]);
        });

      const delReveal = makeHoverReveal(delGroup, delInner);
      const reveals = [delReveal];
      // The buttons of one element appear and leave together; each is its own
      // affordance, but they share the element they belong to. Offsets are in
      // screen pixels, so the hit test converts them at the current zoom.
      const hitCircles: { cx: number; cy: number; dxPx: number }[] = [{ cx: elem.x + elem.width, cy: elem.y, dxPx: 0 }];

      // A container is the only thing with a boundary to save, so only a
      // container gets the button — one step left of its delete button, far
      // enough that a miss lands on neither.
      if (CONTAINER_TYPES.has(elem.type) && canUseGroupLibrary) {
        const saveGroup = n2
          .append("g")
          .attr("class", "save-group-btn")
          .attr("data-native-control", canvasControl(`save:${elem.id}`, "saveGroup", `Save ${elem.name} to Library`, { kind: "element", id: elem.id, action: "saveGroup" }))
          .attr("transform", `translate(${elem.x + elem.width}, ${elem.y})`)
          .style("cursor", "pointer")
          .style("opacity", 0)
          .style("pointer-events", "none");

        const saveBase = `translate(${-CONTROL_PX.spacing}, 0)`;
        const saveInner = appendZoomFixed(saveGroup, k0).append("g").attr("transform", saveBase);

        saveInner
          .append("circle")
          .attr("r", delSize / 2)
          .attr("fill", tokens.solid.fill)
          .attr("stroke", tokens.solid.ink)
          .attr("stroke-width", 1);

        // A bookmark: what the button does is put this group somewhere it can
        // be found again, which is not what an arrow or a disk would say.
        saveInner
          .append("path")
          .attr("d", "M -3.5 -4.5 L 3.5 -4.5 L 3.5 4.5 L 0 2 L -3.5 4.5 Z")
          .attr("fill", "none")
          .attr("stroke", tokens.solid.ink)
          .attr("stroke-width", 1.5)
          .attr("stroke-linejoin", "round");

        saveGroup.append("title").text(`Save "${elem.name}" to your library`);

        saveGroup
          .on("mouseenter", function () {
            d3.select(this).select("circle").attr("fill", tokens.solid.hover);
          })
          .on("mouseleave", function () {
            d3.select(this).select("circle").attr("fill", tokens.solid.fill);
          });

        // Keep a press on the button from starting a canvas pan or a selection.
        saveGroup.on("mousedown", (event: MouseEvent) => event.stopPropagation());
        saveGroup.on("click", (event: MouseEvent) => {
          event.stopPropagation();
          requestSaveGroup(elem.id);
        });

        reveals.push(makeHoverReveal(saveGroup, saveInner, saveBase));
        hitCircles.push({ cx: elem.x + elem.width, cy: elem.y, dxPx: -CONTROL_PX.spacing });
      }

      delControls.push({
        id: elem.id,
        x: elem.x,
        y: elem.y,
        w: elem.width,
        h: elem.height,
        onButton: (px, py, k) =>
          hitCircles.some((c) => Math.hypot(px - (c.cx + c.dxPx / k), py - c.cy) <= CONTROL_PX.hit / k),
        show: () => reveals.forEach((r) => r.show()),
        hide: () => reveals.forEach((r) => r.hide()),
      });

      delGroup.on("click", (event: MouseEvent) => {
        event.stopPropagation();
        // Deleting a container is a choice: drop just the wrapper, or everything
        if (elem.children.length > 0) {
          setPendingDelete({ id: elem.id, name: elem.name, count: elem.children.length, x: event.clientX, y: event.clientY });
          return;
        }
        removeElementById(elem.id);
      });
    }
  }, [toolMode, n2Data, removeElementById, selectedIds, editingElementId, tokens, theme, canUseGroupLibrary, diagramStyleInput, styleBoundary]);

  // Connections mode: every off-diagonal cell is a click target. Clicking one
  // opens the popover on the cell to wire source (row) → target (column), even
  // where only one variable pair is possible — the wiring stays visible and
  // undoable in place rather than happening behind the click.
  useEffect(() => {
    const n2 = n2GroupRef.current;
    if (!n2) return;

    n2.selectAll(".connection-cell, .connection-hint").remove();
    n2.selectAll(".connection-preview").remove();

    if (toolMode !== "connections") return;

    const data = dataRef.current;
    // Containers don't carry I/O — the connection matrix is built from visible
    // leaf elements. Members of a collapsed group must be expanded to edit.
    const elems = walkVisibleElements(data.disciplines)
      .map(({ el }) => el)
      .filter((el) => !CONTAINER_TYPES.has(el.type));

    const radius = data.getResolvedStyle().couplingPoint.radius;
    for (let i = 0; i < elems.length; i++) {
      const src = elems[i];
      const connected = new Set(src.conn.map(c => c.targetElementId));
      for (let j = 0; j < elems.length; j++) {
        if (i === j) continue;
        const tgt = elems[j];
        // Two drivers have no variables to couple with each other
        if (isDriverLike(src) && isDriverLike(tgt)) continue;
        // Cell (row i, col j): row band from source, column band from target
        const cellX = tgt.x;
        const cellY = src.y;
        const cellW = tgt.width;
        const cellH = src.height;

        // A driver or solver takes its port from the opposite endpoint.
        // Ordinary ports can be wired even when their names differ.
        const available = (isDriverLike(src) || src.outputs.length > 0) &&
          (isDriverLike(tgt) || tgt.inputs.length > 0);
        if (available && !connected.has(tgt.id)) {
          n2.append("circle").attr("class", "connection-hint")
            .attr("cx", cellX + cellW / 2).attr("cy", cellY + cellH / 2).attr("r", radius)
            .attr("fill", tokens.chrome[900]).attr("stroke", tokens.chrome[400])
            .attr("stroke-width", 1.5).attr("opacity", 0.48)
            .attr("pointer-events", "none").attr("aria-hidden", "true");
        }

        const cell = n2
          .append("rect")
          .attr("class", "connection-cell")
          .attr("x", cellX)
          .attr("y", cellY)
          .attr("width", cellW)
          .attr("height", cellH)
          .attr("fill", "transparent")
          .style("cursor", "pointer");

        cell.append("title").text(`${src.name} → ${tgt.name}`);

        cell
          .on("mouseenter", () => {
            // Trace the route this cell's connection takes. Existing couplings
            // are highlighted in place; empty cells preview the identical path
            // a click would create.
            const route = connectionRoute(src, tgt);
            const lineWidth = data.style?.connection?.lineWidth ?? 10;
            const dotRadius = radius;

            const preview = n2.append("g").attr("class", "connection-preview").attr("pointer-events", "none");
            preview
              .append("path")
              .attr("d", route.d)
              .attr("fill", "none")
              .attr("stroke", tokens.accent[500])
              .attr("stroke-width", lineWidth)
              .attr("stroke-linejoin", "round")
              .attr("opacity", 0.85);
            preview
              .append("circle")
              .attr("cx", route.elbow.x)
              .attr("cy", route.elbow.y)
              .attr("r", dotRadius + 1)
              .attr("fill", tokens.accent[500])
              .attr("opacity", 0.9);
          })
          .on("mouseleave", () => {
            n2.selectAll(".connection-preview").remove();
          })
          .on("click", (event: MouseEvent) => {
            event.stopPropagation();
            // Above the diagonal the pair sits left and below; below it, right
            // and above — open the popover the other way.
            const placement: PopoverPlacement = tgt.x > src.x ? "above-right" : "below-left";
            setConnCell({ sourceId: src.id, targetId: tgt.id, x: event.clientX, y: event.clientY, placement });
          });
      }
    }
  }, [toolMode, n2Data, tokens]);

  // Select mode: drag a group's name tab to redock it on another boundary
  // slot. One snapped preview tracks the pointer; dropping persists the slot.
  useEffect(() => {
    const n2 = n2GroupRef.current;
    if (!n2) return;
    n2.selectAll(".group-tab-preview").remove();
    const tabs = n2.selectAll<SVGGElement, unknown>(".group-name-tab");
    if (toolMode !== "select") {
      tabs.attr("pointer-events", "none").style("cursor", null).on(".drag", null);
      return;
    }
    tabs.attr("pointer-events", "all").style("cursor", "grab");
    tabs.each(function () {
      const tabNode = d3.select<SVGGElement, unknown>(this);
      const id = this.getAttribute("data-group-id");
      const entry = walkVisibleElements(dataRef.current.disciplines).find(({ el }) => el.id === id);
      if (!entry) return;
      const el = entry.el;
      const docked = (el as N2ElementWithTab).tabAnchor ?? "top-left";
      let slot = docked;
      const drag = d3
        .drag<SVGGElement, unknown>()
        .on("start", function () {
          slot = docked;
          d3.select(this).style("cursor", "grabbing");
        })
        .on("drag", (event: d3.D3DragEvent<SVGGElement, unknown, unknown>) => {
          const next = nearestTabSlot(el, event.x, event.y);
          if (next === slot) return;
          slot = next;
          n2.selectAll(".group-tab-preview").remove();
          if (next === docked) {
            tabNode.style("opacity", null);
          } else {
            tabNode.style("opacity", 0.25);
            appendGroupTab(n2, "group-tab-preview", el.id, el.name, el, next, boundaryStroke(n2, el.id))
              .style("opacity", 0)
              .transition()
              .duration(120)
              .ease(appleEase)
              .style("opacity", 1);
          }
        })
        .on("end", function () {
          d3.select(this).style("cursor", "grab").style("opacity", null);
          n2.selectAll(".group-tab-preview").remove();
          if (slot !== docked) setGroupTabAnchor(el.id, slot);
        });
      tabNode.call(drag);
    });
  }, [toolMode, n2Data, setGroupTabAnchor]);

  // Pan (view) mode: hover a coupling point to inspect its variables,
  // click to pin the inspection card onto the diagram.
  useEffect(() => {
    const n2 = n2GroupRef.current;
    if (!n2) return;

    n2.selectAll(".connection-inspect").remove();

    if (toolMode !== "pan") return;

    const data = dataRef.current;
    const pairs = connectionInspectionPairs(data);
    type Pair = (typeof pairs)[number];

    // The coupling point sits at the connection elbow: (target cx, source cy)
    const elbow = (p: Pair) => ({ x: p.tgt.x + p.tgt.width / 2, y: p.src.y + p.src.height / 2 });
    const isPinned = (p: Pair) => pinnedConns.some((q) => q.sourceId === p.src.id && q.targetId === p.tgt.id);

    // Pinned cards first so hover/click targets stay on top
    for (const pin of pinnedConns) {
      const pair = pairs.find((p) => p.src.id === pin.sourceId && p.tgt.id === pin.targetId);
      if (!pair) continue;
      const { x, y } = elbow(pair);
      const title = `${pair.src.name} → ${pair.tgt.name}`;
      // Driver connections carry one variable name on both sides — show it once
      const lines = pair.conns.map((c) => (c.outputName === c.inputName ? c.outputName : `${c.outputName} → ${c.inputName}`));
      const lineH = 14;
      const w = Math.max(title.length * 6.5, ...lines.map((l) => l.length * 6.2)) + 38;
      const h = 26 + lines.length * lineH + 6;
      let cdx = pin.dx ?? 12;
      let cdy = pin.dy ?? 12;
      // Leader line drawn under the card ties it back to its coupling point
      const leader = n2
        .append("line")
        .attr("class", "connection-inspect")
        .attr("x1", x)
        .attr("y1", y)
        .attr("x2", x + cdx + w / 2)
        .attr("y2", y + cdy + h / 2)
        .attr("stroke", tokens.chrome[400])
        .attr("stroke-width", 1)
        .attr("stroke-dasharray", "3 3");
      n2.append("circle")
        .attr("class", "connection-inspect")
        .attr("cx", x)
        .attr("cy", y)
        .attr("r", 6)
        .attr("fill", "none")
        .attr("stroke", tokens.accent[500])
        .attr("stroke-width", 1.5);
      const card = n2
        .append("g")
        .attr("class", "connection-inspect")
        .attr("data-native-inspection", JSON.stringify({ sourceId: pair.src.id, targetId: pair.tgt.id, x, y }))
        .attr("transform", `translate(${x + cdx}, ${y + cdy})`);
      card.style("cursor", "grab").call(
        d3
          .drag<SVGGElement, unknown>()
          .on("start", (event) => {
            (event.sourceEvent as Event).stopPropagation();
            card.style("cursor", "grabbing");
          })
          .on("drag", (event) => {
            cdx += event.dx;
            cdy += event.dy;
            card.attr("transform", `translate(${x + cdx}, ${y + cdy})`);
            leader.attr("x2", x + cdx + w / 2).attr("y2", y + cdy + h / 2);
          })
          .on("end", () => {
            card.style("cursor", "grab");
            // A redraw on plain clicks would detach the close button mid-click
            if (cdx === (pin.dx ?? 12) && cdy === (pin.dy ?? 12)) return;
            setPinnedConns((p) =>
              p.map((q) => (q.sourceId === pair.src.id && q.targetId === pair.tgt.id ? { ...q, dx: cdx, dy: cdy } : q)),
            );
          }),
      );
      card
        .append("rect")
        .attr("width", w)
        .attr("height", h)
        .attr("rx", 6)
        .attr("fill", tokens.chrome[900])
        .attr("stroke", tokens.chrome[700]);
      card
        .append("text")
        .attr("x", 10)
        .attr("y", 17)
        .attr("fill", tokens.chrome[100])
        .attr("font-size", 11)
        .attr("font-weight", 600)
        .text(title);
      lines.forEach((l, i) => {
        card
          .append("text")
          .attr("x", 10)
          .attr("y", 34 + i * lineH)
          .attr("fill", tokens.accent[300])
          .attr("font-size", 10)
          .attr("font-family", "ui-monospace, SFMono-Regular, Menlo, monospace")
          .text(l);
      });
      const close = card
        .append("g")
        .attr("transform", `translate(${w - 14}, 13)`)
        .style("cursor", "pointer")
        .on("click", (event: MouseEvent) => {
          event.stopPropagation();
          setPinnedConns((p) => p.filter((q) => !(q.sourceId === pair.src.id && q.targetId === pair.tgt.id)));
        });
      close.append("circle").attr("r", 7).attr("fill", "transparent");
      close
        .append("path")
        .attr("d", "M -3 -3 L 3 3 M 3 -3 L -3 3")
        .attr("stroke", tokens.chrome[400])
        .attr("stroke-width", 1.5)
        .attr("stroke-linecap", "round");
    }

    for (const pair of pairs) {
      n2.append("circle")
        .attr("class", "connection-inspect connection-inspect-target")
        .attr("cx", elbow(pair).x)
        .attr("cy", elbow(pair).y)
        .attr("r", 12)
        .attr("fill", "transparent")
        .style("cursor", "pointer")
        .on("mouseenter", (event: MouseEvent) => {
          if (isPinned(pair)) return;
          setHoverConn({ x: event.clientX, y: event.clientY, sourceId: pair.src.id, targetId: pair.tgt.id, conns: pair.conns });
        })
        .on("mouseleave", () => setHoverConn(null))
        .on("click", (event: MouseEvent) => {
          event.stopPropagation();
          setHoverConn(null);
          setPinnedConns((p) =>
            p.some((q) => q.sourceId === pair.src.id && q.targetId === pair.tgt.id)
              ? p.filter((q) => !(q.sourceId === pair.src.id && q.targetId === pair.tgt.id))
              : [...p, { sourceId: pair.src.id, targetId: pair.tgt.id }],
          );
        });
    }
  }, [toolMode, n2Data, pinnedConns, tokens]);

  // Pan (view) mode: hover-revealed collapse/expand toggle on groups and
  // partitions — collapsing is view manipulation, so it lives here rather
  // than in the editing modes.
  useEffect(() => {
    const n2 = n2GroupRef.current;
    if (!n2) return;

    n2.selectAll(".collapse-toggle-btn").remove();
    if (svgRef.current) d3.select(svgRef.current).on("mousemove.collapsetgl", null);

    if (toolMode !== "pan") return;

    const data = dataRef.current;
    const btnSize = CONTROL_PX.corner;
    const k0 = svgRef.current ? d3.zoomTransform(svgRef.current).k : 1;
    const controls: { el: N2Element; show: () => void; hide: () => void }[] = [];

    for (const { el } of walkVisibleElements(data.disciplines)) {
      if (!CONTAINER_TYPES.has(el.type)) continue;
      const collapsed = isCollapsedContainer(el);

      // Chevron disc centered on the container's top-right corner
      const tglGroup = n2
        .append("g")
        .attr("class", "collapse-toggle-btn")
        .attr("data-native-control", canvasControl(`collapse:${el.id}`, "collapse", `${collapsed ? "Expand" : "Collapse"} ${el.name}`, { kind: "element", id: el.id, action: "collapse" }))
        .attr("transform", `translate(${el.x + el.width}, ${el.y})`)
        .style("cursor", "pointer")
        .style("opacity", 0)
        .style("pointer-events", "none");

      const tglInner = appendZoomFixed(tglGroup, k0).append("g");

      tglInner
        .append("circle")
        .attr("r", btnSize / 2)
        .attr("fill", tokens.solid.fill)
        .attr("stroke", tokens.solid.ink)
        .attr("stroke-width", 1);

      // Chevron points left when expanded (will fold in), right when collapsed
      tglInner
        .append("path")
        .attr("d", collapsed ? "M -1.75 -3.5 L 1.75 0 L -1.75 3.5" : "M 1.75 -3.5 L -1.75 0 L 1.75 3.5")
        .attr("fill", "none")
        .attr("stroke", tokens.solid.ink)
        .attr("stroke-width", 1.75)
        .attr("stroke-linecap", "round")
        .attr("stroke-linejoin", "round");

      tglGroup
        .on("mouseenter", function () {
          d3.select(this).select("circle").attr("fill", tokens.solid.hover);
        })
        .on("mouseleave", function () {
          d3.select(this).select("circle").attr("fill", tokens.solid.fill);
        });

      const reveal = makeHoverReveal(tglGroup, tglInner);
      controls.push({ el, show: reveal.show, hide: reveal.hide });

      // Keep a press on the button from starting a canvas pan
      tglGroup.on("mousedown", (event: MouseEvent) => event.stopPropagation());
      tglGroup.on("click", (event: MouseEvent) => {
        event.stopPropagation();
        morphDurationRef.current = 400;
        toggleCollapsed(el.id);
      });
    }

    if (controls.length > 0 && svgRef.current) {
      d3.select(svgRef.current).on("mousemove.collapsetgl", (event: MouseEvent) => {
        const node = n2.node();
        if (!node) return;
        const [px, py] = d3.pointer(event, node);
        const k = svgRef.current ? d3.zoomTransform(svgRef.current).k : 1;

        // Innermost hovered container wins (walk order: parents before children);
        // the button sits half outside the corner, so include its hit circle
        let hovered: (typeof controls)[number] | null = null;
        for (const c of controls) {
          const onElement = px >= c.el.x && px <= c.el.x + c.el.width && py >= c.el.y && py <= c.el.y + c.el.height;
          const onButton = Math.hypot(px - (c.el.x + c.el.width), py - c.el.y) <= CONTROL_PX.hit / k;
          if (onElement || onButton) hovered = c;
        }
        for (const c of controls) {
          if (c === hovered) c.show();
          else c.hide();
        }
      });
    }
  }, [toolMode, n2Data, toggleCollapsed, tokens]);

  // Processes mode: clickable process paths
  useEffect(() => {
    const n2 = n2GroupRef.current;
    if (!n2) return;

    n2.selectAll(".process-hit-area").remove();

    if (toolMode !== "processes") return;

    const data = dataRef.current;
    const processes = data.processes;
    if (!processes.length) return;

    // Each process renders (steps.length - 1) path segments — counted on the
    // steps mdo-n2 actually drew, which are remapped through collapsed groups.
    const vis = buildVisibilityMap(data.disciplines);
    const drawnSteps = processes.map((p) => remapProcessSteps(p.steps, vis));
    const paths = n2.select("#processes").selectAll<SVGPathElement, unknown>("path");
    let segmentOffset = 0;
    for (let pi = 0; pi < processes.length; pi++) {
      const segCount = Math.max(0, drawnSteps[pi].length - 1);
      for (let si = 0; si < segCount; si++) {
        const pathIndex = segmentOffset + si;
        const pathNode = paths.nodes()[pathIndex];
        if (!pathNode) continue;

        const pathSel = d3.select(pathNode);
        const d = pathSel.attr("d");
        if (!d) continue;

        const processIndex = pi;
        n2.append("path")
          .attr("class", "process-hit-area")
          .attr("d", d)
          .attr("fill", "none")
          .attr("stroke", "transparent")
          .attr("stroke-width", 12)
          .style("cursor", "pointer")
          .on("mouseenter", () => {
            // Highlight all segments of this process
            let offset = 0;
            for (let k = 0; k < processIndex; k++) {
              offset += Math.max(0, drawnSteps[k].length - 1);
            }
            const count = Math.max(0, drawnSteps[processIndex].length - 1);
            for (let k = 0; k < count; k++) {
              const node = paths.nodes()[offset + k];
              if (node) {
                const sel = d3.select(node);
                sel.attr("data-original-stroke-width", sel.attr("stroke-width"));
                sel.attr("stroke-width", 3);
              }
            }
          })
          .on("mouseleave", () => {
            let offset = 0;
            for (let k = 0; k < processIndex; k++) {
              offset += Math.max(0, drawnSteps[k].length - 1);
            }
            const count = Math.max(0, drawnSteps[processIndex].length - 1);
            for (let k = 0; k < count; k++) {
              const node = paths.nodes()[offset + k];
              if (node) {
                const sel = d3.select(node);
                const original = sel.attr("data-original-stroke-width");
                sel.attr("stroke-width", original);
              }
            }
          })
          .on("click", (event: MouseEvent) => {
            event.stopPropagation();
            setEditingProcess({ index: processIndex });
          });
      }
      segmentOffset += segCount;
    }
  }, [toolMode, n2Data, tokens]);

  // Processes mode: click elements in order to draft a new process.
  // Numbered badges and a dashed preview path show the sequence; the
  // draft bar (and Enter) commits it.
  const commitDraft = () => { void dispatch({ kind: "commitProcess" }); };
  const commitDraftRef = useRef(commitDraft);
  commitDraftRef.current = commitDraft;

  useEffect(() => {
    if (toolMode !== "processes") return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return;
      if (e.key !== "Escape" && e.target !== svgRef.current && e.target !== document.body && e.target !== document) return;
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "Enter") {
        e.preventDefault();
        commitDraftRef.current();
      } else if (e.key === "Backspace") {
        e.preventDefault();
        void dispatch({ kind: "trimProcess" });
      } else if (e.key === "Escape") {
        void dispatch({ kind: "cancelProcess" });
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [toolMode]);

  useEffect(() => {
    const n2 = n2GroupRef.current;
    if (!n2) return;

    n2.selectAll(".process-step-target").remove();
    n2.selectAll(".process-draft").remove();

    if (toolMode !== "processes") return;

    const data = dataRef.current;
    // Parents first so nested elements stay clickable on top. A process
    // visits elements, not containers, so clicking a group's own area adds
    // every element in it, in order — collapsed or not.
    for (const { el } of walkVisibleElements(data.disciplines)) {
      const target = n2
        .append("rect")
        .attr("class", "process-step-target")
        .attr("data-element-id", el.id)
        .attr("x", el.x)
        .attr("y", el.y)
        .attr("width", el.width)
        .attr("height", el.height)
        .attr("rx", el.radius)
        .attr("fill", "transparent")
        .style("cursor", "pointer")
        .on("mouseenter", function () {
          d3.select(this).attr("fill", tokens.accent[500]).attr("fill-opacity", 0.1);
        })
        .on("mouseleave", function () {
          d3.select(this).attr("fill", "transparent").attr("fill-opacity", null);
        })
        .on("click", (event: MouseEvent) => {
          event.stopPropagation();
          // The same element twice in a row is never a valid sequence
          void dispatch({ kind: "addProcessStep", elementId: el.id });
        });
      if (!isProcessStep(el)) target.append("title").text(`Adds every element in ${el.name}, in order`);
    }

    // Keep element targets above process hit areas. Process paths start at an
    // element's center, so raising their wide, invisible hit areas would steal
    // clicks from nodes that already belong to a process and prevent those
    // nodes from being reused in a new process. The portions of each path
    // outside elements remain available for opening the process editor.

    if (draftSteps.length === 0) return;

    // The path goes in just above the diagram's own process lines and so
    // under the elements, as those lines do: drawn on top it struck through
    // every label it passed. The numbered badges stay on top.
    const processes = n2.select<SVGGElement>("#processes").node();
    const paths = n2.append("g").attr("class", "process-draft").attr("pointer-events", "none");
    if (processes?.parentNode) processes.parentNode.insertBefore(paths.node()!, processes.nextSibling);
    const overlay = n2.append("g").attr("class", "process-draft").attr("pointer-events", "none");
    // Steps are clicked on visible elements, but map through the visibility
    // map defensively in case a collapse happened mid-draft (e.g. via undo)
    const stepElems = remapProcessSteps(draftSteps, buildVisibilityMap(data.disciplines))
      .map((id) => data.findElement(id))
      .filter((el): el is N2Element => el !== null);

    // Preview uses the same orthogonal routing as mdo-n2's renderProcess
    for (let i = 0; i < stepElems.length - 1; i++) {
      const src = stepElems[i];
      const tgt = stepElems[i + 1];
      const srcCx = src.x + src.width / 2;
      const srcCy = src.y + src.height / 2;
      const tgtCx = tgt.x + tgt.width / 2;
      const tgtCy = tgt.y + tgt.height / 2;
      const tgtEdgeY = tgtCy > srcCy ? tgt.y : tgt.y + tgt.height;
      paths
        .append("path")
        .attr("d", `M ${srcCx},${srcCy} L ${tgtCx},${srcCy} L ${tgtCx},${tgtEdgeY}`)
        .attr("fill", "none")
        .attr("stroke", tokens.accent[500])
        .attr("stroke-width", 2.5)
        .attr("stroke-dasharray", "6 4")
        .attr("stroke-linecap", "round");
    }

    // Numbered badges ride the element's top-left corner rather than sitting
    // inside it over the first letters of its name; repeat visits shift right
    // so they stack along the top edge.
    const visits = new Map<string, number>();
    stepElems.forEach((el, i) => {
      const k = visits.get(el.id) ?? 0;
      visits.set(el.id, k + 1);
      const cx = el.x + 4 + k * 18;
      const cy = el.y;
      overlay
        .append("circle")
        .attr("cx", cx)
        .attr("cy", cy)
        .attr("r", 8)
        .attr("fill", tokens.solid.fill)
        .attr("stroke", tokens.solid.ink)
        .attr("stroke-width", 1.5);
      overlay
        .append("text")
        .attr("x", cx)
        .attr("y", cy)
        .attr("text-anchor", "middle")
        .attr("dominant-baseline", "central")
        .attr("fill", tokens.solid.ink)
        .attr("font-size", 10)
        .attr("font-weight", 600)
        .text(i + 1);
    });
  }, [toolMode, n2Data, draftSteps, tokens]);

  const handleZoomChange = (newZoom: number) => {
    const svg = svgRef.current;
    const zoomBehavior = zoomBehaviorRef.current;
    if (!svg || !zoomBehavior) return;
    setActiveViewId(null);
    const svgSelection = d3.select(svg);
    svgSelection.call(zoomBehavior.scaleTo, newZoom);
  };

  // Home restores the whole diagram as it is first drawn: every container
  // expanded, at 100%, centered. It glides there rather than jumping, and an
  // expansion defers the glide until the expanded layout exists to center on.
  const handleResetView = () => {
    const svg = svgRef.current;
    const zoomBehavior = zoomBehaviorRef.current;
    if (!svg || !zoomBehavior) return;
    setActiveViewId(null);
    if (applyViewCollapse([])) {
      morphDurationRef.current = 700;
      pendingCameraRef.current = "home";
      return;
    }
    const svgSelection = d3.select(svg);
    svgSelection.interrupt();
    svgSelection
      .transition()
      .duration(700)
      .ease(appleEase)
      .call(zoomBehavior.transform, homeCamera(dataRef.current, svg));
  };

  const handleFitToScreen = () => {
    const svg = svgRef.current;
    const zoomBehavior = zoomBehaviorRef.current;
    if (!svg || !zoomBehavior) return;
    setActiveViewId(null);

    const n2Node = svg.querySelector<SVGGElement>("g#n2");
    if (!n2Node || typeof n2Node.getBBox !== "function") return;

    // Reset transform to identity so getBBox returns unscaled content bounds,
    // then restore it so the fit can animate from the current camera
    const svgSelection = d3.select(svg);
    const currentTransform = d3.zoomTransform(svg);
    svgSelection.call(zoomBehavior.transform, d3.zoomIdentity);
    const bbox = n2Node.getBBox();
    svgSelection.call(zoomBehavior.transform, currentTransform);
    if (bbox.width === 0 || bbox.height === 0) return;

    // The top-left element must clear the document actions even on a short canvas.
    const insets = toolbarInsets();
    const fit = fitTransform(bbox, { width: svg.clientWidth, height: svg.clientHeight }, { ...cameraInsets(insets), padding: 40 });
    svgSelection.interrupt();
    svgSelection.transition().duration(700).ease(appleEase).call(zoomBehavior.transform, toZoomTransform(fit));
  };

  cameraResetRef.current = { actualSize: handleResetView, fit: handleFitToScreen };

  // mdo-n2's data.redraw() re-renders with its stock styling: solid navy group
  // boundaries and no name tabs. Any internal redraw (export exit, font
  // relayout) must re-apply the app's container styling so groups don't revert.
  const restyleAfterRedraw = (n2: d3.Selection<SVGGElement, unknown, null, undefined>) => {
    applyDiagramStyle(n2, dataRef.current, dataRef.current.isDarkMode ?? false);
  };

  const [fitRequest, setFitRequest] = useState(0);
  const fitFigure = (w: number, h: number) => {
    const n2 = n2GroupRef.current?.node();
    // Measure the drawing inside its scale transform, excluding the page
    // and pasteboard. Include name tabs outside the container boundaries.
    const drawing = n2?.querySelector<SVGGElement>(".export-content-scale") ?? n2;
    const measured = drawing?.getBBox?.();
    const box = measured?.width && measured.height ? measured : visibleLayoutBounds(dataRef.current);
    if (!box) return;
    const margin = Math.min(12, w / 10, h / 10);
    const scale = Math.min(1, (w - margin * 2) / box.width, (h - margin * 2) / box.height);
    // The native scale control accepts 10–200%.
    setDiagramScale(nativeEditorActive.current ? Math.max(0.1, scale) : scale);
    setFitRequest(n => n + 1);
    setLinkFontToScale(true);
    setExportFrame({ x: box.x + (box.width - w) / 2, y: box.y + (box.height - h) / 2, w, h });
  };

  // Initialize export frame when entering export mode; restore style on exit
  useEffect(() => {
    if (toolMode === "export") {
      // Save original style and read current font size
      const data = dataRef.current;
      originalStyleRef.current = { saved: true, style: data.style };
      // The preview is the sheet: a dark theme's plates and tints would put a
      // figure on screen that the file does not contain.
      if (data.isDarkMode) {
        data.isDarkMode = false;
        const n2 = n2GroupRef.current;
        if (n2) {
          data.redraw(n2);
          restyleAfterRedraw(n2);
        }
      }
      const resolved = data.getResolvedStyle();
      setExportFontPt(resolved.text.fontSize);
      setExportedName(null);
      setExportError(null);
      fitFigure(6.5 * PTS_PER_INCH, 4.5 * PTS_PER_INCH);
      setFigureWidth(6.5);
      setFigureHeight(4.5);
      setFigureUnit("in");
      setExportFormat("svg");
    } else {
      setExportFrame(null);
      setAutoFit(false);
      setClipped(false);
      // Restore original style and redraw on exit
      if (originalStyleRef.current.saved) {
        const data = dataRef.current;
        data.style = originalStyleRef.current.style;
        data.isDarkMode = theme === "dark";
        originalStyleRef.current = { saved: false, style: undefined };
        const n2 = n2GroupRef.current;
        if (n2) {
          data.redraw(n2);
          restyleAfterRedraw(n2);
        }
      }
    }
  }, [toolMode]);

  // The chosen problem, outlined on the canvas while the panel is open.
  // Declared after the export effect above on purpose: leaving export redraws
  // the whole diagram, and an overlay drawn before that would be wiped by it.
  const highlightedKeyRef = useRef<string | null>(null);
  useEffect(() => {
    const n2 = n2GroupRef.current;
    if (!n2) return;
    n2.selectAll(".problem-highlight").remove();

    const problem = problemsOpen && toolMode !== "export" ? activeProblem : null;
    const target = problem?.target;
    if (!problem || !target) {
      highlightedKeyRef.current = null;
      return;
    }
    const data = dataRef.current;
    const vis = buildVisibilityMap(data.disciplines);
    const shown = (id: string) => {
      const rep = vis.get(id);
      return rep ? data.findElement(rep) : null;
    };
    // A note is advice, not a fault, and the accent on the canvas already means
    // a selection — so it is drawn in the neutral secondary ink.
    const color = problem.severity === "note" ? tokens.chrome[300] : SEVERITY_COLORS[theme][problem.severity][500];
    const layer = n2.append("g").attr("class", "problem-highlight").attr("pointer-events", "none");

    // Each outline sits in a group centered on its box, so it can grow from
    // the middle like the canvas's other affordances
    const outline = (b: Box, rx: number) => {
      const g = layer.append("g").attr("class", "problem-outline").attr("transform", `translate(${b.x + b.width / 2}, ${b.y + b.height / 2})`);
      g.append("rect")
        .attr("x", -b.width / 2 - 3)
        .attr("y", -b.height / 2 - 3)
        .attr("width", b.width + 6)
        .attr("height", b.height + 6)
        .attr("rx", rx + 3)
        .attr("fill", color)
        .attr("fill-opacity", 0.06)
        .attr("stroke", color)
        .attr("stroke-width", 2)
        .attr("stroke-dasharray", "4 3");
      return g;
    };

    const src = target.kind === "cell" ? shown(target.sourceId) : null;
    const tgt = target.kind === "cell" ? shown(target.targetId) : null;
    if (src && tgt && src !== tgt) {
      // A cell: its route, faint, and the cell itself outlined
      layer
        .append("path")
        .attr("d", connectionRoute(src, tgt).d)
        .attr("fill", "none")
        .attr("stroke", color)
        .attr("stroke-width", data.style?.connection?.lineWidth ?? 10)
        .attr("stroke-linejoin", "round")
        .attr("opacity", 0.35);
      outline({ x: tgt.x, y: src.y, width: tgt.width, height: src.height }, 2);
    } else {
      const ids = target.kind === "elements" ? target.ids : [target.sourceId, target.targetId];
      const seen = new Set<N2Element>();
      for (const id of ids) {
        const el = shown(id);
        if (!el || seen.has(el)) continue;
        seen.add(el);
        outline(boxOf(el), el.radius);
      }
    }

    // A bad process step: the arrows into and out of it, traced along the
    // route mdo-n2 draws them on (processRoute), under a halo in the
    // severity's color
    const mark = problem.processMark;
    const steps = mark ? data.processes[mark.processIndex]?.steps : undefined;
    if (mark && steps) {
      const at = (k: number) => (k >= 0 && k < steps.length ? shown(steps[k]) : null);
      const width = data.getResolvedStyle().process.lineWidth + 8;
      for (const [from, to] of [
        [at(mark.stepIndex - 1), at(mark.stepIndex)],
        [at(mark.stepIndex), at(mark.stepIndex + 1)],
      ]) {
        if (!from || !to || from === to) continue;
        layer
          .append("path")
          .attr("class", "problem-process-segment")
          .attr("d", processRoute(from, to))
          .attr("fill", "none")
          .attr("stroke", color)
          .attr("stroke-width", width)
          .attr("stroke-linecap", "round")
          .attr("stroke-linejoin", "round")
          .attr("opacity", 0.4);
      }
    }

    // Grow in only when a different problem is chosen, not on every redraw
    // while the same one stays chosen, and only once any layout morph has
    // landed — the outline is drawn at final geometry.
    if (highlightedKeyRef.current !== problem.key) {
      const delay = Math.max(0, morphSettlesAtRef.current - performance.now());
      layer.style("opacity", 0).transition().delay(delay).duration(140).ease(d3.easeCubicOut).style("opacity", 1);
      layer.selectAll<SVGGElement, unknown>(".problem-outline").each(function () {
        const g = d3.select(this);
        const base = g.attr("transform");
        g.attr("transform", `${base} scale(0.92)`)
          .transition()
          .delay(delay)
          .duration(140)
          .ease(d3.easeCubicOut)
          .attr("transform", `${base} scale(1)`);
      });
    }
    highlightedKeyRef.current = problem.key;
  }, [problemsOpen, activeProblem, toolMode, n2Data, tokens, theme, diagramStyleInput, styleBoundary]);

  // Redraw diagram with a new font size (scale is purely geometric, no redraw needed)
  const applyFontAndRedraw = (fontPt: number) => {
    const data = dataRef.current;
    const n2 = n2GroupRef.current;
    if (!n2) return;
    data.style = { ...data.style, text: { ...data.style?.text, fontSize: fontPt } };
    data.redraw(n2);
    restyleAfterRedraw(n2);
  };

  // Render SVG export frame overlay
  useEffect(() => {
    const n2 = n2GroupRef.current;
    if (!n2) return;

    // Remove any overlay left by a redraw
    n2.selectAll(".export-overlay").remove();
    n2.selectAll(".export-frame").remove();
    if (toolMode !== "export" || !exportFrame) return;

    const { x: fx, y: fy, w: fw, h: fh } = exportFrame;
    const shadowOff = 2;

    // Wrap all diagram content in a scale group
    const n2Node = n2.node()!;
    const scaleGroup = document.createElementNS("http://www.w3.org/2000/svg", "g");
    scaleGroup.setAttribute("class", "export-content-scale");
    if (diagramScale !== 1) {
      // Scale around the frame center so content stays visually centered
      const cx = fx + fw / 2;
      const cy = fy + fh / 2;
      scaleGroup.setAttribute(
        "transform",
        `translate(${cx},${cy}) scale(${diagramScale}) translate(${-cx},${-cy})`,
      );
    }
    while (n2Node.firstChild) {
      scaleGroup.appendChild(n2Node.firstChild);
    }
    n2Node.appendChild(scaleGroup);

    const restoreText = !linkFontToScale && diagramScale !== 1
      ? holdTextSize(scaleGroup, diagramScale) : null;

    // getBBox includes the label transforms but excludes the group's own
    // scale. The page stays fixed while the drawing scales about its center.
    const measured = scaleGroup.getBBox?.();
    const bounds = measured?.width && measured.height ? measured : visibleLayoutBounds(dataRef.current);
    const halfWidth = fw / (2 * diagramScale);
    const halfHeight = fh / (2 * diagramScale);
    const cx = fx + fw / 2;
    const cy = fy + fh / 2;
    setClipped(!!bounds && (bounds.x < cx - halfWidth || bounds.x + bounds.width > cx + halfWidth ||
      bounds.y < cy - halfHeight || bounds.y + bounds.height > cy + halfHeight));

    // Shadow rect — dark offset rect behind the page
    n2.insert("rect", ":first-child")
      .attr("class", "export-frame")
      .attr("x", fx + shadowOff)
      .attr("y", fy + shadowOff)
      .attr("width", fw)
      .attr("height", fh)
      .attr("fill", "rgba(0,0,0,0.15)")
      .attr("rx", 1)
      .attr("pointer-events", "none");

    // Page — white rect with thin border, behind scale group
    n2.insert("rect", ":nth-child(2)")
      .attr("class", "export-frame")
      .attr("x", fx)
      .attr("y", fy)
      .attr("width", fw)
      .attr("height", fh)
      .attr("fill", "white")
      .attr("stroke", "#d1d5db")
      .attr("stroke-width", 0.5)
      .attr("vector-effect", "non-scaling-stroke")
      .attr("pointer-events", "none");

    // Pasteboard veil with a cut-out for the page, over the diagram rather than
    // under it: whatever falls outside the frame fades into the pasteboard, so
    // the page shows exactly what the export will hold.
    n2.append("path")
      .attr("class", "export-overlay")
      .attr(
        "d",
        `M-99999,-99999 H99999 V99999 H-99999 Z M${fx},${fy} V${fy + fh} H${fx + fw} V${fy} Z`,
      )
      .attr("fill", tokens.chrome[800])
      .attr("fill-opacity", 0.72)
      .attr("fill-rule", "evenodd")
      .attr("pointer-events", "none");

    // Invisible drag handle on top of everything — border-only hit area
    const dragHandle = n2
      .append("rect")
      .attr("class", "export-frame")
      .attr("x", fx)
      .attr("y", fy)
      .attr("width", fw)
      .attr("height", fh)
      .attr("fill", "none")
      .attr("stroke", "transparent")
      .attr("stroke-width", 10)
      .attr("vector-effect", "non-scaling-stroke")
      .attr("pointer-events", "visibleStroke")
      .style("cursor", "move");

    // Drag behavior on handle
    const dragBehavior = d3
      .drag<SVGRectElement, unknown>()
      .on("drag", (event) => {
        const svg = svgRef.current;
        if (!svg) return;
        const k = d3.zoomTransform(svg).k;
        setAutoFit(false);
        setExportFrame((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            x: prev.x + event.dx / k,
            y: prev.y + event.dy / k,
          };
        });
      });

    dragHandle.call(dragBehavior);

    return () => {
      n2.selectAll(".export-overlay").remove();
      n2.selectAll(".export-frame").remove();
      const sg = n2.select<SVGGElement>(".export-content-scale");
      if (!sg.empty()) {
        restoreText?.();
        const parent = sg.node()!;
        const node = n2.node()!;
        while (parent.firstChild) {
          node.insertBefore(parent.firstChild, parent);
        }
        sg.remove();
      }
    };
  }, [toolMode, exportFrame, exportFontPt, diagramScale, linkFontToScale, tokens]);

  const computeFrameSize = (w: number, h: number, unit: string) => ({
    w: w * UNIT_TO_INCHES[unit] * PTS_PER_INCH,
    h: h * UNIT_TO_INCHES[unit] * PTS_PER_INCH,
  });

  const handleExportSizeChange = (w: number, h: number, unit = figureUnit) => {
    setFigureWidth(w);
    setFigureHeight(h);
    const { w: newW, h: newH } = computeFrameSize(w, h, unit);
    if (autoFit) {
      fitFigure(newW, newH);
      return;
    }
    setExportFrame((prev) => {
      if (!prev) return prev;
      const cx = prev.x + prev.w / 2;
      const cy = prev.y + prev.h / 2;
      return { x: cx - newW / 2, y: cy - newH / 2, w: newW, h: newH };
    });
  };

  const handleScaleChange = (newScale: number) => {
    setAutoFit(false);
    setDiagramScale(newScale);
    // No redraw — the overlay effect applies a geometric scale transform
  };

  // The font field shows the effective on-paper size: when linked, that's the
  // base font grown by the scale, so it tracks the slider live. Keep one
  // decimal so a fractional effective size (e.g. 22.4pt) is visible.
  const displayFontPt = linkFontToScale ? Math.round(exportFontPt * diagramScale * 10) / 10 : exportFontPt;

  const handleFontSizeChange = (value: number) => {
    setAutoFit(false);
    if (linkFontToScale) {
      // Linked: the typed value is an effective size — drive the scale to hit
      // it, so the whole diagram grows/shrinks proportionally (font included).
      const base = exportFontPt || 1;
      setDiagramScale(Math.min(2, Math.max(nativeEditorActive.current ? 0.1 : 0.01, value / base)));
    } else {
      // Unlinked: a plain point size — relayout at the new base font.
      const size = Math.max(4, value);
      setExportFontPt(size);
      applyFontAndRedraw(size);
    }
  };

  // Visible bounds keep the export frame's centering true to what's on screen
  // rather than a phantom expanded diagram.
  const getDiagramBBox = () => visibleLayoutBounds(dataRef.current);

  const handleAlignH = () => {
    const bbox = getDiagramBBox();
    if (!bbox) return;
    setExportFrame((prev) => {
      if (!prev) return prev;
      const diagramCx = bbox.x + bbox.width / 2;
      return { ...prev, x: diagramCx - prev.w / 2 };
    });
  };

  const handleAlignV = () => {
    const bbox = getDiagramBBox();
    if (!bbox) return;
    setExportFrame((prev) => {
      if (!prev) return prev;
      const diagramCy = bbox.y + bbox.height / 2;
      return { ...prev, y: diagramCy - prev.h / 2 };
    });
  };

  const handleExport = async () => {
    if (!exportFrame || exportBusyRef.current) return;
    exportBusyRef.current = true; setExportBusy(true); setExportError(null); editor.refresh();
    const captured = diagram.getDocumentState();
    const figureSizePt = { width: figureWidth * UNIT_TO_INCHES[figureUnit] * PTS_PER_INCH, height: figureHeight * UNIT_TO_INCHES[figureUnit] * PTS_PER_INCH };
    try {
      setExportedName(null);
      const stem = filePath ? saveTargetName.split(/[\\/]/).pop() : undefined;
      const saved = await (exportFormat === "svg" ? downloadFrameSVG : downloadFramePDF)(
        dataRef.current, { ...exportFrame }, figureSizePt, diagramScale, linkFontToScale, stem,
      );
      if (saved && diagram.getDocumentState()?.documentId === captured?.documentId) setExportedName(saved);
    } catch (error) {
      if (diagram.getDocumentState()?.documentId === captured?.documentId) setExportError(error instanceof Error ? error.message : String(error));
      throw error;
    } finally { exportBusyRef.current = false; setExportBusy(false); editor.refresh(); }
  };

  const allElementEntries = n2Data ? walkElements(n2Data.disciplines) : [];
  const allIds = allElementEntries.map(({ el }) => el.id);

  const appendPan = (svg: SVGSVGElement, last: N2Element) =>
    panIntoViewAtZoom({ x: last.x + last.width, y: last.y + last.height, width: 0, height: 0 },
      d3.zoomTransform(svg), { width: svg.clientWidth, height: svg.clientHeight },
      { ...cameraInsets(panelInsets()), padding: CONTROL_PX.appendOffset + CONTROL_PX.touch / 2 + CHROME_GAP });

  /**
   * Once the redraw lands, pans just far enough to show a newly placed element.
   * On a small screen the diagonal soon runs under the toolbar or off the
   * edge. On desktop and iPad, follow only an append so the next + stays
   * reachable. Preserve zoom and leave other insertions where they are.
   */
  const followNewElement = (id: string) => {
    canvasTarget.current = { row: id, column: id };
    pendingCameraRef.current = (data) => {
      const svg = svgRef.current;
      if (!nativeEditorActive.current && !stripRef.current) {
        const last = data.disciplines[data.disciplines.length - 1];
        if (!svg || last?.id !== id) return null;
        const next = appendPan(svg, last);
        return next ? toZoomTransform(next) : null;
      }
      const box = svg ? problemBox(data, { kind: "elements", ids: [id] }) : null;
      if (!svg || !box) return null;
      const insets = panelInsets();
      const next = panIntoView(box, d3.zoomTransform(svg), { width: svg.clientWidth, height: svg.clientHeight }, { ...cameraInsets(insets), padding: 48 });
      return next ? toZoomTransform(next) : null;
    };
  };

  // Only the custom path still needs the form; a type already answers every
  // question it would ask.
  const handleMenuSelectCustom = () => {
    if (!current(diagram, sceneVersion) || !drafts.element.begin({ index: insertIndex ?? undefined, parentId: insertParentId })) return;
    began.current.element = true;
    setMenuAnchor(null);
  };

  /**
   * Places the element at once, named after the type, rather than opening a form
   * to confirm what the type already said. Renaming is a click on the element
   * away, and costs nothing when the default was what you wanted.
   */
  /** `version` is one the user picked from the menu; without one the element follows the type's default. */
  const handleMenuSelectTemplate = (tmpl: N2Template, version?: string) => {
    // Every element of a type carries that type's name; only the id has to be
    // unique, so that is the one that gets numbered.
    const id = numberedElementId(tmpl.name, allIds);
    addElement(
      tmpl.name,
      id,
      tmpl.type,
      insertIndex ?? undefined,
      [...tmpl.inputs],
      [...tmpl.outputs],
      tmpl,
      insertParentId ?? undefined,
      version,
    );
    followNewElement(id);
    handleMenuClose();
  };

  const handleMenuClose = () => {
    if (keyboardCanvas && !lastPointerIsTouch()) restoreCanvasFocus();
    setMenuAnchor(null);
    setInsertIndex(null);
    setInsertParentId(null);
  };

  // The selection is the editor service's, in diagram order; so is whether
  // it is one container the library can take.
  const selectedElements = [...editorState.selection];
  const savableGroupId = editorState.canSaveGroup ? editorState.savableGroupId : null;

  // What a secondary click on an element offers: the selection bar's actions,
  // in the bar's order, at the pointer.
  const elementMenuSections: ContextMenuItem[][] = (() => {
    if (selectedElements.length === 0) return [];
    const subject = selectedElements.length === 1 ? selectedElements[0].name : `the ${selectedElements.length} selected elements`;
    return [
      selectedElements.length === 1
        ? [{ id: "edit", label: "Edit", title: `Open ${subject} in the inspector`, shortcut: formatKey("enter"), onSelect: () => editSelection() }]
        : [],
      [
        { id: "group", label: "Group", title: `Wrap ${subject} in a group`, shortcut: formatActionShortcut("g"), onSelect: () => wrapSelectionRef.current("group") },
        { id: "partition", label: "Partition", title: `Wrap ${subject} in a partition`, shortcut: formatActionShortcut("g", { shift: true }), onSelect: () => wrapSelectionRef.current("partition") },
        ...(savableGroupId
          ? [{ id: "save-group", label: "Save Group to Library…", title: `Save ${subject} to your library`, shortcut: formatActionShortcut("g", { alt: true }), onSelect: () => requestSaveGroup(savableGroupId) }]
          : []),
      ],
      [{ id: "delete", label: "Delete", title: `Delete ${subject}`, shortcut: formatKey("backspace"), destructive: true, onSelect: () => deleteSelection() }],
    ];
  })();

  const handleSaveGroup = async (name: string, description: string) => {
    const captured = savingGroupState.current, expected = diagram.getDocumentState();
    if (!captured || !expected) return;
    const result = await libraryMutations.execute({ kind: "captureGroup", json: captured.json, name, description }, () => savingGroupState.current === captured && diagram.isDocumentCurrent(expected));
    if (savingGroupState.current !== captured || diagram.getDocumentState()?.documentId !== expected.documentId) return;
    if (result.status === "written" || result.status === "written-refresh-failed") { setSavingGroup(null); setSaveGroupError(null); }
    else setSaveGroupError(result.error ?? "Could not write the group to your library.");
  };

  /**
   * Places a saved group where the "+" was clicked.
   *
   * Deliberately leaves the selection alone. Selecting what was just placed
   * would draw the selection highlight over it — and that highlight is a solid
   * rectangle on the element's own bounds, which on a container is exactly the
   * shape of its boundary. A group would arrive looking like a group with the
   * wrong border rather than like a selected one.
   */
  const handleMenuSelectGroup = (group: SavedGroup) => {
    const id = insertGroup(group.json, insertIndex ?? undefined, insertParentId ?? undefined);
    if (id) followNewElement(id);
    setMenuAnchor(null);
    setInsertIndex(null);
    setInsertParentId(null);
  };

  const viewCanvas: EditorViewsCanvasAdapter = {
    capture: captureView, load: applySavedView, recapture: updateSavedView,
    rename: renameView, remove: removeView, setZoom: handleZoomChange,
    home: handleResetView, fit: handleFitToScreen,
  };
  const problemCanvas: EditorProblemsCanvasAdapter = {
    reveal: revealProblem, open: openProblem, fix: fixProblem, dismissOpened: dismissOpenWarnings,
  };
  const exportCanvas: EditorExportCanvasAdapter = { requestExport: () => { void handleExport().catch(() => {}); }, resize: handleExportSizeChange };

  const nativeCanvas = useNativeCanvas(svgRef, `${diagram.documentId}:${diagram.revision}:${toolMode}`);
  const nativeEditor = useNativeEditor({
    canvas: { ...nativeCanvas.geometry,
      strip: deviceStrip ? { side: deviceStrip.side, top: deviceStrip.systemTop ?? 0, bottom: deviceStrip.systemBottom ?? 0 } : null,
      connection: connCell ? { x: connCell.x, y: connCell.y } : null,
      popup: menuAnchor ?? (pendingDelete ? { x: pendingDelete.x, y: pendingDelete.y } : null),
      inspections: [...nativeCanvas.geometry.inspections, ...(hoverConn && !pinnedConns.some(p => p.sourceId === hoverConn.sourceId && p.targetId === hoverConn.targetId) ? [{ sourceId: hoverConn.sourceId, targetId: hoverConn.targetId, x: hoverConn.x + 14, y: hoverConn.y + 14, originX: hoverConn.x, originY: hoverConn.y, pinned: false }] : [])],
    },
    surfaceId: documentId ?? "empty", appearance: appearanceMode, editor: editorState,
    views: views.map(({ id, name }) => ({ id, name })),
    problems: problems.map(p => ({ key: p.key, source: p.source, removal: !!p.fix && ["remove-connections", "remove-process-step", "dismiss-open-warning"].includes(p.fix.kind), severity: p.severity, text: problemText(p), detail: p.detail ?? p.checkText ?? "", fix: p.fix ? p.fixText ?? "Apply fix" : null, open: !!p.open })),
    activeProblem: activeProblemKey,
    tools: {
      elements: allElementEntries.map(({ el }) => ({ id: el.id, name: el.name, container: CONTAINER_TYPES.has(el.type), collapsed: isCollapsedContainer(el) })),
      insertion: menuAnchor ? { choices: [{ id: "custom", name: "Custom Element", kind: "custom", detail: "Choose a name, kind and ports" }, ...typeChoices.map(({ template, source }) => ({ id: template.id, name: template.name, kind: "template" as const, detail: `${source} · ${template.type}` })), ...groups.map(g => ({ id: g.id, name: g.name, kind: "group" as const, detail: g.description }))] } : null,
      deletion: pendingDelete ? { id: pendingDelete.id, name: pendingDelete.name, count: pendingDelete.count } : null,
      group: savingGroup ? { id: groupSession!, name: groupFields.name, elements: savingGroup.elementCount, connections: savingGroup.connectionCount, dropped: savingGroup.droppedConnections, preview: groupPNG, error: saveGroupError } : null,
      inspections: toolMode === "pan" ? connectionInspectionPairs(dataRef.current).filter(p => pinnedConns.some(pin => pin.sourceId === p.src.id && pin.targetId === p.tgt.id) || (hoverConn?.sourceId === p.src.id && hoverConn.targetId === p.tgt.id)).map(p => ({ sourceId: p.src.id, targetId: p.tgt.id, title: `${p.src.name} → ${p.tgt.name}`, lines: p.conns.map(c => c.outputName === c.inputName ? c.outputName : `${c.outputName} → ${c.inputName}`) })) : [],
    },
    exporting: { available: exportFrame !== null, width: figureWidth, height: figureHeight, unit: figureUnit, format: exportFormat, scale: diagramScale, font: displayFontPt, linked: linkFontToScale, busy: exportBusy, error: exportError },
  }, async ({ document, action: requested }: EditorSurfaceCommand) => {
    const anchor = requested.kind === "canvasAction" ? nativeCanvas.resolve(requested.id) : null;
    if (requested.kind === "canvasAction" && !anchor) return { status: "stale", error: null };
    const action = anchor?.action ?? requested;
    if (!diagram.isDocumentCurrent(document)) return { status: "stale", error: null };
    const appliedTool = { status: "applied" as const, error: null };
    if (action.kind === "pinInspection") { setPinnedConns(pins => pins.some(p => p.sourceId === action.sourceId && p.targetId === action.targetId) ? pins : [...pins, { sourceId: action.sourceId, targetId: action.targetId }]); setHoverConn(null); return appliedTool; }
    if (action.kind === "moveInspection") { const k = svgRef.current ? d3.zoomTransform(svgRef.current).k : 1; setPinnedConns(pins => pins.map(p => p.sourceId === action.sourceId && p.targetId === action.targetId ? { ...p, dx: (p.dx ?? 12) + action.dx / k, dy: (p.dy ?? 12) + action.dy / k } : p)); return appliedTool; }
    if (action.kind === "cancelTool") { handleMenuClose(); setPendingDelete(null); setSavingGroup(null); setSaveGroupError(null); return appliedTool; }
    if (action.kind === "chooseInsert") {
      if (!menuAnchorState.current || drafts.isOpen()) return { status: "stale", error: null };
      if (action.choice === "custom") handleMenuSelectCustom();
      else if (action.choice === "template") { const choice = typeChoices.find(c => c.template.id === action.id); if (!choice) return { status: "stale", error: null }; handleMenuSelectTemplate(choice.template); }
      else { const group = groups.find(g => g.id === action.id); if (!group) return { status: "stale", error: null }; handleMenuSelectGroup(group); }
      return appliedTool;
    }
    if (action.kind === "confirmDelete") {
      if (pendingDeleteState.current?.id !== action.id) return { status: "stale", error: null };
      if (action.keepContents) unwrapContainer(action.id); else removeElementById(action.id);
      setPendingDelete(null); return appliedTool;
    }
    if (action.kind === "editGroup") {
      if (!savingGroupState.current) return { status: "stale", error: null };
      setGroupFields({ name: action.name, description: action.description }); setSaveGroupError(null); return appliedTool;
    }
    if (action.kind === "captureGroup") {
      if (!savingGroupState.current) return { status: "stale", error: null };
      await handleSaveGroup(action.name, action.description); return appliedTool;
    }
    if (action.kind === "editor") return editor.dispatch(action.intent);
    if (editor.isNavigationBlocked() || exportBusyRef.current) return { status: "blocked", error: null };
    const applied = { status: "applied" as const, error: null };
    if (["exportSize", "exportFormat", "exportScale", "exportFont", "exportLinked", "alignH", "alignV", "export"].includes(action.kind) && editor.getSnapshot().mode !== "export") return { status: "stale", error: null };
    switch (action.kind) {
      case "insert": {
        const entry = action.targetId ? walkElements(diagram.getCurrentModel()?.disciplines ?? []).find(({ el }) => el.id === action.targetId) : null;
        if (action.targetId && !entry) return { status: "stale", error: null };
        if (entry && action.placement === "inside" && !CONTAINER_TYPES.has(entry.el.type)) return { status: "invalid", error: null };
        const parent = entry && action.placement === "inside" ? entry.el : (entry?.parentId ? diagram.getCurrentModel()?.findElement(entry.parentId) : null);
        const siblings = parent ? parent.children : diagram.getCurrentModel()?.disciplines ?? [];
        const index = !entry || action.placement === "end" || action.placement === "inside" ? siblings.length : siblings.findIndex(el => el.id === entry.el.id) + (action.placement === "after" ? 1 : 0);
        setInsertIndex(index); setInsertParentId(parent?.id ?? null); setMenuAnchor(anchor ? { x: anchor.x, y: anchor.y } : { x: window.innerWidth / 2, y: window.innerHeight / 2 }); break;
      }
      case "element": {
        const el = diagram.getCurrentModel()?.findElement(action.id);
        if (!el) return { status: "stale", error: null };
        if (action.action === "edit") { const request = editRequestFor(el.id); if (!request) return { status: "stale", error: null }; setEditingElement(request); }
        if (action.action === "collapse") { if (!CONTAINER_TYPES.has(el.type)) return { status: "invalid", error: null }; toggleCollapsed(el.id); }
        if (action.action === "saveGroup") return editor.dispatch(editor.intent({ kind: "saveGroup", elementId: el.id }));
        // The selection bar's Delete names its first element and means the
        // whole selection, as the React bar's does: one undo step, and one
        // container with contents still asks first.
        if (action.action === "delete" && editor.getSnapshot().mode === "select" && selectedIdsRef.current.includes(el.id)) { deleteSelection(); break; }
        if (action.action === "delete") { if (el.children.length) setPendingDelete({ id: el.id, name: el.name, count: el.children.length, x: anchor?.x ?? window.innerWidth / 2, y: anchor?.y ?? window.innerHeight / 2 }); else removeElementById(el.id); }
        break;
      }
      case "closeInspection": setHoverConn(null); setPinnedConns(pins => pins.filter(p => p.sourceId !== action.sourceId || p.targetId !== action.targetId)); break;
      case "captureView": viewCanvas.capture(); break;
      case "homeView": viewCanvas.home(); break;
      case "fitView": viewCanvas.fit(); break;
      case "zoom": viewCanvas.setZoom(action.value); break;
      case "loadView": case "recaptureView": case "renameView": case "deleteView": {
        const view = views.find(v => v.id === action.id);
        if (!view) return { status: "stale", error: null };
        if (action.kind === "loadView") viewCanvas.load(view);
        if (action.kind === "recaptureView") viewCanvas.recapture(view.id);
        if (action.kind === "renameView") viewCanvas.rename(view.id, action.name.trim());
        if (action.kind === "deleteView") viewCanvas.remove(view.id);
        break;
      }
      case "dismissOpened": problemCanvas.dismissOpened(); break;
      case "problem": {
        const problem = problems.find(p => p.key === action.key);
        if (!problem) return { status: "stale", error: null };
        if (action.action === "fix") { if (!problem.fix) return { status: "invalid", error: null }; problemCanvas.fix(problem); }
        else if (action.action === "open") { if (!problem.open) return { status: "invalid", error: null }; problemCanvas.open(problem); }
        else problemCanvas.reveal(problem, action.action === "expand" ? "full" : "soft");
        break;
      }
      case "exportSize": setFigureUnit(action.unit); handleExportSizeChange(action.width, action.height, action.unit); break;
      case "exportFormat": setExportFormat(action.format); break;
      case "exportScale": handleScaleChange(action.value); break;
      case "exportFont": handleFontSizeChange(action.value); break;
      case "exportLinked": setLinkFontToScale(action.value); break;
      case "alignH": handleAlignH(); break;
      case "alignV": handleAlignV(); break;
      case "export": await handleExport(); break;
    }
    return applied;
  });
  nativeEditorActive.current = nativeEditor.active;
  nativeCameraInsets.current = nativeEditor.insets;

  // A tutorial that cannot be drawn here (the system's own controls, a
  // phone's strip, a name no tutorial has) is ended, not kept for later.
  useEffect(() => {
    if (tourRun && (!tutorial || nativeEditor.active || strip)) endTour();
  }, [tourRun, tutorial, nativeEditor.active, strip]);

  // The diagram is drawn before the native controls say they are showing, so it
  // opens with the web page's camera. Once they do, and so long as nobody has
  // moved it, it opens again as a phone opens one, clear of what they cover.
  useEffect(() => {
    if (!nativeEditor.active) return;
    const svg = svgRef.current;
    const zoomBehavior = zoomBehaviorRef.current;
    const opening = openingCameraRef.current;
    openingCameraRef.current = null;
    if (!svg || !zoomBehavior || !opening || !sameCamera(d3.zoomTransform(svg), opening)) return;
    d3.select(svg).interrupt().call(zoomBehavior.transform, homeCamera(dataRef.current, svg));
  }, [nativeEditor.active]);

  // Natively a form is a sheet over the canvas's foot. While it is up, the element it
  // edits, or the cell whose connections it edits, glides into the part above it at the
  // zoom it is being looked at with, as a revealed problem does above the Problems panel.
  // Closing it puts the camera back where it was when it opened, unless the camera or the
  // selection has moved since. A sheet pulled up to fill the window leaves nothing to show
  // the subject in, and the camera stays put rather than chase it.
  const formSheet = useNativeFormSheet();
  const formSubject = !nativeEditor.active ? null
    : editingElementId ? { kind: "element" as const, id: editingElementId }
    : connCell ? { kind: "cell" as const, sourceId: connCell.sourceId, targetId: connCell.targetId }
    : null;
  const formSubjectKey = formSubject ? JSON.stringify(formSubject) : null;
  const selectionKey = selectedElements.map((el) => el.id).join("\n");
  const selectionKeyRef = useRef(selectionKey);
  selectionKeyRef.current = selectionKey;
  const sheetCameraRef = useRef<{ subject: string; selection: string; before: d3.ZoomTransform; last: d3.ZoomTransform } | null>(null);
  useEffect(() => {
    const svg = svgRef.current;
    const zb = zoomBehaviorRef.current;
    if (!svg || !zb) return;
    const glide = (to: d3.ZoomTransform) => { const selection = d3.select(svg); selection.interrupt(); selection.transition().duration(700).ease(appleEase).call(zb.transform, to); };
    const held = sheetCameraRef.current;
    if (held && held.subject !== formSubjectKey) {
      sheetCameraRef.current = null;
      const now = d3.zoomTransform(svg);
      if (!formSubjectKey && held.selection === selectionKeyRef.current && sameCamera(now, held.last) && !sameCamera(now, held.before)) glide(held.before);
    }
    if (!formSubjectKey || !formSubject || formSheet <= 0) return;
    const camera = d3.zoomTransform(svg);
    const trip = sheetCameraRef.current ?? { subject: formSubjectKey, selection: selectionKeyRef.current, before: camera, last: camera };
    sheetCameraRef.current = trip;
    const box = formSubjectBox(dataRef.current, formSubject);
    if (!box) return;
    // The sheet's reach is measured from the window's foot; the canvas may stop short of it
    const covered = formSheet - (window.innerHeight - svg.getBoundingClientRect().bottom);
    const insets = nativeCameraInsets.current;
    const next = panIntoViewAtZoom(box, camera, { width: svg.clientWidth, height: svg.clientHeight }, {
      insetLeft: insets.left, insetRight: insets.right, insetTop: insets.top ?? 0, insetBottom: Math.max(0, covered), padding: 24,
    });
    if (!next) return;
    const to = toZoomTransform(next);
    trip.last = to;
    glide(to);
    // The subject's identity and the sheet's reach decide; the box is read when they change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formSubjectKey, formSheet]);

  // Natively the selection bar and the process bar stand over the canvas's foot, and come up
  // only once something is selected or a first step is taken: over that very element, if it
  // was tapped where the bar stands. The camera then moves just far enough to show it again,
  // at the same zoom. Only the bar's arrival does this, here and when it reports what it
  // covers; later taps cannot land under a bar that is already up.
  const barSubjectId = !nativeEditor.active || formSubjectKey ? null
    : toolMode === "select" ? selectedElements[selectedElements.length - 1]?.id ?? null
    : toolMode === "processes" ? draftSteps[draftSteps.length - 1] ?? null
    : null;
  const barShown = barSubjectId !== null;
  const barArrivalRef = useRef<{ id: string; at: number } | null>(null);
  const barShownRef = useRef(false);
  // Where a glide this effect started is headed, while it is under way.
  const barGlideRef = useRef<d3.ZoomTransform | null>(null);
  const { top: nativeTop, bottom: nativeBottom, left: nativeLeft, right: nativeRight } = nativeEditor.insets;
  useEffect(() => {
    if (barSubjectId !== null && !barShownRef.current) barArrivalRef.current = { id: barSubjectId, at: performance.now() };
    if (barSubjectId === null) barArrivalRef.current = null;
    barShownRef.current = barShown;
    const arrival = barArrivalRef.current;
    const svg = svgRef.current;
    const zoomBehavior = zoomBehaviorRef.current;
    if (!arrival || performance.now() - arrival.at > 1500 || !svg || !zoomBehavior) return;
    const box = problemBox(dataRef.current, { kind: "elements", ids: [arrival.id] });
    if (!box) return;
    // The bar reports what it covers a moment after it comes up, often with the first glide
    // already moving. Mid-flight a zoom transition pulls back even between equal scales, so
    // start from where that glide is going, never from where it is.
    const camera = barGlideRef.current ?? d3.zoomTransform(svg);
    // A container larger than the part left cannot be lost under a bar; leave the camera be
    if (box.width * camera.k > svg.clientWidth - nativeLeft - nativeRight - 32 || box.height * camera.k > svg.clientHeight - nativeTop - nativeBottom - 32) return;
    const insets = { top: nativeTop, bottom: nativeBottom, left: nativeLeft, right: nativeRight };
    const next = panIntoViewAtZoom(box, camera, { width: svg.clientWidth, height: svg.clientHeight }, { ...cameraInsets(insets), padding: 16 });
    if (!next) return;
    const selection = d3.select(svg);
    selection.interrupt();
    const target = toZoomTransform(next);
    barGlideRef.current = target;
    selection.transition().duration(400).ease(appleEase).call(zoomBehavior.transform, target)
      .on("end interrupt", () => { if (barGlideRef.current === target) barGlideRef.current = null; });
    // The bar's arrival and what it covers decide; the element's box is read when they change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [barShown, nativeTop, nativeBottom, nativeLeft, nativeRight]);

  // Place the sheet between the tools and export controls. A manual pan
  // or crop stays put until the page or the viewport changes size.
  useLayoutEffect(() => {
    const svg = svgRef.current;
    const zoom = zoomBehaviorRef.current;
    const panel = exportPanelRef.current;
    if (!svg || !zoom) return;
    if (toolMode !== "export") {
      if (exportCamera.current) d3.select(svg).interrupt().call(zoom.transform, exportCamera.current);
      exportCamera.current = null;
      return;
    }
    if (!panel || !exportFrame) return;
    exportCamera.current ??= d3.zoomTransform(svg);
    const reveal = () => {
      const frame = exportFrameRef.current;
      if (!frame || !svg.clientWidth || !svg.clientHeight) return;
      const viewport = svg.getBoundingClientRect();
      const next = fitTransform({ x: frame.x, y: frame.y, width: frame.w, height: frame.h },
        { width: svg.clientWidth, height: svg.clientHeight }, {
          insetTop: documentBarInset(viewport),
          insetLeft: (toolbarRef.current?.getBoundingClientRect().right ?? viewport.left) - viewport.left,
          insetRight: viewport.right - panel.getBoundingClientRect().left,
          padding: 16, maxScale: 1,
        });
      d3.select(svg).interrupt().call(zoom.transform, toZoomTransform(next));
    };
    reveal();
    window.addEventListener("resize", reveal);
    return () => window.removeEventListener("resize", reveal);
  }, [toolMode, exportFrame?.w, exportFrame?.h, nativeEditor.active, fitRequest]);

  // Natively the export panel stands over the canvas's foot. Once it has said
  // how much it covers, bring the page frame into the part it leaves, so what
  // is being exported stays in sight while it is set up.
  const exportFrameRef = useRef(exportFrame);
  exportFrameRef.current = exportFrame;
  const exportFramed = toolMode === "export" && exportFrame !== null;
  useEffect(() => {
    const svg = svgRef.current;
    const zoomBehavior = zoomBehaviorRef.current;
    const frame = exportFrameRef.current;
    if (!exportFramed || !nativeEditor.active || !svg || !zoomBehavior || !frame) return;
    const insets = { top: nativeTop, bottom: nativeBottom, left: nativeLeft, right: nativeRight };
    const next = panIntoView({ x: frame.x, y: frame.y, width: frame.w, height: frame.h }, d3.zoomTransform(svg), { width: svg.clientWidth, height: svg.clientHeight }, { ...cameraInsets(insets), padding: 16 });
    if (!next) return;
    const selection = d3.select(svg);
    selection.interrupt();
    selection.transition().duration(400).ease(appleEase).call(zoomBehavior.transform, toZoomTransform(next));
  }, [exportFramed, nativeEditor.active, nativeTop, nativeBottom, nativeLeft, nativeRight]);

  useLayoutEffect(() => {
    const svg = svgRef.current;
    if (!svg || typeof ResizeObserver === "undefined") return;
    let previous = { width: svg.clientWidth, height: svg.clientHeight, native: nativeEditorActive.current };
    const observer = new ResizeObserver(() => {
      const next = { width: svg.clientWidth, height: svg.clientHeight, native: nativeEditorActive.current };
      const zoom = zoomBehaviorRef.current;
      if (zoom && (next.native || previous.native) && previous.width > 0 && previous.height > 0 && next.width > 0 && next.height > 0 && (next.width !== previous.width || next.height !== previous.height)) {
        // A native panel or window resize changes the viewport, not the user's
        // chosen diagram point. Keep that point at the center of the new canvas.
        const camera = d3.zoomTransform(svg);
        d3.select(svg).interrupt().call(zoom.transform, d3.zoomIdentity
          .translate(camera.x + (next.width - previous.width) / 2, camera.y + (next.height - previous.height) / 2)
          .scale(camera.k));
      }
      previous = next;
    });
    observer.observe(svg);
    return () => observer.disconnect();
  }, []);

  const practiceEdit = () => {
    endTour();
    setToolMode("select");
    const aero = n2Data?.findElement("aero");
    if (aero) setEditingElement({ id: aero.id, values: aero });
  };

  // One tab stop for the matrix. Resolve the target from the current layout
  // each time, so undo, collapse and a redraw cannot leave a stale D3 node.
  const keyboardCanvas = !nativeEditor.active && !!n2Data?.disciplines.length &&
    (toolMode === "select" || toolMode === "connections" || toolMode === "processes");
  const showAppend = keyboardCanvas && toolMode === "select" && !elementDraft.open && !menuAnchor && !tourRun && !pendingDelete;
  useLayoutEffect(() => {
    if (showAppend && svgRef.current) positionAppendButton(d3.zoomTransform(svgRef.current));
  }, [showAppend]);

  const clearCanvasFocus = () => {
    n2GroupRef.current?.selectAll(".keyboard-target").remove();
    setCanvasLabel("");
  };
  const navigateCanvas = (key = "") => {
    const svg = svgRef.current;
    const layer = n2GroupRef.current;
    if (!svg || !layer || !keyboardCanvas) return;
    const matrix = toolMode === "connections";
    const elements = walkVisibleElements(dataRef.current.disciplines).map(({ el }) => el)
      .filter(el => !matrix || !CONTAINER_TYPES.has(el.type));
    const previous = canvasTarget.current;
    const n = elements.length;
    const count = matrix ? n * n : n;
    const row = Math.max(0, elements.findIndex(el => el.id === previous?.row));
    const col = Math.max(0, elements.findIndex(el => el.id === previous?.column));
    const vertical = matrix && (key === "ArrowUp" || key === "ArrowDown");
    // Horizontal arrows scan in row order, vertical arrows in column order.
    // Wrap across the diagonal and skip pairs that cannot carry variables.
    let index = !matrix ? row : vertical ? col * n + row : row * n + col;
    const direction = key === "ArrowUp" || key === "ArrowLeft" ? -1 : 1;
    if (key.startsWith("Arrow")) index += direction;
    if (key === "Home") index = 0;
    if (key === "End") index = count - 1;
    layer.selectAll(".keyboard-target").remove();
    for (let attempt = 0; attempt < count; attempt++) {
      index = (index + count) % count;
      const major = matrix ? Math.floor(index / n) : index;
      const minor = matrix ? index % n : index;
      const src = elements[vertical ? minor : major];
      const tgt = elements[vertical ? major : minor];
      if (matrix && (src === tgt || (isDriverLike(src) && isDriverLike(tgt)))) {
        index += key === "End" ? -1 : direction;
        continue;
      }
      canvasTarget.current = { row: src.id, column: tgt.id };
      const box = { x: tgt.x, y: src.y, width: tgt.width, height: src.height };
      const zoom = zoomBehaviorRef.current;
      if (zoom && svg.clientWidth && svg.clientHeight) {
        const next = panIntoView(box, d3.zoomTransform(svg), { width: svg.clientWidth, height: svg.clientHeight },
          { ...cameraInsets(panelInsets()), padding: 32 });
        if (next) d3.select(svg).interrupt().call(zoom.transform, toZoomTransform(next));
      }
      const transform = d3.zoomTransform(svg);
      const pad = 4 / transform.k;
      const focus = layer.append("g").attr("class", "keyboard-target").attr("pointer-events", "none");
      if (matrix) {
        focus.append("circle").attr("cx", box.x + box.width / 2).attr("cy", box.y + box.height / 2)
          .attr("r", dataRef.current.getResolvedStyle().couplingPoint.radius + pad);
      } else {
        focus.append("rect").attr("x", box.x - pad).attr("y", box.y - pad).attr("width", box.width + 2 * pad)
          .attr("height", box.height + 2 * pad);
      }
      focus.selectAll("*").attr("fill", "none").attr("stroke", tokens.accent[500])
        .attr("stroke-width", 2).attr("vector-effect", "non-scaling-stroke");
      const label = (element: N2Element) => elements.some(other => other !== element && other.name === element.name)
        ? `${element.name} (${element.id})` : element.name;
      const action = matrix ? `${label(src)} to ${label(tgt)}. Enter to connect.`
        : toolMode === "select" ? `${label(src)}. Enter to edit, Space to toggle selection, ${formatShiftKey("F10")} for actions.`
        : `${label(src)}. Space adds a step. Enter saves a process with at least two steps.`;
      setHintAbove(transform.applyY(box.y + box.height / 2) > svg.clientHeight / 2);
      setCanvasLabel(action);
      if (key === "ContextMenu") {
        if (!selectedIdsRef.current.includes(src.id)) selectOnlyRef.current(src.id);
        const rect = svg.getBoundingClientRect();
        setElementMenu({ x: rect.left + transform.applyX(box.x + box.width), y: rect.top + transform.applyY(box.y) });
      } else if (key === "Enter" || key === " ") {
        if (matrix) {
          const [x, y] = transform.apply([box.x + box.width / 2, box.y + box.height / 2]);
          const rect = svg.getBoundingClientRect();
          setConnCell({ sourceId: src.id, targetId: tgt.id, x: rect.left + x, y: rect.top + y });
        } else if (toolMode === "processes") {
          void dispatch({ kind: "addProcessStep", elementId: src.id });
        } else if (key === " ") {
          void dispatch({ kind: "toggleSelection", elementId: src.id });
        } else {
          const request = editRequestFor(src.id);
          if (request) requestEdit(request);
        }
      }
      return;
    }
    setCanvasLabel("No available pairs. Add two compatible elements or expand a group.");
  };
  useEffect(() => {
    if (keyboardCanvas && document.activeElement === svgRef.current && svgRef.current?.matches(":focus-visible")) navigateCanvas();
    else clearCanvasFocus();
  }, [keyboardCanvas, toolMode, n2Data, tokens]);

  return (
    <div className="relative h-full w-full overflow-clip" data-native-editor={nativeEditor.active || undefined}>
      <h1 className="sr-only">{toolMode === "export" ? "Export diagram" : "Diagram editor"}</h1>
      <svg
        ref={svgRef}
        tabIndex={keyboardCanvas ? 0 : undefined}
        role={keyboardCanvas ? "application" : "img"}
        aria-label="Diagram canvas"
        aria-describedby={keyboardCanvas ? "canvas-instructions" : undefined}
        onFocus={e => { if (restoringCanvas.current || e.currentTarget.matches(":focus-visible")) navigateCanvas(); }}
        onBlur={clearCanvasFocus}
        onKeyDown={e => {
          if (!keyboardCanvas || e.altKey || e.metaKey || e.ctrlKey || e.defaultPrevented) return;
          if (toolMode === "select" && (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10"))) {
            e.preventDefault();
            e.stopPropagation();
            navigateCanvas("ContextMenu");
            return;
          }
          if (e.key === "Enter" && toolMode === "processes") return;
          if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "Enter", " "].includes(e.key)) {
            e.preventDefault();
            e.stopPropagation();
            navigateCanvas(e.key);
          }
        }}
        className="touch-canvas h-full w-full select-none"
        style={{ cursor, background: toolMode === "export" ? tokens.chrome[800] : canvasColor(tokens, theme) }}
      />
      {keyboardCanvas && <div id="canvas-instructions" role="status" aria-atomic="true"
        className={canvasLabel ? `pointer-events-none absolute ${hintAbove ? "top-16" : "bottom-36"} left-1/2 max-w-[60%] -translate-x-1/2 rounded-md bg-chrome-900 px-3 py-2 text-xs text-chrome-100 shadow-float` : "sr-only"}>
        Use arrow keys to move. {canvasLabel}
        {canvasLabel && toolMode === "processes" && ` Steps: ${draftSteps.length}.`}
      </div>}
      {showAppend && (
        <button
          ref={appendButtonRef}
          aria-label="Add element"
          title="Add an element at the end of the diagram"
          aria-haspopup="dialog"
          onFocus={event => {
            const svg = svgRef.current;
            const zoom = zoomBehaviorRef.current;
            if (!svg || !zoom || !event.currentTarget.matches(":focus-visible")) return;
            const elements = dataRef.current.disciplines;
            const next = appendPan(svg, elements[elements.length - 1]);
            if (next) d3.select(svg).interrupt().call(zoom.transform, toZoomTransform(next));
          }}
          onClick={event => {
            const rect = event.currentTarget.getBoundingClientRect();
            touchGapRef.current = null;
            setInsertIndex(n2Data!.disciplines.length);
            setInsertParentId(null);
            setMenuAnchor({ x: rect.left + rect.width / 2, y: rect.bottom });
          }}
          className="group absolute left-0 top-0 grid size-11 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-accent-500"
        >
          <svg aria-hidden width="24" height="24" viewBox="-12 -12 24 24"
            className="fill-accent-solid stroke-accent-ink group-hover:fill-accent-solid-hover">
            <circle r="11" strokeWidth="1.5" />
            <path d="M-5 0H5 M0 -5V5" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </button>
      )}
      {!nativeEditor.active && n2Data?.disciplines.length === 0 && (toolMode === "pan" || toolMode === "select") &&
        !elementDraft.open && !menuAnchor && !tourRun && (
        <button
          title="Choose a type or create a custom element"
          onClick={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            setToolMode("select");
            setInsertIndex(0);
            setInsertParentId(null);
            setMenuAnchor({ x: rect.left, y: rect.bottom + 8 });
          }}
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-lg bg-chrome-900 px-4 py-3 text-sm font-medium text-accent-400 shadow-float hover:bg-chrome-800"
        >
          Add first element
        </button>
      )}
      {!nativeEditor.active && <Toolbar
        activeMode={toolMode}
        onModeChange={setToolMode}
        strip={strip}
        onSave={() => handleSave(false)}
        documentName={saveTargetName}
        data={n2Data}
        dirty={dirty}
        documentBarRef={documentBarRef}
        onHome={handleHome}
        onUndo={() => { void dispatch({ kind: "undo" }); }}
        onRedo={() => { void dispatch({ kind: "redo" }); }}
        canUndo={editorState.canUndo}
        canRedo={editorState.canRedo}
        onSettings={openSettings}
        onTypes={openLibrary}
        enabled={editorState.enabled}
        canSave={editorState.canSave}
        onProblems={toggleProblems}
        problemsOpen={problemsOpen}
        problemCounts={editorState.problems.counts}
        rootRef={toolbarRef}
      />}
      {!nativeEditor.active && problemsOpen && toolMode !== "export" && (
        <ProblemsPanel
          panelRef={problemsPanelRef}
          anchorTop={toolbarTop}
          anchorLeft={strip?.side === "left" ? stripInset : !strip && toolbarLabels ? toolbarInsets().left + CHROME_GAP : undefined}
          anchorRight={strip?.side === "right" ? stripInset : undefined}
          problems={problems}
          activeKey={activeProblemKey}
          onActivate={problemCanvas.reveal}
          onOpen={problemCanvas.open}
          onFix={problemCanvas.fix}
          onDismissOpened={problemCanvas.dismissOpened}
          onEscape={handleProblemsEscape}
          onClose={closeProblems}
        />
      )}
      {!nativeEditor.active && toolMode !== "export" && (
        <ViewControls
          rootRef={viewControlsRef}
          pillLeft={strip?.side === "left" ? stripInset : undefined}
          open={viewsOpen}
          onOpenChange={(open) => {
            if (open !== editor.getSnapshot().views.open) void dispatch({ kind: "toggleViews" });
            if (open) setActiveProblemKey(null);
          }}
          views={views}
          activeViewId={activeViewId}
          onSave={viewCanvas.capture}
          onLoad={(id) => {
            const view = views.find((v) => v.id === id);
            if (view) viewCanvas.load(view);
          }}
          onUpdate={viewCanvas.recapture}
          onRename={viewCanvas.rename}
          onDelete={viewCanvas.remove}
          zoomLevel={zoomLevel}
          onZoomChange={viewCanvas.setZoom}
          onResetView={viewCanvas.home}
          onFitToScreen={viewCanvas.fit}
        />
      )}
      {!nativeEditor.active && <AddElementMenu
        open={menuAnchor !== null}
        onClose={handleMenuClose}
        onSelectCustom={handleMenuSelectCustom}
        onSelectTemplate={handleMenuSelectTemplate}
        onSelectGroup={handleMenuSelectGroup}
        placement={insertParentId === null && n2Data?.disciplines.length && insertIndex !== null ? {
          index: insertIndex, names: n2Data.disciplines.map(el => el.name), onChange: setInsertIndex,
        } : undefined}
        choices={typeChoices}
        groups={groups}
        anchorX={menuAnchor?.x ?? 0}
        anchorY={menuAnchor?.y ?? 0}
      />}
      <AddElementModal
        controller={drafts.element}
        onClose={() => {
          setEditingElement(null);
          setInsertIndex(null);
          setInsertParentId(null);
          if (keyboardCanvas && !lastPointerIsTouch()) restoreCanvasFocus();
        }}
        onCommitted={(id) => { if (elementDraft.mode === "add") followNewElement(id); }}
        onDirtyChange={(dirty) => {
          editorDirtyRef.current = dirty;
        }}
        templates={n2Data?.templates ?? []}
      />
      {pendingEdit && (
        <ConfirmDialog
          title="Discard changes?"
          message={`${editingElement?.values.name ?? "This element"} has edits that have not been saved. Opening ${pendingEdit.values.name} loses them.`}
          confirmLabel="Discard"
          onCancel={() => setPendingEdit(null)}
          onConfirm={() => {
            editorDirtyRef.current = false;
            setEditingElement(pendingEdit);
            setPendingEdit(null);
          }}
          backdropTestId="discard-element-edits-backdrop"
          confirmTestId="confirm-discard-element-edits-btn"
        />
      )}
      <ConnectionPopover
        controller={drafts.connection}
        onClose={closeConnCell}
        anchorX={connCell?.x ?? 0}
        anchorY={connCell?.y ?? 0}
        placement={connCell?.placement}
      />
      {!nativeEditor.active && toolMode === "pan" && hoverConn && n2Data && (() => {
        const src = n2Data.findElement(hoverConn.sourceId);
        const tgt = n2Data.findElement(hoverConn.targetId);
        if (!src || !tgt) return null;
        // Variable pairs come from the hover state — for a collapsed group they
        // aggregate connections of hidden members, which src.conn can't provide
        const conns = hoverConn.conns;
        return (
          <div
            className="pointer-events-none fixed z-50 rounded-lg bg-chrome-900 px-3 py-2 shadow-float"
            style={{ left: hoverConn.x + 14, top: hoverConn.y + 14 }}
            data-testid="connection-inspect-tooltip"
          >
            <p className="text-xs font-semibold text-chrome-100">
              {src.name}
              <span className="mx-1 text-accent-400">→</span>
              {tgt.name}
            </p>
            <ul className="mt-1 space-y-0.5">
              {conns.map((c) => (
                <li key={`${c.outputName}→${c.inputName}`} className="font-mono text-[11px] text-accent-300">
                  {c.outputName === c.inputName ? (
                    c.outputName
                  ) : (
                    <>
                      {c.outputName}
                      <span className="mx-1 text-chrome-400">→</span>
                      {c.inputName}
                    </>
                  )}
                </li>
              ))}
            </ul>
          </div>
        );
      })()}
      <ProcessModal controller={drafts.process} onClose={closeProcessEditor} />
      {!nativeEditor.active && toolMode === "select" && editingElement === null && (
        <SelectionBar
          disabled={!editorState.enabled}
          selected={selectedElements}
          onWrap={(t) => wrapSelectionRef.current(t)}
          onRemoveSelection={(id) => { void dispatch({ kind: "deselect", elementId: id }); }}
          onClear={() => { void dispatch({ kind: "clearSelection" }); }}
          onSaveGroup={savableGroupId ? () => requestSaveGroup(savableGroupId) : undefined}
          onEdit={selectedElements.length === 1 ? editSelection : undefined}
          onDelete={deleteSelection}
          lanes={barLanes}
        />
      )}
      <ElementContextMenu
        anchor={!nativeEditor.active && toolMode === "select" && selectedElements.length > 0 ? elementMenu : null}
        sections={elementMenuSections}
        onClose={() => {
          setElementMenu(null);
          restoreCanvasFocus();
        }}
      />
      <SaveDiagramModal
        open={choosingSaveTarget && !nativeEditor.active}
        initialName={saveTargetName}
        clouds={clouds}
        onSaveToCloud={saveToCloud}
        onSaveToFile={saveToFile}
        onCancel={() => setChoosingSaveTarget(false)}
        error={saveTargetError}
      />
      {!nativeEditor.active && <SaveGroupModal
        snapshot={savingGroup}
        existing={groups}
        onCancel={() => {
          setSavingGroup(null);
          setSaveGroupError(null);
        }}
        onSave={handleSaveGroup}
        error={saveGroupError}
      />}
      {!nativeEditor.active && pendingDelete && (
        <div
          className="fixed inset-0 z-50"
          onClick={() => setPendingDelete(null)}
          data-testid="delete-choice-backdrop"
        >
          <ModalSurface
            onDismiss={() => setPendingDelete(null)}
            aria-label={`Delete ${pendingDelete.name}?`}
            aria-describedby="delete-contents"
            className="absolute max-h-[calc(100%-2rem)] w-64 overflow-auto rounded-xl bg-chrome-900 p-3 shadow-float"
            style={(() => {
              // Asked from the selection bar it opens over the button; under
              // it there is only the bottom of the window.
              const y = pendingDelete.above ? pendingDelete.y - 178 : pendingDelete.y + 8;
              // Beside a toolbar strip (iPhone Duo) it keeps clear of the strip.
              if (strip) {
                const at = placeInView(pendingDelete.x, y, 256, 162);
                return { left: at.x, top: at.y };
              }
              return {
                left: Math.max(16, Math.min(pendingDelete.x, window.innerWidth - 272)),
                top: pendingDelete.above ? Math.max(16, y) : Math.min(y, window.innerHeight - 170),
              };
            })()}
            onClick={(e) => e.stopPropagation()}
            data-testid="delete-choice-popover"
          >
            <p id="delete-contents" className="mb-2 text-sm text-chrome-200">
              <strong>{pendingDelete.name}</strong> contains {pendingDelete.count} element{pendingDelete.count === 1 ? "" : "s"}
            </p>
            <button
              onClick={() => {
                unwrapContainer(pendingDelete.id);
                setPendingDelete(null);
              }}
              title={`Remove ${pendingDelete.name} but keep its elements`}
              className="mb-1.5 w-full rounded-md bg-chrome-800 px-3 py-2 text-left text-sm text-chrome-100 hover:bg-chrome-700"
              data-testid="delete-ungroup-btn"
            >
              Ungroup and keep elements
            </button>
            <button
              onClick={() => {
                removeElementById(pendingDelete.id);
                setPendingDelete(null);
              }}
              title={`Delete ${pendingDelete.name} and everything inside it`}
              className="mb-1.5 w-full rounded-md bg-error-500/10 px-3 py-2 text-left text-sm text-error-300 hover:bg-error-500/20"
              data-testid="delete-all-btn"
            >
              Delete group and elements
            </button>
            <button
              data-initial-focus
              onClick={() => setPendingDelete(null)}
              title="Close without deleting anything"
              className="w-full rounded-md px-3 py-1.5 text-sm text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100"
            >
              Cancel
            </button>
          </ModalSurface>
        </div>
      )}
      {!nativeEditor.active && toolMode === "processes" && (
        <ProcessDraftBar
          disabled={!editorState.enabled}
          steps={draftSteps.map((id) => {
            const el = allElementEntries.find(({ el }) => el.id === id)?.el;
            return { id, name: el?.name ?? id };
          })}
          arrow={draftArrow}
          onArrowChange={(value) => { void dispatch({ kind: "setProcessArrowheads", value }); }}
          onRemoveStep={(occurrence) => { void dispatch({ kind: "removeProcessStep", occurrence }); }}
          onCommit={commitDraft}
          onCancel={() => { void dispatch({ kind: "cancelProcess" }); }}
          lanes={barLanes}
        />
      )}
      {!nativeEditor.active && toolMode === "export" && (
        <ExportControls
          panelRef={exportPanelRef}
          savedName={exportedName}
          clipped={clipped}
          autoFit={autoFit}
          onAutoFitChange={enabled => {
            setAutoFit(enabled);
            if (enabled && exportFrame) fitFigure(exportFrame.w, exportFrame.h);
          }}
          onFit={() => { if (exportFrame) fitFigure(exportFrame.w, exportFrame.h); }}
          figureWidth={figureWidth}
          figureHeight={figureHeight}
          unit={figureUnit}
          format={exportFormat}
          diagramScale={diagramScale}
          fontSize={displayFontPt}
          baseFontSize={exportFontPt}
          linkFontToScale={linkFontToScale}
          onSizeChange={exportCanvas.resize}
          onUnitChange={(unit) => {
            // The figure keeps its size on paper, rounded as the fields show it
            const convert = (v: number) => parseFloat((v * UNIT_TO_INCHES[figureUnit] / UNIT_TO_INCHES[unit]).toFixed(4));
            setFigureUnit(unit);
            handleExportSizeChange(convert(figureWidth), convert(figureHeight), unit);
          }}
          busy={exportBusy}
          error={exportError}
          onFormatChange={setExportFormat}
          onScaleChange={handleScaleChange}
          onFontSizeChange={handleFontSizeChange}
          onLinkChange={linked => { setAutoFit(false); setLinkFontToScale(linked); }}
          onAlignH={handleAlignH}
          onAlignV={handleAlignV}
          onExport={exportCanvas.requestExport}
          onCancel={() => setToolMode("pan")}
        />
      )}
      {/* A tutorial walks the column toolbar and the view pill, so it runs
          where those are drawn: not under native controls, not in a phone's
          strip. */}
      {tourRun && tutorial && !nativeEditor.active && !strip && (
        <TourLayer key={tourRun.id} steps={tutorial.steps} automatic={tourRun.automatic} onEnd={endTour}
          onHome={() => { endTour(); handleHome(); }}
          onPractice={practiceEdit}
          onTask={tutorial.task ? () => {
            if (tutorial.task === "edit") return practiceEdit();
            endTour();
            if (tutorial.task === "problems") toggleProblems();
            else if (tutorial.task) setToolMode(tutorial.task);
          } : undefined}
        />
      )}
    </div>
  );
}
