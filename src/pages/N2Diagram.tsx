import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import * as d3 from "d3";
import { N2Data, isCollapsedContainer, buildVisibilityMap, remapProcessSteps } from "mdo-n2";
import type { N2StyleInput, N2Element } from "mdo-n2";
import Toolbar from "../components/Toolbar";
import { downloadFrameSVG, downloadFramePDF } from "../utils/exportDiagram";
import ExportControls from "../components/ExportControls";
import type { ExportFormat } from "../components/ExportControls";
import AddElementModal from "../components/AddElementModal";
import type { ElementValues } from "../components/AddElementModal";
import AddElementMenu from "../components/AddElementMenu";
import type { N2Template } from "mdo-n2";
import ConnectionPopover from "../components/ConnectionPopover";
import DriverConnectionsPanel, { isDriverLike } from "../components/DriverConnectionsPanel";
import ProcessModal from "../components/ProcessModal";
import type { ProcessValues } from "../components/ProcessModal";
import ProcessDraftBar from "../components/ProcessDraftBar";
import SelectionBar from "../components/SelectionBar";
import ViewControls from "../components/ViewControls";
import type { SavedView, GroupTabAnchor, N2ElementWithTab } from "../utils/diagramFile";
import { captureGeometry, morphDiagram, appleEase } from "../utils/diagramMorph";
import type { DiagramGeometry } from "../utils/diagramMorph";
import SettingsModal from "../components/SettingsModal";
import { useTheme } from "../context/ThemeContext";
import type { ToolMode } from "../components/Toolbar";
import { useDiagram } from "../context/DiagramContext";
import { saveDiagramFile } from "../utils/diagramFile";

const PTS_PER_INCH = 72;
const UNIT_TO_INCHES: Record<string, number> = { in: 1, mm: 1 / 25.4, cm: 1 / 2.54 };

type CursorStyle = "default" | "grabbing" | "zoom-in" | "zoom-out";

const CONTAINER_TYPES = new Set(["group", "partition"]);
const GROUP_DASH_PATTERN = "10 10";
const GROUP_STROKE_COLOR = "#a9c7e8";

// Canvas tones per theme; the export surround dims so the white export
// sheet previews the actual (always light) exported artifact
const CANVAS_BG = { dark: "#0f131a", light: "#ffffff" } as const;
const EXPORT_BG = { dark: "#1a2029", light: "#e5e7eb" } as const;

// Maps each mdo-n2 type color (tuned for a white sheet) to a lighter tint of
// the same hue that stays legible on the dark canvas.
const DARK_TYPE_TINTS: Record<string, string> = {
  "#00274c": "#a9c7e8", // explicit / group (navy)
  "#2f65a7": "#8fb8e6", // implicit (blue)
  "#702082": "#d7a6e6", // driver (purple)
  "#575294": "#aba6e0", // solver (periwinkle)
  "#9a3324": "#e6a092", // datablock (rust)
  "#00b2a9": "#5fd6ce", // partition (teal)
};

function normalizeColor(c: string | null | undefined): string | null {
  if (!c) return null;
  const m = c.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (m) return "#" + [1, 2, 3].map((i) => Number(m[i]).toString(16).padStart(2, "0")).join("");
  return c.toLowerCase();
}

const DARK_LABEL = "#e8ecf0";
// mdo-n2's near-black process color is invisible on the dark canvas. Use a
// medium grey that reads against the background yet stays clearly distinct from
// the data-coupling lines.
const PROCESS_DARK_COLOR = "#eef1f5";
// mdo-n2's default coupling-line grey (#d1d3d4) is a touch bright on the dark
// canvas; nudge it darker while keeping it clearly lighter than the process grey.
const CONNECTION_DEFAULT_COLOR = "#d1d3d4";
const CONNECTION_DARK_COLOR = "#7c828b";

function themeConnectionLinesForDark(n2: d3.Selection<SVGGElement, unknown, null, undefined>) {
  n2.select("#connections").selectAll<SVGElement, unknown>("polyline, path, line").each(function () {
    const el = d3.select(this);
    if (normalizeColor(el.attr("stroke")) === CONNECTION_DEFAULT_COLOR) {
      el.attr("stroke", CONNECTION_DARK_COLOR);
    }
  });
}

function themeProcessLinesForDark(n2: d3.Selection<SVGGElement, unknown, null, undefined>) {
  const recolorStroke = (node: SVGElement & { style: CSSStyleDeclaration }) => {
    const el = d3.select(node);
    if (node.style.stroke && node.style.stroke !== "none") node.style.stroke = PROCESS_DARK_COLOR;
    if (el.attr("stroke") && el.attr("stroke") !== "none") el.attr("stroke", PROCESS_DARK_COLOR);
  };
  const recolorFill = (node: SVGElement & { style: CSSStyleDeclaration }) => {
    const el = d3.select(node);
    if (node.style.fill && node.style.fill !== "none") node.style.fill = PROCESS_DARK_COLOR;
    if (el.attr("fill") && el.attr("fill") !== "none") el.attr("fill", PROCESS_DARK_COLOR);
  };
  // Process line segments
  n2.select("#processes").selectAll<SVGElement, unknown>("path, line, polyline").each(function () {
    recolorStroke(this as SVGElement & { style: CSSStyleDeclaration });
  });
  // The arrowhead marker is a filled path in <defs>, outside #processes
  n2.select("defs").select("#process-arrow").selectAll<SVGElement, unknown>("path").each(function () {
    recolorFill(this as SVGElement & { style: CSSStyleDeclaration });
  });
}

function lightenElementColors(n2: d3.Selection<SVGGElement, unknown, null, undefined>) {
  n2.selectAll<SVGTextElement, unknown>("text").each(function () {
    if (this.closest("#processes")) return;
    const current = normalizeColor(this.style.fill || d3.select(this).attr("fill"));
    // Only recolor the dark, white-background type colors; leave anything
    // already light (e.g. connection variable labels) untouched.
    if (current && DARK_TYPE_TINTS[current]) {
      d3.select(this).style("fill", DARK_LABEL).attr("fill", DARK_LABEL);
    }
  });
  n2.selectAll<SVGGraphicsElement, unknown>("rect, path, line, polyline, polygon, ellipse, circle").each(function () {
    if (this.closest("#processes")) return;
    const el = d3.select(this);
    const stroke = this.style.stroke || el.attr("stroke");
    const tint = DARK_TYPE_TINTS[normalizeColor(stroke) ?? ""];
    if (tint) {
      if (this.style.stroke) this.style.stroke = tint;
      else el.attr("stroke", tint);
    }
  });
}

/** Make group boundaries visually distinct from the elements they contain. */
function dashGroupBoundaries(n2: d3.Selection<SVGGElement, unknown, null, undefined>, data: N2Data) {
  const groupIds = new Set(
    walkElements(data.disciplines)
      .filter(({ el }) => el.type === "group")
      .map(({ el }) => el.id),
  );

  n2.selectAll<SVGRectElement, unknown>("g.element-group > rect[id]").each(function () {
    if (groupIds.has(this.id)) {
      d3.select(this)
        .style("stroke", GROUP_STROKE_COLOR)
        .style("stroke-dasharray", GROUP_DASH_PATTERN);
    }
  });
}

const GROUP_TAB_INSET = 12; // clears the boundary's rounded corner
const GROUP_TAB_GAP = 4; // space between the label and the boundary line
const GROUP_TAB_PAD = 6; // invisible hit padding around the label for dragging
const GROUP_TAB_FONT_SIZE = 12;

/**
 * Where a group name label docks for each boundary slot: a local frame whose
 * origin is the label's left end and whose +x is the reading direction. `dir`
 * is which side of the boundary line the label sits on (-1 above, +1 below).
 */
function groupTabPlacement(
  rect: { x: number; y: number; width: number; height: number },
  anchor: GroupTabAnchor,
  labelWidth: number,
): { transform: string; dir: 1 | -1 } {
  const { x, y, width: w, height: h } = rect;
  switch (anchor) {
    case "top-left":
      return { transform: `translate(${x + GROUP_TAB_INSET}, ${y})`, dir: -1 };
    case "top-right":
      return { transform: `translate(${x + w - GROUP_TAB_INSET - labelWidth}, ${y})`, dir: -1 };
    case "bottom-left":
      return { transform: `translate(${x + GROUP_TAB_INSET}, ${y + h})`, dir: 1 };
    case "bottom-right":
      return { transform: `translate(${x + w - GROUP_TAB_INSET - labelWidth}, ${y + h})`, dir: 1 };
    // Side labels rotate with the boundary, reading along the edge
    case "left":
      return { transform: `translate(${x}, ${y + h / 2 + labelWidth / 2}) rotate(-90)`, dir: -1 };
    case "right":
      return { transform: `translate(${x + w}, ${y + h / 2 - labelWidth / 2}) rotate(90)`, dir: -1 };
  }
}

/** The slot whose dock point is closest to a dragged pointer. */
function nearestTabSlot(rect: { x: number; y: number; width: number; height: number }, px: number, py: number): GroupTabAnchor {
  const { x, y, width: w, height: h } = rect;
  const docks: [GroupTabAnchor, number, number][] = [
    ["top-left", x + w * 0.25, y],
    ["top-right", x + w * 0.75, y],
    ["bottom-left", x + w * 0.25, y + h],
    ["bottom-right", x + w * 0.75, y + h],
    ["left", x, y + h / 2],
    ["right", x + w, y + h / 2],
  ];
  let best: GroupTabAnchor = docks[0][0];
  let bestDist = Infinity;
  for (const [slot, dx, dy] of docks) {
    const dist = (dx - px) ** 2 + (dy - py) ** 2;
    if (dist < bestDist) {
      bestDist = dist;
      best = slot;
    }
  }
  return best;
}

/**
 * Appends one group name label docked to the given boundary slot: an italic
 * caption in the group-line color, sitting just outside the edge. The outer
 * group is what morph transitions translate; the inner group carries the slot
 * placement, and a transparent padded rect gives it a comfortable drag target.
 */
function appendGroupTab(
  n2: d3.Selection<SVGGElement, unknown, null, undefined>,
  cls: string,
  id: string,
  name: string,
  rect: { x: number; y: number; width: number; height: number },
  anchor: GroupTabAnchor,
  color: string,
) {
  const g = n2.append("g").attr("class", cls).attr("data-group-id", id).attr("data-anchor", anchor).attr("pointer-events", "none");
  const inner = g.append("g");
  const label = inner
    .append("text")
    .attr("text-anchor", "start")
    .style("font-family", "Arial")
    .style("font-size", `${GROUP_TAB_FONT_SIZE}px`)
    .style("font-style", "italic")
    .style("fill", color)
    .text(name);

  // Fit the label to its edge, truncating on short ones (measurement is
  // unavailable in jsdom, where the character estimate keeps sizes stable)
  const node = label.node();
  const measure = () =>
    node && typeof node.getComputedTextLength === "function"
      ? node.getComputedTextLength()
      : label.text().length * GROUP_TAB_FONT_SIZE * 0.55;
  const sideways = anchor === "left" || anchor === "right";
  const edgeLength = sideways ? rect.height : rect.width;
  const maxWidth = Math.max(40, edgeLength - GROUP_TAB_INSET * 2);
  let textWidth = measure();
  let short = name;
  while (short.length > 1 && textWidth > maxWidth) {
    short = short.slice(0, -1);
    label.text(`${short}…`);
    textWidth = measure();
  }

  const { transform, dir } = groupTabPlacement(rect, anchor, textWidth);
  inner.attr("transform", transform);
  // dir -1: label above the line (baseline just above it); dir +1: below it
  label.attr("x", 0).attr("y", dir < 0 ? -GROUP_TAB_GAP : GROUP_TAB_GAP).attr("dominant-baseline", dir < 0 ? "auto" : "hanging");

  const hitTop = dir < 0 ? -(GROUP_TAB_GAP + GROUP_TAB_FONT_SIZE + GROUP_TAB_PAD) : -GROUP_TAB_PAD;
  inner
    .insert("rect", "text")
    .attr("x", -GROUP_TAB_PAD)
    .attr("y", hitTop)
    .attr("width", textWidth + GROUP_TAB_PAD * 2)
    .attr("height", GROUP_TAB_GAP + GROUP_TAB_FONT_SIZE + GROUP_TAB_PAD * 2)
    .style("fill", "transparent");
  return g;
}

/** The final rendered stroke of a boundary rect, so a label matches its line. */
function boundaryStroke(n2: d3.Selection<SVGGElement, unknown, null, undefined>, id: string): string {
  const rect = n2.select<SVGRectElement>(`g.element-group > rect#${CSS.escape(id)}`).node();
  return rect?.style.stroke || GROUP_STROKE_COLOR;
}

/** Nearest ancestor of `id` with a box in `elements` — where ghosts shrink to. */
function nearestVisibleAncestor(
  id: string,
  parents: Map<string, string | null>,
  elements: Map<string, { x: number; y: number; width: number; height: number }>,
) {
  let p = parents.get(id) ?? null;
  while (p) {
    const rect = elements.get(p);
    if (rect) return rect;
    p = parents.get(p) ?? null;
  }
  return null;
}

interface GroupTabMorph {
  prev: DiagramGeometry;
  next: DiagramGeometry;
  duration: number;
}

/**
 * Name tabs on expanded group boundaries. A collapsed group carries its name
 * in the cell itself, so its tab ceases to exist. Across a layout morph:
 * surviving tabs glide with their boundary, fresh tabs fade in behind the
 * layout motion, and vanished tabs shrink toward the collapsed cell as
 * fading ghosts — mirroring morphDiagram's choreography.
 */
function drawGroupTabs(
  n2: d3.Selection<SVGGElement, unknown, null, undefined>,
  data: N2Data,
  morph?: GroupTabMorph,
) {
  n2.selectAll(".group-name-tab").remove();

  const visible = walkVisibleElements(data.disciplines).filter(
    ({ el }) => CONTAINER_TYPES.has(el.type) && !isCollapsedContainer(el),
  );

  for (const { el } of visible) {
    const anchor = (el as N2ElementWithTab).tabAnchor ?? "top-left";
    const tab = appendGroupTab(n2, "group-name-tab", el.id, el.name, el, anchor, boundaryStroke(n2, el.id));
    if (!morph) continue;
    const prevRect = morph.prev.elements.get(el.id);
    const hadTab = prevRect && !morph.prev.visuals.get(el.id)?.label;
    if (hadTab) {
      // Boundary moved: keep the tab glued to it through the morph
      const dx = prevRect.x - el.x;
      const dy = prevRect.y - el.y;
      if (dx || dy) {
        tab.attr("transform", `translate(${dx}, ${dy})`);
        tab.transition().duration(morph.duration).ease(appleEase).attr("transform", "translate(0, 0)");
      }
    } else {
      // Newly expanded or newly revealed: fade in behind the layout motion
      tab.style("opacity", 0);
      tab
        .transition()
        .delay(morph.duration * 0.3)
        .duration(morph.duration * 0.55)
        .ease(appleEase)
        .style("opacity", 1);
    }
  }

  if (!morph) return;

  // Ghost tabs for containers that just lost theirs (collapsed or hidden away)
  const live = new Set(visible.map(({ el }) => el.id));
  const groupInfo = new Map(
    walkElements(data.disciplines)
      .filter(({ el }) => CONTAINER_TYPES.has(el.type))
      .map(({ el }) => [el.id, { name: el.name, anchor: (el as N2ElementWithTab).tabAnchor ?? "top-left" }] as const),
  );
  for (const [id, prevRect] of morph.prev.elements) {
    const info = groupInfo.get(id);
    if (info === undefined || live.has(id)) continue;
    const prevVisual = morph.prev.visuals.get(id);
    if (prevVisual?.label) continue; // was collapsed: had no tab
    const ghost = appendGroupTab(n2, "group-tab-ghost", id, info.name, prevRect, info.anchor, prevVisual?.stroke ?? GROUP_STROKE_COLOR);
    const target = morph.next.elements.get(id) ?? nearestVisibleAncestor(id, morph.prev.parents, morph.next.elements);
    ghost
      .transition()
      .duration(morph.duration * 0.6)
      .ease(appleEase)
      .attr("transform", target ? `translate(${target.x - prevRect.x}, ${target.y - prevRect.y})` : "translate(0, 0)")
      .style("opacity", 0)
      .remove();
  }
}

function walkElements(elems: N2Element[], parentId: string | null = null): { el: N2Element; parentId: string | null }[] {
  const out: { el: N2Element; parentId: string | null }[] = [];
  for (const el of elems) {
    out.push({ el, parentId });
    out.push(...walkElements(el.children, el.id));
  }
  return out;
}

/**
 * Hover-reveal behavior for on-canvas corner buttons: grow-in on a fresh
 * appearance, fade-out on leave. `inner` must be the centered child group.
 */
function makeHoverReveal(
  group: d3.Selection<SVGGElement, unknown, null, undefined>,
  inner: d3.Selection<SVGGElement, unknown, null, undefined>,
  size: number,
) {
  let visible = false;
  let hiding = false;
  const base = `translate(${size / 2}, ${size / 2})`;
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

/** Like walkElements, but skips the hidden descendants of collapsed containers. */
function walkVisibleElements(elems: N2Element[], parentId: string | null = null): { el: N2Element; parentId: string | null }[] {
  const out: { el: N2Element; parentId: string | null }[] = [];
  for (const el of elems) {
    out.push({ el, parentId });
    if (!isCollapsedContainer(el)) out.push(...walkVisibleElements(el.children, el.id));
  }
  return out;
}

export default function N2Diagram() {
  const navigate = useNavigate();
  const svgRef = useRef<SVGSVGElement>(null);
  const zoomBehaviorRef = useRef<d3.ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const [cursor, setCursor] = useState<CursorStyle>("default");
  const [zoomLevel, setZoomLevel] = useState(1);
  const [toolMode, setToolMode] = useState<ToolMode>("pan");
  const toolModeRef = useRef<ToolMode>(toolMode);
  const [insertIndex, setInsertIndex] = useState<number | null>(null);
  const [insertParentId, setInsertParentId] = useState<string | null>(null);
  const [menuAnchor, setMenuAnchor] = useState<{ x: number; y: number } | null>(null);
  const [selectedTemplate, setSelectedTemplate] = useState<N2Template | null>(null);
  const n2GroupRef = useRef<d3.Selection<SVGGElement, unknown, null, undefined> | null>(null);
  const dataRef = useRef<N2Data>(new N2Data());
  const [editingElement, setEditingElement] = useState<{ id: string; values: ElementValues } | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [pendingDelete, setPendingDelete] = useState<{ id: string; name: string; count: number; x: number; y: number } | null>(null);
  const selectedIdsRef = useRef(selectedIds);
  selectedIdsRef.current = selectedIds;
  const [connCell, setConnCell] = useState<{ sourceId: string; targetId: string; x: number; y: number } | null>(null);
  const [driverPanel, setDriverPanel] = useState<{ driverId: string; x: number; y: number } | null>(null);
  const [hoverConn, setHoverConn] = useState<{ x: number; y: number; sourceId: string; targetId: string; conns: { outputName: string; inputName: string }[] } | null>(null);
  const [pinnedConns, setPinnedConns] = useState<{ sourceId: string; targetId: string; dx?: number; dy?: number }[]>([]);
  const [editingProcess, setEditingProcess] = useState<ProcessValues | null>(null);
  const [draftSteps, setDraftSteps] = useState<string[]>([]);
  const [draftArrow, setDraftArrow] = useState(true);
  const draftStepsRef = useRef(draftSteps);
  draftStepsRef.current = draftSteps;
  const [exportFrame, setExportFrame] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [figureWidth, setFigureWidth] = useState(6.5);
  const [figureHeight, setFigureHeight] = useState(4.5);
  const [figureUnit, setFigureUnit] = useState<"in" | "mm" | "cm">("in");
  const [exportFormat, setExportFormat] = useState<ExportFormat>("svg");
  const [diagramScale, setDiagramScale] = useState(1);
  const [exportFontPt, setExportFontPt] = useState(14);
  const originalStyleRef = useRef<{ saved: boolean; style: N2StyleInput | undefined }>({ saved: false, style: undefined });
  const { n2Data, filePath, setFilePath, dirty, markSaved, addElement, removeElementById, updateElementById, moveElement, wrapInContainer, unwrapContainer, toggleCollapsed, setGroupTabAnchor, views, addView, renameView, updateView, removeView, applyViewCollapse, addConnectionAutoVars, removeConnection, addProcess, removeProcess, updateProcess, unlinkElement, undo, redo, canUndo, canRedo } = useDiagram();
  const { theme } = useTheme();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const undoRef = useRef(undo);
  undoRef.current = undo;
  const redoRef = useRef(redo);
  redoRef.current = redo;

  useEffect(() => {
    toolModeRef.current = toolMode;
    if (toolMode !== "select") setSelectedIds([]);
  }, [toolMode]);

  // Drop selected elements that were hidden (collapse) or removed
  useEffect(() => {
    if (!n2Data || selectedIds.length === 0) return;
    const vis = buildVisibilityMap(n2Data.disciplines);
    const visible = selectedIds.filter((id) => vis.get(id) === id);
    if (visible.length !== selectedIds.length) setSelectedIds(visible);
  }, [n2Data, selectedIds]);

  const handleSave = async (saveAs = false) => {
    if (!n2Data) return;
    try {
      const path = await saveDiagramFile(n2Data, saveAs ? null : filePath);
      if (path) {
        setFilePath(path);
        markSaved();
      }
    } catch (err) {
      alert(`Failed to save: ${(err as Error).message ?? err}`);
    }
  };
  const handleSaveRef = useRef(handleSave);
  handleSaveRef.current = handleSave;

  const handleHome = () => {
    if (dirty && !window.confirm("You have unsaved changes. Leave anyway?")) return;
    navigate("/");
  };
  const handleHomeRef = useRef(handleHome);
  handleHomeRef.current = handleHome;

  // A view whose collapse state differs triggers a full redraw; the camera
  // transition is deferred through this ref and played after the redraw.
  const pendingViewTransformRef = useRef<d3.ZoomTransform | null>(null);
  // Layout morph across the next redraw: snapshot of the previous geometry
  // plus the requested duration (set by collapse toggles and view loads).
  const lastGeometryRef = useRef<DiagramGeometry | null>(null);
  const morphDurationRef = useRef<number | null>(null);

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
      pendingViewTransformRef.current = target;
    } else if (svgRef.current && zoomBehaviorRef.current) {
      const svgSelection = d3.select(svgRef.current);
      svgSelection.interrupt();
      svgSelection.transition().duration(700).ease(appleEase).call(zoomBehaviorRef.current.transform, target);
    }
  };
  const applySavedViewRef = useRef(applySavedView);
  applySavedViewRef.current = applySavedView;
  const viewsRef = useRef(views);
  viewsRef.current = views;

  const wrapSelection = (type: "group" | "partition") => {
    const ids = selectedIdsRef.current;
    if (ids.length === 0 || !n2Data) return;
    const entries = walkElements(n2Data.disciplines);
    if (entries.filter(({ el }) => ids.includes(el.id)).length === 0) return;
    const existingIds = entries.map(({ el }) => el.id);
    let n = 1;
    while (existingIds.includes(`${type}_${n}`)) n++;
    wrapInContainer(ids, type, `${type === "group" ? "Group" : "Partition"} ${n}`, `${type}_${n}`);
    setSelectedIds([]);
  };
  const wrapSelectionRef = useRef(wrapSelection);
  wrapSelectionRef.current = wrapSelection;

  // Keyboard shortcuts for tool modes and zoom
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        handleSaveRef.current(e.shiftKey);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        // Mid-draft, Cmd+Z takes back the last clicked step, not a diagram edit
        if (!e.shiftKey && toolModeRef.current === "processes" && draftStepsRef.current.length > 0) {
          setDraftSteps((s) => s.slice(0, -1));
          return;
        }
        if (e.shiftKey) redoRef.current();
        else undoRef.current();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "g") {
        e.preventDefault();
        if (toolModeRef.current === "select") wrapSelectionRef.current(e.shiftKey ? "partition" : "group");
        return;
      }
      // Don't let modifier combos (e.g. Cmd+C) trigger single-key tool shortcuts
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "Escape" && toolModeRef.current === "select" && selectedIdsRef.current.length > 0) {
        setSelectedIds([]);
        return;
      }
      if (e.key === "Escape" && toolModeRef.current === "export") {
        setToolMode("pan");
        return;
      }
      // Digits jump to the Nth saved view (view manipulation → pan mode only)
      if (toolModeRef.current === "pan" && /^[1-9]$/.test(e.key)) {
        const view = viewsRef.current[Number(e.key) - 1];
        if (view) {
          e.preventDefault();
          applySavedViewRef.current(view);
          return;
        }
      }
      if (e.key === "a") setToolMode("select");
      if (e.key === "v") setToolMode("pan");
      if (e.key === "c") setToolMode("connections");
      if (e.key === "x") setToolMode("processes");
      if (e.key === "e") setToolMode("export");
      if (e.key === "t") navigate("/types");
      if (e.shiftKey && (e.key === "+" || e.key === "=")) {
        e.preventDefault();
        const svg = svgRef.current;
        const zb = zoomBehaviorRef.current;
        if (svg && zb) d3.select(svg).call(zb.scaleBy, 1.2);
      }
      if (e.shiftKey && (e.key === "-" || e.key === "_")) {
        e.preventDefault();
        const svg = svgRef.current;
        const zb = zoomBehaviorRef.current;
        if (svg && zb) d3.select(svg).call(zb.scaleBy, 1 / 1.2);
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
      .attr("fill", CANVAS_BG[theme]);

    // Group that receives pan/zoom transform
    const n2 = svgSelection.append("g").attr("id", "n2");

    // Render diagram into the group
    const data = n2Data ?? new N2Data();
    data.annotate = true;
    data.isDarkMode = theme === "dark";
    data.createDiagram(0, 0, n2);
    dashGroupBoundaries(n2, data);

    // mdo-n2's default process lines (and their arrowheads) are near-black, so
    // they vanish on the dark canvas. Recolor them to a warm amber distinct
    // from the grey data-coupling lines.
    if (theme === "dark") {
      themeProcessLinesForDark(n2);
      themeConnectionLinesForDark(n2);
    }

    // mdo-n2 colors element labels and outlines with type colors tuned for a
    // white background; on the dark canvas they are near-invisible. Lift each
    // to a legible tint that keeps the type's hue.
    if (theme === "dark") {
      lightenElementColors(n2);
    }

    // Morph the fresh render from the previous layout when a collapse toggle
    // or view load asked for it (theme changes and edits redraw instantly)
    const nextGeometry = captureGeometry(data, n2);
    const morphMs = morphDurationRef.current;
    morphDurationRef.current = null;
    if (morphMs && lastGeometryRef.current) {
      morphDiagram(n2, lastGeometryRef.current, nextGeometry, morphMs);
      drawGroupTabs(n2, data, { prev: lastGeometryRef.current, next: nextGeometry, duration: morphMs });
    } else {
      drawGroupTabs(n2, data);
    }
    lastGeometryRef.current = nextGeometry;

    // Store refs for the add-button effect
    n2GroupRef.current = n2;
    dataRef.current = data;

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
        setZoomLevel(event.transform.k);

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

    // Restore previous transform or center the diagram on first render
    if (existingTransform) {
      n2.attr("transform", existingTransform.toString());
      (svg as unknown as { __zoom: d3.ZoomTransform }).__zoom = existingTransform;
    } else {
      const n2Node = n2.node() as SVGGElement;
      if (typeof n2Node.getBBox === "function") {
        const bbox = n2Node.getBBox();
        const svgWidth = svg.clientWidth;
        const svgHeight = svg.clientHeight;
        const centerTransform = d3.zoomIdentity.translate(
          (svgWidth - bbox.width) / 2 - bbox.x,
          (svgHeight - bbox.height) / 2 - bbox.y,
        );
        n2.attr("transform", centerTransform.toString());
        (svg as unknown as { __zoom: d3.ZoomTransform }).__zoom = centerTransform;
      }
    }

    // A saved view was applied with a collapse change: the redraw has landed,
    // now glide the camera to the view's transform
    const pendingView = pendingViewTransformRef.current;
    if (pendingView) {
      pendingViewTransformRef.current = null;
      svgSelection.transition().duration(700).ease(appleEase).call(zoomBehavior.transform, pendingView);
    }

    // Remove d3.zoom's built-in wheel handler so we can fully control it
    svgSelection.on("wheel.zoom", null);

    // Custom wheel handler:
    //   pinch / Cmd+scroll / Ctrl+scroll → zoom toward pointer
    //   regular scroll → pan
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();

      if (event.ctrlKey || event.metaKey) {
        // Zoom — use d3-zoom's delta formula for consistent feel
        const delta =
          -event.deltaY *
          (event.deltaMode === 1 ? 0.05 : event.deltaMode ? 1 : 0.004);
        const factor = Math.pow(2, delta);
        const point = d3.pointer(event, svg);
        svgSelection.call(zoomBehavior.scaleBy, factor, point);
      } else {
        // Pan
        const t = d3.zoomTransform(svg);
        const newTransform = d3.zoomIdentity
          .translate(t.x - event.deltaX, t.y - event.deltaY)
          .scale(t.k);
        svgSelection.call(zoomBehavior.transform, newTransform);
      }
    };

    svg.addEventListener("wheel", handleWheel, { passive: false });

    return () => {
      svg.removeEventListener("wheel", handleWheel);
    };
  }, [n2Data, theme]);

  // Update SVG background rect when switching to/from export mode
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const bgRect = d3.select(svg).select<SVGRectElement>(":scope > rect");
    if (!bgRect.empty()) {
      bgRect.attr("fill", toolMode === "export" ? EXPORT_BG[theme] : CANVAS_BG[theme]);
    }
  }, [toolMode, theme]);

  // Add/remove "+" buttons when tool mode changes (without re-rendering the diagram)
  useEffect(() => {
    const n2 = n2GroupRef.current;
    if (!n2) return;

    n2.selectAll(".add-element-btn").remove();
    n2.selectAll(".add-target-outline").remove();
    n2.selectAll(".delete-element-btn").remove();
    n2.selectAll(".edit-click-handle").remove();
    n2.selectAll(".select-highlight").remove();
    if (svgRef.current) d3.select(svgRef.current).on("mousemove.addgap", null);

    if (toolMode !== "select") return;

    const data = dataRef.current;
    const elems = data.disciplines;
    const btnSize = 18;

    // Click-to-edit handles go in first so add/delete buttons stay clickable on
    // top of them; containers before their children so children stay clickable too
    const allElems = walkVisibleElements(data.disciplines);
    for (const { el: elem, parentId } of allElems) {
      n2.append("rect")
        .attr("class", "edit-click-handle")
        .attr("x", elem.x)
        .attr("y", elem.y)
        .attr("width", elem.width)
        .attr("height", elem.height)
        .attr("fill", "transparent")
        .style("cursor", "pointer")
        .on("click", (event: MouseEvent) => {
          event.stopPropagation();
          // Cmd/Ctrl+click builds a multi-selection for wrapping in a group/partition
          if (event.metaKey || event.ctrlKey) {
            setSelectedIds((s) => (s.includes(elem.id) ? s.filter((i) => i !== elem.id) : [...s, elem.id]));
            return;
          }
          setEditingElement({
            id: elem.id,
            values: { name: elem.name, id: elem.id, type: elem.type, inputs: [...elem.inputs], outputs: [...elem.outputs], templateId: elem.templateId, parentId },
          });
        });
    }

    // Selection highlights sit above the handles but don't intercept clicks
    for (const { el: elem } of allElems) {
      if (!selectedIds.includes(elem.id)) continue;
      n2.append("rect")
        .attr("class", "select-highlight")
        .attr("x", elem.x)
        .attr("y", elem.y)
        .attr("width", elem.width)
        .attr("height", elem.height)
        .attr("rx", elem.radius)
        .attr("fill", "rgba(0,178,169,0.08)")
        .attr("stroke", "#00b2a9")
        .attr("stroke-width", 2)
        .attr("pointer-events", "none");
    }

    // Insertion points live on the top-level diagonal only; placing an element
    // inside a group is an explicit choice via the modal's "Place inside".
    // The one exception: empty containers get a center "+" so they aren't dead ends.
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

    // A single "+" affordance snaps to the nearest insertion point as the
    // cursor moves, instead of cluttering the diagonal with one button per gap
    const targetOutline = n2
      .append("rect")
      .attr("class", "add-target-outline")
      .attr("fill", "none")
      .attr("stroke", "#00b2a9")
      .attr("stroke-width", 1.5)
      .attr("stroke-dasharray", "4 3")
      .attr("pointer-events", "none")
      .style("display", "none");

    const addBtn = n2
      .append("g")
      .attr("class", "add-element-btn")
      .style("cursor", "pointer")
      .style("display", "none");

    // Inner group carries the grow-in animation so the outer group's
    // translate (repositioning while visible) stays instant
    const addBtnInner = addBtn.append("g");

    addBtnInner
      .append("circle")
      .attr("r", btnSize / 2)
      .attr("fill", "#00b2a9")
      .attr("stroke", "#ffffff")
      .attr("stroke-width", 1.5);

    addBtnInner
      .append("line")
      .attr("x1", 0)
      .attr("y1", -btnSize * 0.25)
      .attr("x2", 0)
      .attr("y2", btnSize * 0.25)
      .attr("stroke", "#ffffff")
      .attr("stroke-width", 1.5)
      .attr("stroke-linecap", "round");

    addBtnInner
      .append("line")
      .attr("x1", -btnSize * 0.25)
      .attr("y1", 0)
      .attr("x2", btnSize * 0.25)
      .attr("y2", 0)
      .attr("stroke", "#ffffff")
      .attr("stroke-width", 1.5)
      .attr("stroke-linecap", "round");

    addBtn
      .on("mouseenter", function () {
        d3.select(this).select("circle").attr("fill", "#2cc8c0");
      })
      .on("mouseleave", function () {
        d3.select(this).select("circle").attr("fill", "#00b2a9");
      });

    let activeGap = gaps[0];
    let addVisible = false;
    const showAt = (gap: (typeof gaps)[number]) => {
      // Re-play the grow-in whenever the button appears OR jumps to a new gap,
      // so every materialization reads as the button growing from its center
      const grow = !addVisible || activeGap !== gap;
      activeGap = gap;
      addBtn.attr("transform", `translate(${gap.x}, ${gap.y})`).style("display", null);
      if (grow) {
        addVisible = true;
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
          .attr("x", target.el.x)
          .attr("y", target.el.y)
          .attr("width", target.el.width)
          .attr("height", target.el.height)
          .attr("rx", target.el.radius)
          .style("display", null);
      } else {
        targetOutline.style("display", "none");
      }
    };

    addBtn.on("click", (event: MouseEvent) => {
      event.stopPropagation();
      setInsertIndex(activeGap.index);
      setInsertParentId(activeGap.parentId);
      setMenuAnchor({ x: event.clientX, y: event.clientY });
    });

    // Corner-button reveal (delete, collapse toggle) is driven by the same
    // svg-level mousemove as the "+" (not per-rect mouseenter, which
    // overlapping SVG nodes can steal/delay). All buttons of the innermost
    // hovered element show together; each has its own off-corner hit circle.
    const delSize = 14;
    const delControls: { id: string; x: number; y: number; w: number; h: number; onButton: (px: number, py: number) => boolean; show: () => void; hide: () => void }[] = [];

    if (elems.length === 0) {
      showAt(gaps[0]);
    } else if (svgRef.current) {
      d3.select(svgRef.current).on("mousemove.addgap", (event: MouseEvent) => {
        const node = n2.node();
        if (!node || !svgRef.current) return;
        const [px, py] = d3.pointer(event, node);
        const k = d3.zoomTransform(svgRef.current).k;

        // Innermost element under the pointer gets its corner buttons; the
        // buttons sit half outside the element, so include their hit circles
        let hoveredId: string | null = null;
        for (const c of delControls) {
          const onElement = px >= c.x && px <= c.x + c.w && py >= c.y && py <= c.y + c.h;
          if (onElement || c.onButton(px, py)) hoveredId = c.id;
        }
        for (const c of delControls) {
          if (hoveredId !== null && c.id === hoveredId) c.show();
          else c.hide();
        }

        let best = gaps[0];
        let bestD = Infinity;
        for (const g of gaps) {
          const d = Math.hypot(g.x - px, g.y - py);
          if (d < bestD) {
            bestD = d;
            best = g;
          }
        }
        // Over an element the "+" only appears right at a corner, so it doesn't
        // pop up while the user is focused on the element itself
        const limit = hoveredId !== null ? 28 : 60;
        if (bestD * k < limit) {
          showAt(best);
        } else {
          addVisible = false;
          addBtn.style("display", "none");
          targetOutline.style("display", "none");
        }
      });
    }
    // Delete buttons cover every element, nested ones included; they stay
    // hidden until the element (or the button itself) is hovered
    for (const { el: elem } of allElems) {
      const delGroup = n2
        .append("g")
        .attr("class", "delete-element-btn")
        .attr("transform", `translate(${elem.x + elem.width - delSize / 2}, ${elem.y - delSize / 2})`)
        .style("cursor", "pointer")
        .style("opacity", 0)
        .style("pointer-events", "none");

      // Inner group is drawn around the origin so the grow-in scales from the
      // button's center; the outer group's translate puts it on the corner
      const delInner = delGroup.append("g").attr("transform", `translate(${delSize / 2}, ${delSize / 2})`);

      delInner
        .append("circle")
        .attr("r", delSize / 2)
        .attr("fill", "#fecaca")
        .attr("stroke", "#f87171")
        .attr("stroke-width", 1);

      // X mark
      const arm = delSize / 2 - delSize * 0.3;
      delInner
        .append("line")
        .attr("x1", -arm)
        .attr("y1", -arm)
        .attr("x2", arm)
        .attr("y2", arm)
        .attr("stroke", "#dc2626")
        .attr("stroke-width", 1.5)
        .attr("stroke-linecap", "round");

      delInner
        .append("line")
        .attr("x1", arm)
        .attr("y1", -arm)
        .attr("x2", -arm)
        .attr("y2", arm)
        .attr("stroke", "#dc2626")
        .attr("stroke-width", 1.5)
        .attr("stroke-linecap", "round");

      delGroup
        .on("mouseenter", function () {
          d3.select(this).select("circle").attr("fill", "#fca5a5");
        })
        .on("mouseleave", function () {
          d3.select(this).select("circle").attr("fill", "#fecaca");
        });

      const delReveal = makeHoverReveal(delGroup, delInner, delSize);
      delControls.push({
        id: elem.id,
        x: elem.x,
        y: elem.y,
        w: elem.width,
        h: elem.height,
        onButton: (px, py) => Math.hypot(px - (elem.x + elem.width), py - elem.y) <= delSize,
        show: delReveal.show,
        hide: delReveal.hide,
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
  }, [toolMode, n2Data, removeElementById, selectedIds, theme]);

  // Connections mode: every off-diagonal cell is a click target.
  // Click an empty cell to connect source (row) → target (column); when the
  // variable pair is unambiguous the connection is created instantly,
  // otherwise (and for existing couplings) a popover opens on the cell.
  useEffect(() => {
    const n2 = n2GroupRef.current;
    if (!n2) return;

    n2.selectAll(".connection-cell").remove();
    n2.selectAll(".connection-preview").remove();
    n2.selectAll(".driver-connect-target").remove();

    if (toolMode !== "connections") return;

    const data = dataRef.current;
    // Containers don't carry I/O — the connection matrix is built from visible
    // leaf elements. Members of a collapsed group must be expanded to edit.
    const elems = walkVisibleElements(data.disciplines)
      .map(({ el }) => el)
      .filter((el) => !CONTAINER_TYPES.has(el.type));

    // Driver/solver couplings aren't output→input pairs, so their cells don't
    // belong in the pair matrix — click the driver itself to pick, by
    // namespaced variable, what it drives and what feeds back into it.
    for (const el of elems) {
      if (!isDriverLike(el)) continue;
      n2.append("rect")
        .attr("class", "driver-connect-target")
        .attr("x", el.x)
        .attr("y", el.y)
        .attr("width", el.width)
        .attr("height", el.height)
        .attr("rx", el.radius)
        .attr("fill", "transparent")
        .style("cursor", "pointer")
        .on("mouseenter", function () {
          d3.select(this)
            .attr("fill", "rgba(59,130,246,0.10)")
            .attr("stroke", "#3b82f6")
            .attr("stroke-width", 1.5)
            .attr("stroke-dasharray", "4 3");
        })
        .on("mouseleave", function () {
          d3.select(this).attr("fill", "transparent").attr("stroke", null).attr("stroke-width", null).attr("stroke-dasharray", null);
        })
        .on("click", (event: MouseEvent) => {
          event.stopPropagation();
          setDriverPanel({ driverId: el.id, x: event.clientX, y: event.clientY });
        })
        .append("title")
        .text(`Edit ${el.name} couplings`);
    }

    for (let i = 0; i < elems.length; i++) {
      for (let j = 0; j < elems.length; j++) {
        if (i === j) continue;
        const src = elems[i];
        const tgt = elems[j];
        if (isDriverLike(src) || isDriverLike(tgt)) continue;
        // Cell (row i, col j): row band from source, column band from target
        const cellX = tgt.x;
        const cellY = src.y;
        const cellW = tgt.width;
        const cellH = src.height;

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
            // Trace the route this cell's connection takes (same geometry as
            // mdo-n2's computeConnectionEndpoints): exit the source's side
            // edge, elbow at the cell's column center, enter the target's
            // top/bottom edge. Existing couplings are highlighted in place;
            // empty cells preview the identical path a click would create.
            const x1 = src.x < tgt.x ? src.x + src.width : src.x;
            const y1 = src.y + src.height / 2;
            const xMid = tgt.x + tgt.width / 2;
            const y2 = src.x < tgt.x ? tgt.y : tgt.y + tgt.height;
            const lineWidth = data.style?.connection?.lineWidth ?? 10;
            const dotRadius = data.style?.couplingPoint?.radius ?? 7;

            const preview = n2.append("g").attr("class", "connection-preview").attr("pointer-events", "none");
            preview
              .append("path")
              .attr("d", `M ${x1},${y1} L ${xMid},${y1} L ${xMid},${y2}`)
              .attr("fill", "none")
              .attr("stroke", "#3b82f6")
              .attr("stroke-width", lineWidth)
              .attr("stroke-linejoin", "round")
              .attr("opacity", 0.85);
            preview
              .append("circle")
              .attr("cx", xMid)
              .attr("cy", y1)
              .attr("r", dotRadius + 1)
              .attr("fill", "#3b82f6")
              .attr("opacity", 0.9);
          })
          .on("mouseleave", () => {
            n2.selectAll(".connection-preview").remove();
          })
          .on("click", (event: MouseEvent) => {
            event.stopPropagation();
            const existing = src.conn.filter((c) => c.targetElementId === tgt.id);
            // Instant create when there's exactly one possible variable pair
            if (existing.length === 0 && src.outputs.length === 1 && tgt.inputs.length === 1) {
              addConnectionAutoVars(src.id, tgt.id, src.outputs[0], tgt.inputs[0]);
              return;
            }
            setConnCell({ sourceId: src.id, targetId: tgt.id, x: event.clientX, y: event.clientY });
          });
      }
    }
  }, [toolMode, n2Data, addConnectionAutoVars, theme]);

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
    // Walk the FULL tree — connections live on sources that may be hidden
    // inside a collapsed group; those aggregate onto the group's coupling point.
    const all = walkElements(data.disciplines).map(({ el }) => el);
    const byId = new Map(all.map((el) => [el.id, el]));
    const vis = buildVisibilityMap(data.disciplines);

    type Pair = { src: N2Element; tgt: N2Element; conns: { outputName: string; inputName: string }[] };
    const pairMap = new Map<string, Pair>();
    for (const el of all) {
      for (const c of el.conn) {
        const srcRep = vis.get(el.id) ?? el.id;
        const tgtRep = vis.get(c.targetElementId) ?? c.targetElementId;
        if (srcRep === tgtRep) continue; // fully inside one collapsed group
        const src = byId.get(srcRep);
        const tgt = byId.get(tgtRep);
        if (!src || !tgt) continue;
        if (CONTAINER_TYPES.has(src.type) && !isCollapsedContainer(src)) continue;
        if (CONTAINER_TYPES.has(tgt.type) && !isCollapsedContainer(tgt)) continue;
        const key = `${srcRep}\u0000${tgtRep}`;
        let pair = pairMap.get(key);
        if (!pair) {
          pair = { src, tgt, conns: [] };
          pairMap.set(key, pair);
        }
        if (!pair.conns.some((q) => q.outputName === c.outputName && q.inputName === c.inputName)) {
          pair.conns.push({ outputName: c.outputName, inputName: c.inputName });
        }
      }
    }
    const pairs = [...pairMap.values()];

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
        .attr("stroke", "#64748b")
        .attr("stroke-width", 1)
        .attr("stroke-dasharray", "3 3");
      n2.append("circle")
        .attr("class", "connection-inspect")
        .attr("cx", x)
        .attr("cy", y)
        .attr("r", 6)
        .attr("fill", "none")
        .attr("stroke", "#3b82f6")
        .attr("stroke-width", 1.5);
      const card = n2
        .append("g")
        .attr("class", "connection-inspect")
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
        .attr("fill", theme === "dark" ? "#11151d" : "#ffffff")
        .attr("fill-opacity", 0.95)
        .attr("stroke", theme === "dark" ? "#334155" : "#d2d9e2");
      card
        .append("text")
        .attr("x", 10)
        .attr("y", 17)
        .attr("fill", theme === "dark" ? "#e2e8f0" : "#1f2937")
        .attr("font-size", 11)
        .attr("font-weight", 600)
        .text(title);
      lines.forEach((l, i) => {
        card
          .append("text")
          .attr("x", 10)
          .attr("y", 34 + i * lineH)
          .attr("fill", theme === "dark" ? "#93c5fd" : "#1d4ed8")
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
        .attr("stroke", "#94a3b8")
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
  }, [toolMode, n2Data, pinnedConns, theme]);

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
    const btnSize = 14;
    const controls: { el: N2Element; show: () => void; hide: () => void }[] = [];

    for (const { el } of walkVisibleElements(data.disciplines)) {
      if (!CONTAINER_TYPES.has(el.type)) continue;
      const collapsed = isCollapsedContainer(el);

      // Teal chevron button half outside the container's top-right corner
      const tglGroup = n2
        .append("g")
        .attr("class", "collapse-toggle-btn")
        .attr("transform", `translate(${el.x + el.width - btnSize / 2}, ${el.y - btnSize / 2})`)
        .style("cursor", "pointer")
        .style("opacity", 0)
        .style("pointer-events", "none");

      const tglInner = tglGroup.append("g").attr("transform", `translate(${btnSize / 2}, ${btnSize / 2})`);

      tglInner
        .append("circle")
        .attr("r", btnSize / 2)
        .attr("fill", "#00b2a9")
        .attr("stroke", "#ffffff")
        .attr("stroke-width", 1);

      // Chevron points left when expanded (will fold in), right when collapsed
      tglInner
        .append("path")
        .attr("d", collapsed ? "M -1.5 -3 L 1.5 0 L -1.5 3" : "M 1.5 -3 L -1.5 0 L 1.5 3")
        .attr("fill", "none")
        .attr("stroke", "#ffffff")
        .attr("stroke-width", 1.5)
        .attr("stroke-linecap", "round")
        .attr("stroke-linejoin", "round");

      tglGroup
        .on("mouseenter", function () {
          d3.select(this).select("circle").attr("fill", "#2cc8c0");
        })
        .on("mouseleave", function () {
          d3.select(this).select("circle").attr("fill", "#00b2a9");
        });

      const reveal = makeHoverReveal(tglGroup, tglInner, btnSize);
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

        // Innermost hovered container wins (walk order: parents before children);
        // the button sits half outside the corner, so include its hit circle
        let hovered: (typeof controls)[number] | null = null;
        for (const c of controls) {
          const onElement = px >= c.el.x && px <= c.el.x + c.el.width && py >= c.el.y && py <= c.el.y + c.el.height;
          const onButton = Math.hypot(px - (c.el.x + c.el.width), py - c.el.y) <= btnSize;
          if (onElement || onButton) hovered = c;
        }
        for (const c of controls) {
          if (c === hovered) c.show();
          else c.hide();
        }
      });
    }
  }, [toolMode, n2Data, toggleCollapsed, theme]);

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
            const proc = processes[processIndex];
            setEditingProcess({
              index: processIndex,
              steps: [...proc.steps],
              arrow: proc.arrow !== false,
            });
          });
      }
      segmentOffset += segCount;
    }
  }, [toolMode, n2Data, theme]);

  // Processes mode: click elements in order to draft a new process.
  // Numbered badges and a dashed preview path show the sequence; the
  // draft bar (and Enter) commits it.
  useEffect(() => {
    if (toolMode !== "processes" && draftSteps.length > 0) setDraftSteps([]);
  }, [toolMode, draftSteps.length]);

  const commitDraft = () => {
    if (draftSteps.length < 2) return;
    addProcess(draftSteps, draftArrow);
    setDraftSteps([]);
  };
  const commitDraftRef = useRef(commitDraft);
  commitDraftRef.current = commitDraft;

  useEffect(() => {
    if (toolMode !== "processes") return;
    const handleKeyDown = (e: KeyboardEvent) => {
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
        setDraftSteps((s) => s.slice(0, -1));
      } else if (e.key === "Escape") {
        setDraftSteps([]);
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
    // Parents first so nested elements stay clickable on top
    for (const { el } of walkVisibleElements(data.disciplines)) {
      n2.append("rect")
        .attr("class", "process-step-target")
        .attr("x", el.x)
        .attr("y", el.y)
        .attr("width", el.width)
        .attr("height", el.height)
        .attr("rx", el.radius)
        .attr("fill", "transparent")
        .style("cursor", "pointer")
        .on("mouseenter", function () {
          d3.select(this).attr("fill", "rgba(59,130,246,0.10)");
        })
        .on("mouseleave", function () {
          d3.select(this).attr("fill", "transparent");
        })
        .on("click", (event: MouseEvent) => {
          event.stopPropagation();
          // The same element twice in a row is never a valid sequence
          setDraftSteps((s) => (s[s.length - 1] === el.id ? s : [...s, el.id]));
        });
    }

    // Keep element targets above process hit areas. Process paths start at an
    // element's center, so raising their wide, invisible hit areas would steal
    // clicks from nodes that already belong to a process and prevent those
    // nodes from being reused in a new process. The portions of each path
    // outside elements remain available for opening the process editor.

    if (draftSteps.length === 0) return;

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
      overlay
        .append("path")
        .attr("d", `M ${srcCx},${srcCy} L ${tgtCx},${srcCy} L ${tgtCx},${tgtEdgeY}`)
        .attr("fill", "none")
        .attr("stroke", "#3b82f6")
        .attr("stroke-width", 1.5)
        .attr("stroke-dasharray", "5 4")
        .attr("opacity", 0.7);
    }

    // Numbered badges; repeat visits to an element shift right so they stack
    const visits = new Map<string, number>();
    stepElems.forEach((el, i) => {
      const k = visits.get(el.id) ?? 0;
      visits.set(el.id, k + 1);
      const cx = el.x + 11 + k * 20;
      const cy = el.y + 11;
      overlay
        .append("circle")
        .attr("cx", cx)
        .attr("cy", cy)
        .attr("r", 9)
        .attr("fill", "#3b82f6")
        .attr("stroke", "#ffffff")
        .attr("stroke-width", 1.5);
      overlay
        .append("text")
        .attr("x", cx)
        .attr("y", cy)
        .attr("text-anchor", "middle")
        .attr("dominant-baseline", "central")
        .attr("fill", "#ffffff")
        .attr("font-size", 10)
        .attr("font-weight", 600)
        .text(i + 1);
    });
  }, [toolMode, n2Data, draftSteps, theme]);

  const handleZoomChange = (newZoom: number) => {
    const svg = svgRef.current;
    const zoomBehavior = zoomBehaviorRef.current;
    if (!svg || !zoomBehavior) return;
    setActiveViewId(null);
    const svgSelection = d3.select(svg);
    svgSelection.call(zoomBehavior.scaleTo, newZoom);
  };

  // Home view glides back to 100% instead of jumping
  const handleResetView = () => {
    const svg = svgRef.current;
    const zoomBehavior = zoomBehaviorRef.current;
    if (!svg || !zoomBehavior) return;
    setActiveViewId(null);
    const svgSelection = d3.select(svg);
    svgSelection.interrupt();
    svgSelection.transition().duration(700).ease(appleEase).call(zoomBehavior.scaleTo, 1);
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

    const padding = 40;
    const toolbarWidth = 60; // toolbar strip + gap
    const svgWidth = svg.clientWidth;
    const svgHeight = svg.clientHeight;

    // Available area excludes toolbar on the left
    const availableWidth = svgWidth - toolbarWidth - padding * 2;
    const availableHeight = svgHeight - padding * 2;

    const scale = Math.min(
      availableWidth / bbox.width,
      availableHeight / bbox.height,
    );
    const clampedScale = Math.min(Math.max(scale, 0.3), 5);

    // Center within the area to the right of the toolbar
    const offsetX = toolbarWidth + padding + (availableWidth - bbox.width * clampedScale) / 2;
    const offsetY = padding + (availableHeight - bbox.height * clampedScale) / 2;

    const fitTransform = d3.zoomIdentity
      .translate(
        offsetX - bbox.x * clampedScale,
        offsetY - bbox.y * clampedScale,
      )
      .scale(clampedScale);

    svgSelection.interrupt();
    svgSelection.transition().duration(700).ease(appleEase).call(zoomBehavior.transform, fitTransform);
  };

  // Initialize export frame when entering export mode; restore style on exit
  useEffect(() => {
    if (toolMode === "export") {
      // Save original style and read current font size
      const data = dataRef.current;
      originalStyleRef.current = { saved: true, style: data.style };
      const resolved = data.getResolvedStyle();
      setExportFontPt(resolved.text.fontSize);
      setDiagramScale(1);

      const bbox = getDiagramBBox();
      if (!bbox) return;

      const fw = 6.5 * PTS_PER_INCH; // default 6.5 inches
      const fh = 4.5 * PTS_PER_INCH; // default 4.5 inches
      setExportFrame({
        x: bbox.x + (bbox.width - fw) / 2,
        y: bbox.y + (bbox.height - fh) / 2,
        w: fw,
        h: fh,
      });
      setFigureWidth(6.5);
      setFigureHeight(4.5);
      setFigureUnit("in");
      setExportFormat("svg");
    } else {
      setExportFrame(null);
      // Restore original style and redraw on exit
      if (originalStyleRef.current.saved) {
        const data = dataRef.current;
        data.style = originalStyleRef.current.style;
        originalStyleRef.current = { saved: false, style: undefined };
        const n2 = n2GroupRef.current;
        if (n2) data.redraw(n2);
      }
    }
  }, [toolMode]);

  // Redraw diagram with a new font size (scale is purely geometric, no redraw needed)
  const applyFontAndRedraw = (fontPt: number) => {
    const data = dataRef.current;
    const n2 = n2GroupRef.current;
    if (!n2) return;
    data.style = { ...data.style, text: { ...data.style?.text, fontSize: fontPt } };
    data.redraw(n2);
  };

  // Render SVG export frame overlay
  useEffect(() => {
    const n2 = n2GroupRef.current;
    if (!n2) return;

    // Clean up previous overlay and unwrap scale group
    n2.selectAll(".export-overlay").remove();
    n2.selectAll(".export-frame").remove();
    const oldScaleGroup = n2.select<SVGGElement>(".export-content-scale");
    if (!oldScaleGroup.empty()) {
      // Restore font sizes before unwrapping
      oldScaleGroup.selectAll("text").style("font-size", `${exportFontPt}px`);
      const parent = oldScaleGroup.node()!;
      const n2Node = n2.node()!;
      while (parent.firstChild) {
        n2Node.insertBefore(parent.firstChild, parent);
      }
      oldScaleGroup.remove();
    }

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

    // Counter-scale text so font size stays constant on paper.
    // Always set from exportFontPt (not the element's current value) to avoid
    // cumulative scaling when the effect re-runs.
    if (diagramScale !== 1) {
      scaleGroup.querySelectorAll("text").forEach((textEl) => {
        textEl.style.fontSize = `${exportFontPt / diagramScale}px`;
      });
    }

    // Dim overlay with cutout (pasteboard gray) — before scale group
    n2.insert("path", ":first-child")
      .attr("class", "export-overlay")
      .attr(
        "d",
        `M-99999,-99999 H99999 V99999 H-99999 Z M${fx},${fy} V${fy + fh} H${fx + fw} V${fy} Z`,
      )
      .attr("fill", "rgba(0,0,0,0.12)")
      .attr("fill-rule", "evenodd")
      .attr("pointer-events", "none");

    // Shadow rect — dark offset rect behind the page
    n2.insert("rect", ":nth-child(2)")
      .attr("class", "export-frame")
      .attr("x", fx + shadowOff)
      .attr("y", fy + shadowOff)
      .attr("width", fw)
      .attr("height", fh)
      .attr("fill", "rgba(0,0,0,0.15)")
      .attr("rx", 1)
      .attr("pointer-events", "none");

    // Page — white rect with thin border, behind scale group
    n2.insert("rect", ":nth-child(3)")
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
        sg.selectAll("text").style("font-size", `${exportFontPt}px`);
        const parent = sg.node()!;
        const node = n2.node()!;
        while (parent.firstChild) {
          node.insertBefore(parent.firstChild, parent);
        }
        sg.remove();
      }
    };
  }, [toolMode, exportFrame, exportFontPt, diagramScale, theme]);

  const computeFrameSize = (w: number, h: number, unit: string) => ({
    w: w * UNIT_TO_INCHES[unit] * PTS_PER_INCH,
    h: h * UNIT_TO_INCHES[unit] * PTS_PER_INCH,
  });

  const handleExportSizeChange = (w: number, h: number) => {
    setFigureWidth(w);
    setFigureHeight(h);
    setExportFrame((prev) => {
      if (!prev) return prev;
      const { w: newW, h: newH } = computeFrameSize(w, h, figureUnit);
      const cx = prev.x + prev.w / 2;
      const cy = prev.y + prev.h / 2;
      return { x: cx - newW / 2, y: cy - newH / 2, w: newW, h: newH };
    });
  };

  const handleScaleChange = (newScale: number) => {
    setDiagramScale(newScale);
    // No redraw — the overlay effect applies a geometric scale transform
  };

  const handleFontSizeChange = (size: number) => {
    setExportFontPt(size);
    applyFontAndRedraw(size);
  };

  const getDiagramBBox = () => {
    const data = dataRef.current;
    const elems = data.disciplines;
    if (elems.length === 0) return null;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const walk = (elements: typeof elems) => {
      for (const el of elements) {
        minX = Math.min(minX, el.x);
        minY = Math.min(minY, el.y);
        maxX = Math.max(maxX, el.x + el.width);
        maxY = Math.max(maxY, el.y + el.height);
        if (el.children.length > 0) walk(el.children);
      }
    };
    walk(elems);
    return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
  };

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

  const handleExport = () => {
    if (!exportFrame) return;
    const wInches = figureWidth * UNIT_TO_INCHES[figureUnit];
    const hInches = figureHeight * UNIT_TO_INCHES[figureUnit];
    const figureSizePt = { width: wInches * PTS_PER_INCH, height: hInches * PTS_PER_INCH };
    if (exportFormat === "svg") {
      downloadFrameSVG(dataRef.current, exportFrame, figureSizePt, diagramScale);
    } else {
      downloadFramePDF(dataRef.current, exportFrame, figureSizePt, diagramScale);
    }
  };

  const handleAddElement = (name: string, id: string, type: string, inputs: string[], outputs: string[], templateId?: string, parentId?: string | null) => {
    const effectiveParent = parentId ?? undefined;
    // The clicked gap's index only applies if the user kept that placement
    const index = effectiveParent === (insertParentId ?? undefined) ? insertIndex ?? undefined : undefined;
    addElement(name, id, type, index, inputs, outputs, templateId, effectiveParent);
    setInsertIndex(null);
    setInsertParentId(null);
    setSelectedTemplate(null);
  };

  const showAddModal = insertIndex !== null && menuAnchor === null;

  const handleMenuSelectCustom = () => {
    setMenuAnchor(null);
    setSelectedTemplate(null);
  };

  const handleMenuSelectTemplate = (tmpl: N2Template) => {
    setMenuAnchor(null);
    setSelectedTemplate(tmpl);
  };

  const handleMenuClose = () => {
    setMenuAnchor(null);
    setInsertIndex(null);
    setInsertParentId(null);
  };

  const handleEditElement = (name: string, id: string, type: string, inputs: string[], outputs: string[], _templateId?: string, parentId?: string | null) => {
    if (editingElement) {
      updateElementById(editingElement.id, name, id, type, inputs, outputs, parentId);
      setEditingElement(null);
    }
  };

  const allElementEntries = n2Data ? walkElements(n2Data.disciplines) : [];
  const allIds = allElementEntries.map(({ el }) => el.id);
  const containerOptions = allElementEntries
    .filter(({ el }) => CONTAINER_TYPES.has(el.type))
    .map(({ el }) => ({ id: el.id, name: el.name }));
  // When editing, an element can't be placed inside itself or its own subtree
  const editContainerOptions = (() => {
    if (!editingElement) return containerOptions;
    const self = allElementEntries.find(({ el }) => el.id === editingElement.id);
    const excluded = new Set(self ? [self.el.id, ...walkElements(self.el.children).map(({ el }) => el.id)] : []);
    return containerOptions.filter((c) => !excluded.has(c.id));
  })();

  const selectedElements = allElementEntries
    .filter(({ el }) => selectedIds.includes(el.id))
    .map(({ el }) => ({ id: el.id, name: el.name }));

  // Live member management for the container being edited (applies immediately)
  const memberEditing = (() => {
    if (!editingElement) return undefined;
    const entry = allElementEntries.find(({ el }) => el.id === editingElement.id);
    if (!entry || !CONTAINER_TYPES.has(entry.el.type)) return undefined;
    const subtree = new Set([entry.el.id, ...walkElements(entry.el.children).map(({ el }) => el.id)]);
    const parentOf = new Map(allElementEntries.map(({ el, parentId }) => [el.id, parentId]));
    const ancestors = new Set<string>();
    let p = parentOf.get(entry.el.id) ?? null;
    while (p) {
      ancestors.add(p);
      p = parentOf.get(p) ?? null;
    }
    return {
      members: entry.el.children.map((c) => ({ id: c.id, name: c.name })),
      addable: allElementEntries
        .filter(({ el }) => !subtree.has(el.id) && !ancestors.has(el.id))
        .map(({ el }) => ({ id: el.id, name: el.name })),
      onAdd: (childId: string) => moveElement(childId, entry.el.id),
      onRemove: (childId: string) => moveElement(childId, entry.parentId),
    };
  })();

  return (
    <div className="relative h-full w-full">
      <svg
        ref={svgRef}
        className="h-full w-full select-none"
        style={{ cursor, background: toolMode === "export" ? EXPORT_BG[theme] : CANVAS_BG[theme] }}
      />
      <Toolbar
        activeMode={toolMode}
        onModeChange={setToolMode}
        onSave={() => handleSave(false)}
        dirty={dirty}
        onHome={handleHome}
        onUndo={undo}
        onRedo={redo}
        canUndo={canUndo}
        canRedo={canRedo}
        onSettings={() => setSettingsOpen(true)}
      />
      <ViewControls
        views={views}
        activeViewId={activeViewId}
        onSave={captureView}
        onLoad={(id) => {
          const view = views.find((v) => v.id === id);
          if (view) applySavedView(view);
        }}
        onUpdate={updateSavedView}
        onRename={renameView}
        onDelete={removeView}
        zoomLevel={zoomLevel}
        onZoomChange={handleZoomChange}
        onResetView={handleResetView}
        onFitToScreen={handleFitToScreen}
      />
      {settingsOpen && <SettingsModal onClose={() => setSettingsOpen(false)} />}
      <AddElementMenu
        open={menuAnchor !== null}
        onClose={handleMenuClose}
        onSelectCustom={handleMenuSelectCustom}
        onSelectTemplate={handleMenuSelectTemplate}
        templates={n2Data?.templates ?? []}
        anchorX={menuAnchor?.x ?? 0}
        anchorY={menuAnchor?.y ?? 0}
      />
      <AddElementModal
        open={showAddModal}
        onClose={() => { setInsertIndex(null); setInsertParentId(null); setSelectedTemplate(null); }}
        onSubmit={handleAddElement}
        existingIds={allIds}
        templates={selectedTemplate ? [selectedTemplate] : []}
        preselectedTemplateId={selectedTemplate?.id}
        containers={containerOptions}
        defaultParentId={insertParentId ?? undefined}
      />
      <AddElementModal
        open={editingElement !== null}
        onClose={() => setEditingElement(null)}
        onSubmit={handleEditElement}
        mode="edit"
        initialValues={editingElement?.values}
        existingIds={allIds}
        templates={n2Data?.templates ?? []}
        onUnlink={unlinkElement}
        containers={editContainerOptions}
        memberEditing={memberEditing}
      />
      <ConnectionPopover
        open={connCell !== null}
        onClose={() => setConnCell(null)}
        source={connCell ? n2Data?.findElement(connCell.sourceId) ?? null : null}
        target={connCell ? n2Data?.findElement(connCell.targetId) ?? null : null}
        connections={
          connCell
            ? (n2Data
                ?.findElement(connCell.sourceId)
                ?.conn.filter((c) => c.targetElementId === connCell.targetId)
                .map((c) => ({ outputName: c.outputName, inputName: c.inputName })) ?? [])
            : []
        }
        onAdd={(out, inp) => connCell && addConnectionAutoVars(connCell.sourceId, connCell.targetId, out, inp)}
        onRemove={(out, inp) => connCell && removeConnection(connCell.sourceId, connCell.targetId, out, inp)}
        anchorX={connCell?.x ?? 0}
        anchorY={connCell?.y ?? 0}
      />
      <DriverConnectionsPanel
        open={driverPanel !== null}
        onClose={() => setDriverPanel(null)}
        driver={driverPanel ? n2Data?.findElement(driverPanel.driverId) ?? null : null}
        elements={
          driverPanel && n2Data
            ? walkVisibleElements(n2Data.disciplines)
                .map(({ el }) => el)
                .filter((el) => !CONTAINER_TYPES.has(el.type) && !isDriverLike(el))
            : []
        }
        incoming={
          driverPanel && n2Data
            ? walkElements(n2Data.disciplines).flatMap(({ el }) =>
                el.conn
                  .filter((c) => c.targetElementId === driverPanel.driverId && c.outputName === c.inputName)
                  .map((c) => ({ elementId: el.id, variable: c.outputName })),
              )
            : []
        }
        onConnect={(sourceId, targetId, name) => addConnectionAutoVars(sourceId, targetId, name, name)}
        onDisconnect={(sourceId, targetId, name) => removeConnection(sourceId, targetId, name, name)}
        anchorX={driverPanel?.x ?? 0}
        anchorY={driverPanel?.y ?? 0}
      />
      {toolMode === "pan" && hoverConn && n2Data && (() => {
        const src = n2Data.findElement(hoverConn.sourceId);
        const tgt = n2Data.findElement(hoverConn.targetId);
        if (!src || !tgt) return null;
        // Variable pairs come from the hover state — for a collapsed group they
        // aggregate connections of hidden members, which src.conn can't provide
        const conns = hoverConn.conns;
        return (
          <div
            className="pointer-events-none fixed z-50 rounded-lg border border-chrome-700 bg-chrome-900/95 px-3 py-2 shadow-xl shadow-black/40 backdrop-blur"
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
            <p className="mt-1 text-[10px] text-chrome-400">Click to pin</p>
          </div>
        );
      })()}
      <ProcessModal
        open={editingProcess !== null}
        onClose={() => setEditingProcess(null)}
        onUpdate={updateProcess}
        onDelete={removeProcess}
        initialValues={editingProcess ?? undefined}
        elements={allElementEntries.map(({ el }) => el)}
      />
      {toolMode === "select" && editingElement === null && (
        <SelectionBar
          selected={selectedElements}
          onWrap={(t) => wrapSelectionRef.current(t)}
          onRemoveSelection={(id) => setSelectedIds((s) => s.filter((i) => i !== id))}
          onClear={() => setSelectedIds([])}
        />
      )}
      {pendingDelete && (
        <div
          className="fixed inset-0 z-50"
          onClick={() => setPendingDelete(null)}
          data-testid="delete-choice-backdrop"
        >
          <div
            className="absolute w-64 rounded-xl border border-chrome-700 bg-chrome-900 p-3 shadow-2xl shadow-black/50"
            style={{
              left: Math.min(pendingDelete.x, window.innerWidth - 272),
              top: Math.min(pendingDelete.y + 8, window.innerHeight - 170),
            }}
            onClick={(e) => e.stopPropagation()}
            data-testid="delete-choice-popover"
          >
            <p className="mb-2 text-sm text-chrome-200">
              <strong>{pendingDelete.name}</strong> contains {pendingDelete.count} element{pendingDelete.count === 1 ? "" : "s"}
            </p>
            <button
              onClick={() => {
                unwrapContainer(pendingDelete.id);
                setPendingDelete(null);
              }}
              className="mb-1.5 w-full rounded-md bg-chrome-800 px-3 py-2 text-left text-sm text-chrome-100 hover:bg-chrome-700"
              data-testid="delete-ungroup-btn"
            >
              Ungroup
              <span className="block text-xs text-chrome-400">Remove the wrapper, keep its contents</span>
            </button>
            <button
              onClick={() => {
                removeElementById(pendingDelete.id);
                setPendingDelete(null);
              }}
              className="mb-1.5 w-full rounded-md bg-red-500/10 px-3 py-2 text-left text-sm text-red-300 hover:bg-red-500/20"
              data-testid="delete-all-btn"
            >
              Delete all
              <span className="block text-xs text-red-400/70">Remove the wrapper and everything inside</span>
            </button>
            <button
              onClick={() => setPendingDelete(null)}
              className="w-full rounded-md px-3 py-1.5 text-sm text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
      {toolMode === "processes" && (
        <ProcessDraftBar
          steps={draftSteps.map((id) => {
            const el = allElementEntries.find(({ el }) => el.id === id)?.el;
            return { id, name: el?.name ?? id };
          })}
          arrow={draftArrow}
          onArrowChange={setDraftArrow}
          onRemoveStep={(i) => setDraftSteps((s) => s.filter((_, k) => k !== i))}
          onCommit={commitDraft}
          onCancel={() => setDraftSteps([])}
        />
      )}
      {toolMode === "export" && (
        <ExportControls
          figureWidth={figureWidth}
          figureHeight={figureHeight}
          unit={figureUnit}
          format={exportFormat}
          diagramScale={diagramScale}
          fontSize={exportFontPt}
          onSizeChange={handleExportSizeChange}
          onUnitChange={setFigureUnit}
          onFormatChange={setExportFormat}
          onScaleChange={handleScaleChange}
          onFontSizeChange={handleFontSizeChange}
          onAlignH={handleAlignH}
          onAlignV={handleAlignV}
          onExport={handleExport}
          onCancel={() => setToolMode("pan")}
        />
      )}
      {toolMode === "connections" && (
        <div className="pointer-events-none absolute bottom-6 left-1/2 -translate-x-1/2 rounded-full border border-chrome-700 bg-chrome-900/90 px-4 py-2 text-xs text-chrome-200 shadow-lg shadow-black/30 backdrop-blur">
          Click a cell to connect <span className="font-semibold text-accent-400">row → column</span>
        </div>
      )}
    </div>
  );
}
