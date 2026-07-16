import * as d3 from "d3";
import { N2Data, isCollapsedContainer, buildVisibilityMap, remapConnections, remapProcessSteps, computeConnectionEndpoints } from "mdo-n2";
import type { N2Element, Connection, ConnectionEndpoints } from "mdo-n2";

type Rect = { x: number; y: number; width: number; height: number };

/**
 * Snapshot of everything the morph needs from one rendered layout:
 * per-element boxes (visible only — hidden children keep stale coords),
 * parentage (full tree, for routing entering/exiting elements to their
 * collapsed ancestor), connection endpoints, and process segment paths.
 */
export interface DiagramGeometry {
  elements: Map<string, Rect>;
  parents: Map<string, string | null>;
  endpointList: ConnectionEndpoints[];
  endpoints: Map<string, ConnectionEndpoints>;
  processSegments: string[];
}

const epKey = (ep: ConnectionEndpoints) =>
  `${ep.sourceElementId}|${ep.targetElementId}|${ep.outputName}|${ep.inputName}`;

const pointsOf = (ep: ConnectionEndpoints) => `${ep.x1},${ep.y1} ${ep.xMid},${ep.yMid} ${ep.x2},${ep.y2}`;

export function captureGeometry(data: N2Data): DiagramGeometry {
  const elements = new Map<string, Rect>();
  const parents = new Map<string, string | null>();

  const walk = (els: N2Element[], parentId: string | null, visible: boolean) => {
    for (const el of els) {
      parents.set(el.id, parentId);
      if (visible) elements.set(el.id, { x: el.x, y: el.y, width: el.width, height: el.height });
      walk(el.children, el.id, visible && !isCollapsedContainer(el));
    }
  };
  walk(data.disciplines, null, true);

  // Reproduce createDiagram's connection pipeline (same post-order collection,
  // same remap) so the endpoint list matches the rendered polylines 1:1.
  const conns: Connection[] = [];
  const collect = (els: N2Element[]) => {
    for (const el of els) {
      collect(el.children);
      conns.push(...el.conn);
    }
  };
  collect(data.disciplines);

  const vis = buildVisibilityMap(data.disciplines);
  const endpointList = computeConnectionEndpoints(remapConnections(conns, vis), (id) => data.findElement(id));
  const endpoints = new Map(endpointList.map((ep) => [epKey(ep), ep]));

  // Reproduce renderProcess's segment paths (skipping unresolvable steps)
  const processSegments: string[] = [];
  for (const process of data.processes) {
    const steps = remapProcessSteps(process.steps, vis);
    for (let i = 0; i < steps.length - 1; i++) {
      const src = data.findElement(steps[i]);
      const tgt = data.findElement(steps[i + 1]);
      if (!src || !tgt) continue;
      const srcCx = src.x + src.width / 2;
      const srcCy = src.y + src.height / 2;
      const tgtCx = tgt.x + tgt.width / 2;
      const tgtCy = tgt.y + tgt.height / 2;
      const tgtEdgeY = tgtCy > srcCy ? tgt.y : tgt.y + tgt.height;
      processSegments.push(`M ${srcCx},${srcCy} L ${tgtCx},${srcCy} L ${tgtCx},${tgtEdgeY}`);
    }
  }

  return { elements, parents, endpointList, endpoints, processSegments };
}

/** First ancestor of `id` (walking `parents`) that has a box in `boxes`. */
function ancestorBox(id: string, parents: Map<string, string | null>, boxes: Map<string, Rect>): Rect | null {
  let p = parents.get(id) ?? null;
  while (p) {
    const box = boxes.get(p);
    if (box) return box;
    p = parents.get(p) ?? null;
  }
  return null;
}

const sameRect = (a: Rect, b: Rect) => a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;

/**
 * FLIP-style morph of a freshly redrawn diagram: elements that survived the
 * change glide from their previous boxes to the new ones; entering elements
 * grow out of their collapsed ancestor's old cell; exiting elements shrink
 * into the ancestor's new cell as fading ghosts. Connections and coupling
 * points glide between their routed positions; process lines follow when the
 * segment structure is unchanged, otherwise fade in.
 */
export function morphDiagram(
  n2: d3.Selection<SVGGElement, unknown, null, undefined>,
  prev: DiagramGeometry,
  next: DiagramGeometry,
  duration: number,
): void {
  const ease = d3.easeCubicInOut;
  n2.selectAll(".morph-ghost").interrupt().remove();

  // --- Element rects and labels ---
  n2.selectAll<SVGRectElement, unknown>("g.element-group > rect[id]").each(function () {
    const id = this.id;
    const nextRect = next.elements.get(id);
    if (!nextRect) return;

    const rect = d3.select(this);
    const text = this.parentNode ? d3.select(this.parentNode as SVGGElement).select<SVGTextElement>("text.element-text") : null;
    const prevRect = prev.elements.get(id);

    const startFrom = (from: Rect, fadeIn: boolean) => {
      // Position and opacity must share ONE transition — a second default-name
      // transition on the same node cancels the first
      if (fadeIn) rect.style("opacity", 0.25);
      rect
        .attr("x", from.x)
        .attr("y", from.y)
        .attr("width", from.width)
        .attr("height", from.height)
        .transition()
        .duration(duration)
        .ease(ease)
        .attr("x", nextRect.x)
        .attr("y", nextRect.y)
        .attr("width", nextRect.width)
        .attr("height", nextRect.height)
        .style("opacity", 1);
      if (text && !text.empty()) {
        const finalX = Number(text.attr("x"));
        const finalY = Number(text.attr("y"));
        // The label's baseline offset from the box center is layout-independent
        const offsetY = finalY - (nextRect.y + nextRect.height / 2);
        text
          .attr("x", from.x + from.width / 2)
          .attr("y", from.y + from.height / 2 + offsetY)
          .style("opacity", fadeIn ? 0 : 1)
          .transition()
          .duration(duration)
          .ease(ease)
          .attr("x", finalX)
          .attr("y", finalY)
          .style("opacity", 1);
      }
    };

    if (prevRect) {
      if (!sameRect(prevRect, nextRect)) startFrom(prevRect, false);
    } else {
      // Entering: grow out of the collapsed ancestor's previous cell
      const origin = ancestorBox(id, next.parents, prev.elements);
      if (origin) {
        startFrom(origin, true);
      } else {
        rect.style("opacity", 0).transition().duration(duration).ease(ease).style("opacity", 1);
        if (text && !text.empty()) {
          text.style("opacity", 0).transition().duration(duration).ease(ease).style("opacity", 1);
        }
      }
    }
  });

  // Exiting: ghosts shrink into their collapsed ancestor's new cell
  for (const [id, prevRect] of prev.elements) {
    if (next.elements.has(id)) continue;
    const target = ancestorBox(id, prev.parents, next.elements) ?? prevRect;
    n2.append("rect")
      .attr("class", "morph-ghost")
      .attr("x", prevRect.x)
      .attr("y", prevRect.y)
      .attr("width", prevRect.width)
      .attr("height", prevRect.height)
      .attr("fill", "none")
      .attr("stroke", "#7c828b")
      .attr("pointer-events", "none")
      .style("opacity", 0.7)
      .transition()
      .duration(duration)
      .ease(ease)
      .attr("x", target.x)
      .attr("y", target.y)
      .attr("width", target.width)
      .attr("height", target.height)
      .style("opacity", 0)
      .remove();
  }

  // --- Connections and coupling points (DOM order matches endpointList) ---
  const polylines = n2.select("#connections").selectAll<SVGPolylineElement, unknown>("polyline").nodes();
  const circles = n2.select("#coupling").selectAll<SVGCircleElement, unknown>("circle").nodes();
  next.endpointList.forEach((ep, i) => {
    const prevEp = prev.endpoints.get(epKey(ep));
    const line = polylines[i] ? d3.select(polylines[i]) : null;
    const circle = circles[i] ? d3.select(circles[i]) : null;
    if (prevEp) {
      line?.attr("points", pointsOf(prevEp)).transition().duration(duration).ease(ease).attr("points", pointsOf(ep));
      circle
        ?.attr("cx", prevEp.xMid)
        .attr("cy", prevEp.yMid)
        .transition()
        .duration(duration)
        .ease(ease)
        .attr("cx", ep.xMid)
        .attr("cy", ep.yMid);
    } else {
      line?.style("opacity", 0).transition().duration(duration).ease(ease).style("opacity", 1);
      circle?.style("opacity", 0).transition().duration(duration).ease(ease).style("opacity", 1);
    }
  });

  // Exiting connections fade out in place
  for (const ep of prev.endpointList) {
    if (next.endpoints.has(epKey(ep))) continue;
    n2.select("#connections")
      .append("polyline")
      .attr("class", "morph-ghost")
      .attr("points", pointsOf(ep))
      .attr("fill", "none")
      .attr("stroke", "#7c828b")
      .attr("pointer-events", "none")
      .style("opacity", 0.6)
      .transition()
      .duration(duration)
      .ease(ease)
      .style("opacity", 0)
      .remove();
  }

  // --- Process lines: glide when the segment structure matches, else fade ---
  const paths = n2.select("#processes").selectAll<SVGPathElement, unknown>("path").nodes();
  if (paths.length === prev.processSegments.length && paths.length === next.processSegments.length) {
    paths.forEach((node, i) => {
      if (prev.processSegments[i] === next.processSegments[i]) return;
      d3.select(node)
        .attr("d", prev.processSegments[i])
        .transition()
        .duration(duration)
        .ease(ease)
        .attr("d", next.processSegments[i]);
    });
  } else {
    for (const node of paths) {
      d3.select(node).style("opacity", 0).transition().duration(duration).ease(ease).style("opacity", 1);
    }
  }
}
