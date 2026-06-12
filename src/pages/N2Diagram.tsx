import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import * as d3 from "d3";
import { N2Data } from "mdo-n2";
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
import ProcessModal from "../components/ProcessModal";
import type { ProcessValues } from "../components/ProcessModal";
import ProcessDraftBar from "../components/ProcessDraftBar";
import type { ToolMode } from "../components/Toolbar";
import { useDiagram } from "../context/DiagramContext";
import { saveDiagramFile } from "../utils/diagramFile";

const PTS_PER_INCH = 72;
const UNIT_TO_INCHES: Record<string, number> = { in: 1, mm: 1 / 25.4, cm: 1 / 2.54 };

type CursorStyle = "default" | "grabbing" | "zoom-in" | "zoom-out";

const CONTAINER_TYPES = new Set(["group", "partition"]);

function walkElements(elems: N2Element[], parentId: string | null = null): { el: N2Element; parentId: string | null }[] {
  const out: { el: N2Element; parentId: string | null }[] = [];
  for (const el of elems) {
    out.push({ el, parentId });
    out.push(...walkElements(el.children, el.id));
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
  const [menuAnchor, setMenuAnchor] = useState<{ x: number; y: number } | null>(null);
  const [selectedTemplate, setSelectedTemplate] = useState<N2Template | null>(null);
  const n2GroupRef = useRef<d3.Selection<SVGGElement, unknown, null, undefined> | null>(null);
  const dataRef = useRef<N2Data>(new N2Data());
  const [editingElement, setEditingElement] = useState<{ id: string; values: ElementValues } | null>(null);
  const [connCell, setConnCell] = useState<{ sourceId: string; targetId: string; x: number; y: number } | null>(null);
  const [hoverConn, setHoverConn] = useState<{ x: number; y: number; sourceId: string; targetId: string } | null>(null);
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
  const { n2Data, filePath, setFilePath, dirty, markSaved, addElement, removeElementById, updateElementById, addConnectionAutoVars, removeConnection, addProcess, removeProcess, updateProcess, unlinkElement, undo, redo, canUndo, canRedo } = useDiagram();
  const undoRef = useRef(undo);
  undoRef.current = undo;
  const redoRef = useRef(redo);
  redoRef.current = redo;

  useEffect(() => {
    toolModeRef.current = toolMode;
  }, [toolMode]);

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
      // Don't let modifier combos (e.g. Cmd+C) trigger single-key tool shortcuts
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "Escape" && toolModeRef.current === "export") {
        setToolMode("pan");
        return;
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
      .attr("fill", "#ffffff");

    // Group that receives pan/zoom transform
    const n2 = svgSelection.append("g").attr("id", "n2");

    // Render diagram into the group
    const data = n2Data ?? new N2Data();
    data.annotate = true;
    data.createDiagram(0, 0, n2);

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
  }, [n2Data]);

  // Update SVG background rect when switching to/from export mode
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const bgRect = d3.select(svg).select<SVGRectElement>(":scope > rect");
    if (!bgRect.empty()) {
      bgRect.attr("fill", toolMode === "export" ? "#e5e7eb" : "#ffffff");
    }
  }, [toolMode]);

  // Add/remove "+" buttons when tool mode changes (without re-rendering the diagram)
  useEffect(() => {
    const n2 = n2GroupRef.current;
    if (!n2) return;

    n2.selectAll(".add-element-btn").remove();
    n2.selectAll(".delete-element-btn").remove();
    n2.selectAll(".edit-click-handle").remove();

    if (toolMode !== "select") return;

    const data = dataRef.current;
    const elems = data.disciplines;
    const btnSize = 18;

    // Click-to-edit handles go in first so add/delete buttons stay clickable on
    // top of them; containers before their children so children stay clickable too
    const allElems = walkElements(data.disciplines);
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
          setEditingElement({
            id: elem.id,
            values: { name: elem.name, id: elem.id, type: elem.type, inputs: [...elem.inputs], outputs: [...elem.outputs], templateId: elem.templateId, parentId },
          });
        });
    }

    // Compute gap positions: before first, between each pair, after last
    const gaps: { x: number; y: number; index: number }[] = [];

    if (elems.length === 0) {
      gaps.push({ x: 0, y: 0, index: 0 });
    } else {
      // Before the first element
      gaps.push({ x: elems[0].x, y: elems[0].y, index: 0 });
      // Between each pair and after the last
      for (let i = 0; i < elems.length; i++) {
        gaps.push({
          x: elems[i].x + elems[i].width,
          y: elems[i].y + elems[i].height,
          index: i + 1,
        });
      }
    }

    for (const gap of gaps) {
      const btnGroup = n2
        .append("g")
        .attr("class", "add-element-btn")
        .attr("transform", `translate(${gap.x - btnSize / 2}, ${gap.y - btnSize / 2})`)
        .style("cursor", "pointer");

      btnGroup
        .append("circle")
        .attr("cx", btnSize / 2)
        .attr("cy", btnSize / 2)
        .attr("r", btnSize / 2)
        .attr("fill", "#e5e7eb")
        .attr("stroke", "#9ca3af")
        .attr("stroke-width", 1);

      btnGroup
        .append("line")
        .attr("x1", btnSize / 2)
        .attr("y1", btnSize * 0.25)
        .attr("x2", btnSize / 2)
        .attr("y2", btnSize * 0.75)
        .attr("stroke", "#6b7280")
        .attr("stroke-width", 1.5)
        .attr("stroke-linecap", "round");

      btnGroup
        .append("line")
        .attr("x1", btnSize * 0.25)
        .attr("y1", btnSize / 2)
        .attr("x2", btnSize * 0.75)
        .attr("y2", btnSize / 2)
        .attr("stroke", "#6b7280")
        .attr("stroke-width", 1.5)
        .attr("stroke-linecap", "round");

      btnGroup
        .on("mouseenter", function () {
          d3.select(this).select("circle").attr("fill", "#d1d5db");
        })
        .on("mouseleave", function () {
          d3.select(this).select("circle").attr("fill", "#e5e7eb");
        });

      const idx = gap.index;
      btnGroup.on("click", (event: MouseEvent) => {
        event.stopPropagation();
        setInsertIndex(idx);
        setMenuAnchor({ x: event.clientX, y: event.clientY });
      });
    }
    // Delete buttons cover every element, nested ones included
    const delSize = 14;
    for (const { el: elem } of allElems) {
      const delGroup = n2
        .append("g")
        .attr("class", "delete-element-btn")
        .attr("transform", `translate(${elem.x + elem.width - delSize / 2}, ${elem.y - delSize / 2})`)
        .style("cursor", "pointer");

      delGroup
        .append("circle")
        .attr("cx", delSize / 2)
        .attr("cy", delSize / 2)
        .attr("r", delSize / 2)
        .attr("fill", "#fecaca")
        .attr("stroke", "#f87171")
        .attr("stroke-width", 1);

      // X mark
      const pad = delSize * 0.3;
      delGroup
        .append("line")
        .attr("x1", pad)
        .attr("y1", pad)
        .attr("x2", delSize - pad)
        .attr("y2", delSize - pad)
        .attr("stroke", "#dc2626")
        .attr("stroke-width", 1.5)
        .attr("stroke-linecap", "round");

      delGroup
        .append("line")
        .attr("x1", delSize - pad)
        .attr("y1", pad)
        .attr("x2", pad)
        .attr("y2", delSize - pad)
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

      delGroup.on("click", (event: MouseEvent) => {
        event.stopPropagation();
        if (elem.children.length > 0 && !window.confirm(`Delete "${elem.name}" and its ${elem.children.length} nested element(s)?`)) return;
        removeElementById(elem.id);
      });
    }
  }, [toolMode, n2Data, removeElementById]);

  // Connections mode: every off-diagonal cell is a click target.
  // Click an empty cell to connect source (row) → target (column); when the
  // variable pair is unambiguous the connection is created instantly,
  // otherwise (and for existing couplings) a popover opens on the cell.
  useEffect(() => {
    const n2 = n2GroupRef.current;
    if (!n2) return;

    n2.selectAll(".connection-cell").remove();
    n2.selectAll(".connection-cell-highlight").remove();

    if (toolMode !== "connections") return;

    const data = dataRef.current;
    // Containers don't carry I/O — the connection matrix is built from leaf elements
    const elems = walkElements(data.disciplines)
      .map(({ el }) => el)
      .filter((el) => !CONTAINER_TYPES.has(el.type));

    for (let i = 0; i < elems.length; i++) {
      for (let j = 0; j < elems.length; j++) {
        if (i === j) continue;
        const src = elems[i];
        const tgt = elems[j];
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
          .on("mouseenter", function () {
            d3.select(this)
              .attr("fill", "rgba(59,130,246,0.08)")
              .attr("stroke", "#3b82f6")
              .attr("stroke-width", 1.5)
              .attr("stroke-dasharray", "4 3");
            // Highlight the source row element and target column element
            const hl = n2.append("g").attr("class", "connection-cell-highlight").attr("pointer-events", "none");
            for (const el of [src, tgt]) {
              hl.append("rect")
                .attr("x", el.x)
                .attr("y", el.y)
                .attr("width", el.width)
                .attr("height", el.height)
                .attr("fill", "rgba(59,130,246,0.10)")
                .attr("rx", el.radius);
            }
          })
          .on("mouseleave", function () {
            d3.select(this)
              .attr("fill", "transparent")
              .attr("stroke", null)
              .attr("stroke-width", null)
              .attr("stroke-dasharray", null);
            n2.selectAll(".connection-cell-highlight").remove();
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
  }, [toolMode, n2Data, addConnectionAutoVars]);

  // Pan (view) mode: hover a coupling point to inspect its variables,
  // click to pin the inspection card onto the diagram.
  useEffect(() => {
    const n2 = n2GroupRef.current;
    if (!n2) return;

    n2.selectAll(".connection-inspect").remove();

    if (toolMode !== "pan") return;

    const data = dataRef.current;
    const leaves = walkElements(data.disciplines)
      .map(({ el }) => el)
      .filter((el) => !CONTAINER_TYPES.has(el.type));
    const byId = new Map(leaves.map((el) => [el.id, el]));

    type Pair = { src: N2Element; tgt: N2Element; conns: { outputName: string; inputName: string }[] };
    const pairs: Pair[] = [];
    for (const src of leaves) {
      const byTarget = new Map<string, { outputName: string; inputName: string }[]>();
      for (const c of src.conn) {
        const list = byTarget.get(c.targetElementId) ?? [];
        list.push({ outputName: c.outputName, inputName: c.inputName });
        byTarget.set(c.targetElementId, list);
      }
      for (const [targetId, conns] of byTarget) {
        const tgt = byId.get(targetId);
        if (tgt) pairs.push({ src, tgt, conns });
      }
    }

    // The coupling point sits at the connection elbow: (target cx, source cy)
    const elbow = (p: Pair) => ({ x: p.tgt.x + p.tgt.width / 2, y: p.src.y + p.src.height / 2 });
    const isPinned = (p: Pair) => pinnedConns.some((q) => q.sourceId === p.src.id && q.targetId === p.tgt.id);

    // Pinned cards first so hover/click targets stay on top
    for (const pin of pinnedConns) {
      const pair = pairs.find((p) => p.src.id === pin.sourceId && p.tgt.id === pin.targetId);
      if (!pair) continue;
      const { x, y } = elbow(pair);
      const title = `${pair.src.name} → ${pair.tgt.name}`;
      const lines = pair.conns.map((c) => `${c.outputName} → ${c.inputName}`);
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
        .attr("fill", "#0b1220")
        .attr("fill-opacity", 0.92)
        .attr("stroke", "#334155");
      card
        .append("text")
        .attr("x", 10)
        .attr("y", 17)
        .attr("fill", "#e2e8f0")
        .attr("font-size", 11)
        .attr("font-weight", 600)
        .text(title);
      lines.forEach((l, i) => {
        card
          .append("text")
          .attr("x", 10)
          .attr("y", 34 + i * lineH)
          .attr("fill", "#93c5fd")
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
          setHoverConn({ x: event.clientX, y: event.clientY, sourceId: pair.src.id, targetId: pair.tgt.id });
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
  }, [toolMode, n2Data, pinnedConns]);

  // Processes mode: clickable process paths
  useEffect(() => {
    const n2 = n2GroupRef.current;
    if (!n2) return;

    n2.selectAll(".process-hit-area").remove();

    if (toolMode !== "processes") return;

    const data = dataRef.current;
    const processes = data.processes;
    if (!processes.length) return;

    // Each process renders (steps.length - 1) path segments.
    // Build a map from cumulative segment index to process index.
    const paths = n2.select("#processes").selectAll<SVGPathElement, unknown>("path");
    let segmentOffset = 0;
    for (let pi = 0; pi < processes.length; pi++) {
      const segCount = Math.max(0, processes[pi].steps.length - 1);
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
              offset += Math.max(0, processes[k].steps.length - 1);
            }
            const count = Math.max(0, processes[processIndex].steps.length - 1);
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
              offset += Math.max(0, processes[k].steps.length - 1);
            }
            const count = Math.max(0, processes[processIndex].steps.length - 1);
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
  }, [toolMode, n2Data]);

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
    for (const { el } of walkElements(data.disciplines)) {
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

    // Existing process lines must stay clickable above the step targets
    n2.selectAll(".process-hit-area").raise();

    if (draftSteps.length === 0) return;

    const overlay = n2.append("g").attr("class", "process-draft").attr("pointer-events", "none");
    const stepElems = draftSteps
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
  }, [toolMode, n2Data, draftSteps]);

  const handleZoomChange = (newZoom: number) => {
    const svg = svgRef.current;
    const zoomBehavior = zoomBehaviorRef.current;
    if (!svg || !zoomBehavior) return;
    const svgSelection = d3.select(svg);
    svgSelection.call(zoomBehavior.scaleTo, newZoom);
  };

  const handleFitToScreen = () => {
    const svg = svgRef.current;
    const zoomBehavior = zoomBehaviorRef.current;
    if (!svg || !zoomBehavior) return;

    const n2Node = svg.querySelector<SVGGElement>("g#n2");
    if (!n2Node || typeof n2Node.getBBox !== "function") return;

    // Reset transform to identity so getBBox returns unscaled content bounds
    const svgSelection = d3.select(svg);
    svgSelection.call(zoomBehavior.transform, d3.zoomIdentity);

    const bbox = n2Node.getBBox();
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

    svgSelection.call(zoomBehavior.transform, fitTransform);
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
  }, [toolMode, exportFrame, exportFontPt, diagramScale]);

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
    addElement(name, id, type, parentId ? undefined : insertIndex ?? undefined, inputs, outputs, templateId, parentId ?? undefined);
    setInsertIndex(null);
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
  };

  const handleEditElement = (name: string, id: string, type: string, inputs: string[], outputs: string[], _templateId?: string, parentId?: string | null) => {
    if (editingElement) {
      updateElementById(editingElement.id, name, id, type, inputs, outputs, parentId);
      setEditingElement(null);
    }
  };

  const allElementEntries = n2Data ? walkElements(n2Data.disciplines) : [];
  const allIds = allElementEntries.map(({ el }) => el.id);
  const allVariables = [...new Set(allElementEntries.flatMap(({ el }) => [...el.outputs, ...el.inputs]))].sort();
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

  return (
    <div className="relative h-full w-full">
      <svg
        ref={svgRef}
        className="h-full w-full select-none"
        style={{ cursor, background: toolMode === "export" ? "#e5e7eb" : "#ffffff" }}
      />
      <Toolbar zoomLevel={zoomLevel} onZoomChange={handleZoomChange} onFitToScreen={handleFitToScreen} activeMode={toolMode} onModeChange={setToolMode} onSave={() => handleSave(false)} dirty={dirty} onHome={handleHome} onUndo={undo} onRedo={redo} canUndo={canUndo} canRedo={canRedo} />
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
        onClose={() => { setInsertIndex(null); setSelectedTemplate(null); }}
        onSubmit={handleAddElement}
        existingIds={allIds}
        templates={selectedTemplate ? [selectedTemplate] : []}
        preselectedTemplateId={selectedTemplate?.id}
        containers={containerOptions}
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
      />
      <ConnectionPopover
        open={connCell !== null}
        onClose={() => setConnCell(null)}
        source={connCell ? n2Data?.disciplines.find((d) => d.id === connCell.sourceId) ?? null : null}
        target={connCell ? n2Data?.disciplines.find((d) => d.id === connCell.targetId) ?? null : null}
        connections={
          connCell
            ? (n2Data?.disciplines
                .find((d) => d.id === connCell.sourceId)
                ?.conn.filter((c) => c.targetElementId === connCell.targetId)
                .map((c) => ({ outputName: c.outputName, inputName: c.inputName })) ?? [])
            : []
        }
        onAdd={(out, inp) => connCell && addConnectionAutoVars(connCell.sourceId, connCell.targetId, out, inp)}
        onRemove={(out, inp) => connCell && removeConnection(connCell.sourceId, connCell.targetId, out, inp)}
        anchorX={connCell?.x ?? 0}
        anchorY={connCell?.y ?? 0}
        allVariables={allVariables}
      />
      {toolMode === "pan" && hoverConn && n2Data && (() => {
        const src = n2Data.findElement(hoverConn.sourceId);
        const tgt = n2Data.findElement(hoverConn.targetId);
        if (!src || !tgt) return null;
        const conns = src.conn.filter((c) => c.targetElementId === tgt.id);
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
                  {c.outputName}
                  <span className="mx-1 text-chrome-400">→</span>
                  {c.inputName}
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
