import { useEffect, useRef, useState } from "react";
import * as d3 from "d3";
import { N2Data, N2Element } from "mdo-n2";
import Toolbar from "../components/Toolbar";
import type { ToolMode } from "../components/Toolbar";
import { useDiagram } from "../context/DiagramContext";

function buildExampleData(): N2Data {
  const data = new N2Data();
  data.style = { text: { fontFamily: "Arial" } };

  // Create elements
  const db = new N2Element("Database", "db", "datablock");
  const slsqp = new N2Element("SLSQP", "slsqp", "driver");
  const aero = new N2Element("Aerodynamics", "aero", "explicit");
  const newton = new N2Element("Newton", "newton", "solver");
  const struct = new N2Element("Structures", "struct", "implicit");
  const propulsion = new N2Element("Propulsion", "prop", "explicit");

  // Add inputs/outputs
  db.addOutput("data");
  aero.addInput("data");
  aero.addOutput("lift");
  aero.addOutput("drag");
  aero.addInput("displacement");
  aero.addInput("thrust");
  struct.addInput("data");
  struct.addInput("lift");
  struct.addInput("state");
  struct.addOutput("displacement");
  struct.addOutput("residual");
  propulsion.addInput("data");
  propulsion.addOutput("thrust");

  // Add connections
  db.addConnection("slsqp", "data", "data");
  db.addConnection("aero", "data", "data");
  db.addConnection("newton", "data", "data");
  db.addConnection("struct", "data", "data");
  db.addConnection("prop", "data", "data");
  aero.addConnection("struct", "lift", "lift");
  struct.addConnection("aero", "displacement", "displacement");
  newton.addConnection("struct", "state", "state");
  struct.addConnection("newton", "residual", "residual");
  propulsion.addConnection("aero", "thrust", "thrust");

  // Group into partition
  const mda = new N2Element("MDA", "mda", "partition");
  mda.children.push(aero, newton, struct);

  data.disciplines.push(db, slsqp, mda, propulsion);

  // Process lines
  data.addProcess(["slsqp", "aero", "newton", "struct", "prop", "slsqp"]);
  data.addProcess(["newton", "struct", "newton"]);

  return data;
}

type CursorStyle = "default" | "grabbing" | "zoom-in" | "zoom-out";

export default function N2Diagram() {
  const svgRef = useRef<SVGSVGElement>(null);
  const zoomBehaviorRef = useRef<d3.ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const [cursor, setCursor] = useState<CursorStyle>("default");
  const [zoomLevel, setZoomLevel] = useState(1);
  const [toolMode, setToolMode] = useState<ToolMode>("pan");
  const toolModeRef = useRef<ToolMode>(toolMode);
  const { n2Data } = useDiagram();

  useEffect(() => {
    toolModeRef.current = toolMode;
  }, [toolMode]);

  // Keyboard shortcuts for tool modes and zoom
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === "v") setToolMode("select");
      if (e.key === "g") setToolMode("pan");
      if (e.key === "c") setToolMode("connections");
      if (e.key === "x") setToolMode("processes");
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
    const data = n2Data ?? buildExampleData();
    data.createDiagram(0, 0, n2);

    // Set up d3.zoom for drag-to-pan and touch gestures
    const zoomBehavior = d3
      .zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.3, 5])
      .filter((event) => {
        // Allow programmatic calls (no sourceEvent)
        if (!event) return true;
        // Block drag-to-pan unless in pan mode
        if (event.type === "mousedown" || event.type === "touchstart") {
          return toolModeRef.current === "pan";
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

    // Center the diagram in the viewport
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
      // Sync d3-zoom's internal transform so pan/zoom starts from center
      (svg as unknown as { __zoom: d3.ZoomTransform }).__zoom = centerTransform;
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

  return (
    <div className="relative h-full w-full">
      <svg
        ref={svgRef}
        className="h-full w-full select-none"
        style={{ cursor, background: "#ffffff" }}
      />
      <Toolbar zoomLevel={zoomLevel} onZoomChange={handleZoomChange} onFitToScreen={handleFitToScreen} activeMode={toolMode} onModeChange={setToolMode} />
    </div>
  );
}
