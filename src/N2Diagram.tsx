import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import * as d3 from "d3";
import { N2Data, N2Element } from "mdo-n2";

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
  const navigate = useNavigate();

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
    const data = buildExampleData();
    data.createDiagram(50, 50, n2);

    // Set up d3.zoom for drag-to-pan and touch gestures
    const zoomBehavior = d3
      .zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.3, 5])
      .on("start", (event) => {
        if (event.sourceEvent && event.sourceEvent.type !== "wheel") {
          setCursor("grabbing");
        }
      })
      .on("zoom", (event: d3.D3ZoomEvent<SVGSVGElement, unknown>) => {
        n2.attr("transform", event.transform.toString());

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
  }, []);

  return (
    <div className="relative h-full w-full">
      <svg
        ref={svgRef}
        className="h-full w-full"
        style={{ cursor, background: "#ffffff" }}
      />
      <div className="absolute left-4 top-1/2 -translate-y-1/2 flex flex-col gap-1 rounded-full bg-white p-1.5 shadow-lg ring-1 ring-black/5">
        <button
          onClick={() => navigate("/")}
          aria-label="Home"
          className="rounded-full p-2 text-gray-600 hover:bg-gray-100 hover:text-gray-900"
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
            <path d="M3 12L12 3l9 9" />
            <path d="M9 21V12h6v9" />
          </svg>
        </button>
        <button
          aria-label="Zoom in"
          className="rounded-full p-2 text-gray-600 hover:bg-gray-100 hover:text-gray-900"
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
            <line x1="11" y1="8" x2="11" y2="14" />
            <line x1="8" y1="11" x2="14" y2="11" />
          </svg>
        </button>
        <button
          aria-label="Zoom out"
          className="rounded-full p-2 text-gray-600 hover:bg-gray-100 hover:text-gray-900"
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
            <line x1="8" y1="11" x2="14" y2="11" />
          </svg>
        </button>
        <button
          aria-label="Fit to screen"
          className="rounded-full p-2 text-gray-600 hover:bg-gray-100 hover:text-gray-900"
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
            <path d="M8 3H5a2 2 0 0 0-2 2v3" />
            <path d="M21 8V5a2 2 0 0 0-2-2h-3" />
            <path d="M3 16v3a2 2 0 0 0 2 2h3" />
            <path d="M16 21h3a2 2 0 0 0 2-2v-3" />
          </svg>
        </button>
        <button
          aria-label="Collapse all"
          className="rounded-full p-2 text-gray-600 hover:bg-gray-100 hover:text-gray-900"
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
            <polyline points="4 14 10 14 10 20" />
            <polyline points="20 10 14 10 14 4" />
            <line x1="14" y1="10" x2="21" y2="3" />
            <line x1="3" y1="21" x2="10" y2="14" />
          </svg>
        </button>
        <button
          aria-label="Expand all"
          className="rounded-full p-2 text-gray-600 hover:bg-gray-100 hover:text-gray-900"
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
            <polyline points="15 3 21 3 21 9" />
            <polyline points="9 21 3 21 3 15" />
            <line x1="21" y1="3" x2="14" y2="10" />
            <line x1="3" y1="21" x2="10" y2="14" />
          </svg>
        </button>
        <button
          aria-label="Export"
          className="rounded-full p-2 text-gray-600 hover:bg-gray-100 hover:text-gray-900"
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="7 10 12 15 17 10" />
            <line x1="12" y1="15" x2="12" y2="3" />
          </svg>
        </button>
      </div>
    </div>
  );
}
