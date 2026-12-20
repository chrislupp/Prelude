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

import * as d3 from "d3";
import { N2Data, isCollapsedContainer, buildVisibilityMap, remapConnections, remapProcessSteps, computeConnectionEndpoints } from "mdo-n2";
import type { N2Element, Connection, ConnectionEndpoints } from "mdo-n2";

type Rect = { x: number; y: number; width: number; height: number };
type N2Selection = d3.Selection<SVGGElement, unknown, null, undefined>;

/**
 * Cubic-bezier easing solved via Newton–Raphson, so we can use the
 * decelerating "sheet" curve found across Apple platforms instead of d3's
 * symmetric eases: a brisk start that spends most of its time settling.
 */
function cubicBezierEase(x1: number, y1: number, x2: number, y2: number): (t: number) => number {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const sampleX = (t: number) => ((ax * t + bx) * t + cx) * t;
  const sampleY = (t: number) => ((ay * t + by) * t + cy) * t;
  const sampleDX = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 8; i++) {
      const err = sampleX(t) - x;
      if (Math.abs(err) < 1e-6) break;
      const d = sampleDX(t);
      if (Math.abs(d) < 1e-6) break;
      t -= err / d;
    }
    return sampleY(Math.min(1, Math.max(0, t)));
  };
}

/** cubic-bezier(0.32, 0.72, 0, 1) — the swift-out curve of iOS sheets/navigation. */
export const appleEase = cubicBezierEase(0.32, 0.72, 0, 1);

const connKey = (source: string, target: string, output: string, input: string) => `${source}|${target}|${output}|${input}`;
const epKey = (ep: ConnectionEndpoints) => connKey(ep.sourceElementId, ep.targetElementId, ep.outputName, ep.inputName);
const pointsOf = (ep: ConnectionEndpoints) => `${ep.x1},${ep.y1} ${ep.xMid},${ep.yMid} ${ep.x2},${ep.y2}`;

/** Plain-data snapshot of an element's rendered look, for building exit ghosts. */
interface ElementVisual {
  stroke: string | null;
  strokeWidth: string | null;
  fill: string | null;
  dash: string | null;
  rx: string | null;
  label: {
    text: string;
    fill: string | null;
    fontFamily: string | null;
    fontSize: string | null;
    fontWeight: string | null;
  } | null;
}

/**
 * Snapshot of everything the morph needs from one rendered layout:
 * per-element boxes (visible only — hidden children keep stale coords),
 * parentage (for routing entering/exiting elements to their collapsed
 * ancestor), connection endpoints indexed both by rendered line and by the
 * underlying data connection (so rerouted lines can glide, not crossfade),
 * process segment paths, and per-element visual data for faithful ghosts.
 */
export interface DiagramGeometry {
  elements: Map<string, Rect>;
  parents: Map<string, string | null>;
  visuals: Map<string, ElementVisual>;
  endpointList: ConnectionEndpoints[];
  endpoints: Map<string, ConnectionEndpoints>;
  /** Underlying data connection → the rendered endpoint that carries it. */
  originalToEp: Map<string, ConnectionEndpoints>;
  processSegments: string[];
  connectionStroke: string | null;
  connectionStrokeWidth: string | null;
  couplingAttrs: { r: string; stroke: string; strokeWidth: string; fill: string } | null;
  processStroke: string | null;
  processStrokeWidth: string | null;
}

export function captureGeometry(data: N2Data, n2: N2Selection): DiagramGeometry {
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

  // Index rendered endpoints by the data connections they carry, mirroring
  // remapConnections' dedup rule (first boundary-crossing pair wins).
  const originalToEp = new Map<string, ConnectionEndpoints>();
  const renderedKeyByPair = new Map<string, string>();
  for (const c of conns) {
    const srcRep = vis.get(c.sourceElementId) ?? c.sourceElementId;
    const tgtRep = vis.get(c.targetElementId) ?? c.targetElementId;
    if (srcRep === tgtRep) continue;
    const origKey = connKey(c.sourceElementId, c.targetElementId, c.outputName, c.inputName);
    let renderedKey: string;
    if (srcRep === c.sourceElementId && tgtRep === c.targetElementId) {
      renderedKey = origKey;
    } else {
      const pairKey = `${srcRep}|${tgtRep}`;
      const existing = renderedKeyByPair.get(pairKey);
      renderedKey = existing ?? connKey(srcRep, tgtRep, c.outputName, c.inputName);
      if (!existing) renderedKeyByPair.set(pairKey, renderedKey);
    }
    const ep = endpoints.get(renderedKey);
    if (ep) originalToEp.set(origKey, ep);
  }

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

  // Snapshot each element's rendered look (post theme-recolor) as plain data
  const visuals = new Map<string, ElementVisual>();
  n2.selectAll<SVGRectElement, unknown>("g.element-group > rect[id]").each(function () {
    const rect = d3.select(this);
    const textNode = (this.parentNode as SVGGElement | null)?.querySelector<SVGTextElement>("text.element-text") ?? null;
    visuals.set(this.id, {
      stroke: this.style.stroke || rect.attr("stroke"),
      strokeWidth: this.style.strokeWidth || rect.attr("stroke-width"),
      fill: this.style.fill || rect.attr("fill"),
      dash: this.style.strokeDasharray || rect.attr("stroke-dasharray"),
      rx: rect.attr("rx"),
      label: textNode
        ? {
            text: textNode.textContent ?? "",
            fill: textNode.style.fill || textNode.getAttribute("fill"),
            fontFamily: textNode.style.fontFamily || null,
            fontSize: textNode.style.fontSize || null,
            fontWeight: textNode.style.fontWeight || null,
          }
        : null,
    });
  });

  const firstLine = n2.select<SVGPolylineElement>("#connections polyline");
  const firstCircle = n2.select<SVGCircleElement>("#coupling circle");
  const firstPath = n2.select<SVGPathElement>("#processes path");

  return {
    elements,
    parents,
    visuals,
    endpointList,
    endpoints,
    originalToEp,
    processSegments,
    connectionStroke: firstLine.empty() ? null : firstLine.attr("stroke"),
    connectionStrokeWidth: firstLine.empty() ? null : firstLine.attr("stroke-width"),
    couplingAttrs: firstCircle.empty()
      ? null
      : {
          r: firstCircle.attr("r"),
          stroke: firstCircle.attr("stroke"),
          strokeWidth: firstCircle.attr("stroke-width"),
          fill: firstCircle.attr("fill"),
        },
    processStroke: firstPath.empty() ? null : firstPath.attr("stroke"),
    processStrokeWidth: firstPath.empty() ? null : firstPath.attr("stroke-width"),
  };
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
 * Build a fading facsimile of an element from its snapshotted visual data and
 * animate it into `target`. Constructed fresh — never cloned from live DOM,
 * so ghosts can't leak ids or shadow real elements.
 */
function makeElementGhost(
  n2: N2Selection,
  from: Rect,
  visual: ElementVisual | undefined,
  target: Rect,
  duration: number,
  ease: (t: number) => number,
): void {
  const g = n2.append("g").attr("class", "morph-ghost").attr("pointer-events", "none");

  const rect = g
    .append("rect")
    .attr("x", from.x)
    .attr("y", from.y)
    .attr("width", from.width)
    .attr("height", from.height)
    .style("fill", visual?.fill ?? "none")
    .style("stroke", visual?.stroke ?? "#7c828b")
    .style("stroke-width", visual?.strokeWidth ?? 1);
  if (visual?.rx) rect.attr("rx", visual.rx).attr("ry", visual.rx);
  if (visual?.dash) rect.style("stroke-dasharray", visual.dash);
  rect.transition().duration(duration).ease(ease).attr("x", target.x).attr("y", target.y).attr("width", target.width).attr("height", target.height);

  if (visual?.label) {
    const text = g
      .append("text")
      .attr("x", from.x + from.width / 2)
      .attr("y", from.y + from.height / 2)
      .attr("text-anchor", "middle")
      .attr("dominant-baseline", "central")
      .text(visual.label.text);
    if (visual.label.fill) text.style("fill", visual.label.fill);
    if (visual.label.fontFamily) text.style("font-family", visual.label.fontFamily);
    if (visual.label.fontSize) text.style("font-size", visual.label.fontSize);
    if (visual.label.fontWeight) text.style("font-weight", visual.label.fontWeight);
    text
      .transition()
      .duration(duration)
      .ease(ease)
      .attr("x", target.x + target.width / 2)
      .attr("y", target.y + target.height / 2);
  }

  g.transition().duration(duration).ease(ease).style("opacity", 0).remove();
}

/**
 * FLIP-style morph of a freshly redrawn diagram, choreographed so nothing
 * flashes: departing content leaves as fading facsimiles of itself, surviving
 * elements carry the motion, rerouted connections glide (merging into and
 * fanning out of collapsed cells), and appearance changes crossfade.
 */
export function morphDiagram(n2: N2Selection, prev: DiagramGeometry, next: DiagramGeometry, duration: number): void {
  const ease = appleEase;
  n2.selectAll(".morph-ghost").interrupt().remove();

  // Choreography: outgoing clears quickly, surviving elements carry the
  // motion, entering content cascades in behind them
  const exitMs = duration * 0.6;
  const fadeInDelay = duration * 0.3;
  const fadeInMs = duration * 0.55;

  // Entering elements cascade along the diagonal (nearest first)
  const enterDelay = new Map<string, number>();
  [...next.elements.keys()]
    .filter((id) => !prev.elements.has(id))
    .sort((a, b) => {
      const ra = next.elements.get(a)!;
      const rb = next.elements.get(b)!;
      return ra.x + ra.y - (rb.x + rb.y);
    })
    .forEach((id, i) => enterDelay.set(id, Math.min(i * 14, 120)));

  // --- Element rects and labels ---
  n2.selectAll<SVGRectElement, unknown>("g.element-group > rect[id]").each(function () {
    const id = this.id;
    const nextRect = next.elements.get(id);
    if (!nextRect) return;

    const rect = d3.select(this);
    const text = this.parentNode ? d3.select(this.parentNode as SVGGElement).select<SVGTextElement>("text.element-text") : null;
    const hasLabel = text !== null && !text.empty();
    const prevRect = prev.elements.get(id);
    const prevVisual = prev.visuals.get(id);

    const startFrom = (from: Rect, fadeIn: boolean, delay: number) => {
      // Position and opacity must share ONE transition — a second default-name
      // transition on the same node cancels the first
      if (fadeIn) rect.style("opacity", 0);
      rect
        .attr("x", from.x)
        .attr("y", from.y)
        .attr("width", from.width)
        .attr("height", from.height)
        .transition()
        .delay(delay)
        .duration(duration)
        .ease(ease)
        .attr("x", nextRect.x)
        .attr("y", nextRect.y)
        .attr("width", nextRect.width)
        .attr("height", nextRect.height)
        .style("opacity", 1);
      if (text && hasLabel) {
        const finalX = Number(text.attr("x"));
        const finalY = Number(text.attr("y"));
        // The label's baseline offset from the box center is layout-independent
        const offsetY = finalY - (nextRect.y + nextRect.height / 2);
        text
          .attr("x", from.x + from.width / 2)
          .attr("y", from.y + from.height / 2 + offsetY)
          .transition()
          .delay(delay)
          .duration(duration)
          .ease(ease)
          .attr("x", finalX)
          .attr("y", finalY);
        if (fadeIn) {
          // Named transition so the fade runs independently of the position
          // tween: the label rides its box but only reads once it has settled
          text.style("opacity", 0);
          text.transition("fade").delay(delay + fadeInDelay).duration(fadeInMs).ease(ease).style("opacity", 1);
        }
      }
    };

    if (prevRect) {
      if (!sameRect(prevRect, nextRect)) startFrom(prevRect, false, 0);

      // Appearance crossfades for containers switching collapsed state:
      const prevHadLabel = prevVisual?.label != null;
      if (hasLabel && !prevHadLabel && text) {
        // Collapsing — the cell's solid fill and label ease in over the shrink
        rect.style("fill-opacity", 0);
        rect.transition("fill").delay(fadeInDelay * 0.5).duration(fadeInMs).ease(ease).style("fill-opacity", 1);
        text.style("opacity", 0);
        text.transition("fade").delay(fadeInDelay * 0.5).duration(fadeInMs).ease(ease).style("opacity", 1);
      } else if (!hasLabel && prevHadLabel) {
        // Expanding — the old collapsed cell (fill + label) grows with the
        // group while fading away, revealing the children underneath
        makeElementGhost(n2, prevRect, prevVisual, nextRect, exitMs, ease);
      }
    } else {
      // Entering: grow out of the collapsed ancestor's previous cell
      const delay = enterDelay.get(id) ?? 0;
      const origin = ancestorBox(id, next.parents, prev.elements);
      if (origin) {
        startFrom(origin, true, delay);
      } else {
        rect.style("opacity", 0).transition().delay(delay + fadeInDelay).duration(fadeInMs).ease(ease).style("opacity", 1);
        if (text && hasLabel) {
          text.style("opacity", 0).transition().delay(delay + fadeInDelay).duration(fadeInMs).ease(ease).style("opacity", 1);
        }
      }
    }
  });

  // Exiting elements leave as faithful fading facsimiles shrinking into
  // their collapsed ancestor's new cell
  for (const [id, prevRect] of prev.elements) {
    if (next.elements.has(id)) continue;
    const target = ancestorBox(id, prev.parents, next.elements) ?? prevRect;
    makeElementGhost(n2, prevRect, prev.visuals.get(id), target, exitMs, ease);
  }

  // --- Connections and coupling points (DOM order matches endpointList) ---
  // A rendered line is "the same connection" when it carries any of the same
  // underlying data connections — rerouted lines glide instead of crossfading.
  const nextRenderedToOriginals = new Map<string, string[]>();
  for (const [orig, ep] of next.originalToEp) {
    const key = epKey(ep);
    const list = nextRenderedToOriginals.get(key);
    if (list) list.push(orig);
    else nextRenderedToOriginals.set(key, [orig]);
  }
  const prevEpForRendered = (key: string): ConnectionEndpoints | null => {
    for (const orig of nextRenderedToOriginals.get(key) ?? []) {
      const ep = prev.originalToEp.get(orig);
      if (ep) return ep;
    }
    return null;
  };

  const polylines = n2.select("#connections").selectAll<SVGPolylineElement, unknown>("polyline").nodes();
  const circles = n2.select("#coupling").selectAll<SVGCircleElement, unknown>("circle").nodes();
  next.endpointList.forEach((ep, i) => {
    const line = polylines[i] ? d3.select(polylines[i]) : null;
    const circle = circles[i] ? d3.select(circles[i]) : null;
    // Same rendered line, or the line a rerouted connection came from
    const from = prev.endpoints.get(epKey(ep)) ?? prevEpForRendered(epKey(ep));
    if (from) {
      if (pointsOf(from) !== pointsOf(ep)) {
        line?.attr("points", pointsOf(from)).transition().duration(duration).ease(ease).attr("points", pointsOf(ep));
        circle
          ?.attr("cx", from.xMid)
          .attr("cy", from.yMid)
          .transition()
          .duration(duration)
          .ease(ease)
          .attr("cx", ep.xMid)
          .attr("cy", ep.yMid);
      }
    } else {
      // Genuinely new routing: appears behind the element motion
      line?.style("opacity", 0).transition().delay(fadeInDelay).duration(fadeInMs).ease(ease).style("opacity", 1);
      circle?.style("opacity", 0).transition().delay(fadeInDelay).duration(fadeInMs).ease(ease).style("opacity", 1);
    }
  });

  // Exiting rendered lines: if their data connections moved to another line,
  // glide there while fading (several child lines visibly merge into the
  // aggregated one); if the connection is now fully hidden, fade in place.
  const nextEpForPrevRendered = (key: string): ConnectionEndpoints | null => {
    for (const [orig, pep] of prev.originalToEp) {
      if (epKey(pep) !== key) continue;
      const nep = next.originalToEp.get(orig);
      if (nep) return nep;
    }
    return null;
  };

  for (const ep of prev.endpointList) {
    if (next.endpoints.has(epKey(ep))) continue;
    const movedTo = nextEpForPrevRendered(epKey(ep));
    const ghostLine = n2
      .select("#connections")
      .append("polyline")
      .attr("class", "morph-ghost")
      .attr("points", pointsOf(ep))
      .attr("fill", "none")
      .attr("stroke", prev.connectionStroke ?? "#7c828b")
      .attr("stroke-width", prev.connectionStrokeWidth ?? 1)
      .attr("pointer-events", "none");
    const ghostCircle = prev.couplingAttrs
      ? n2
          .select("#coupling")
          .append("circle")
          .attr("class", "morph-ghost")
          .attr("cx", ep.xMid)
          .attr("cy", ep.yMid)
          .attr("r", prev.couplingAttrs.r)
          .attr("stroke", prev.couplingAttrs.stroke)
          .attr("stroke-width", prev.couplingAttrs.strokeWidth)
          .attr("fill", prev.couplingAttrs.fill)
          .attr("pointer-events", "none")
      : null;

    if (movedTo) {
      ghostLine.transition().duration(duration).ease(ease).attr("points", pointsOf(movedTo)).style("opacity", 0).remove();
      ghostCircle
        ?.transition()
        .duration(duration)
        .ease(ease)
        .attr("cx", movedTo.xMid)
        .attr("cy", movedTo.yMid)
        .style("opacity", 0)
        .remove();
    } else {
      ghostLine.transition().duration(exitMs * 0.75).ease(ease).style("opacity", 0).remove();
      ghostCircle?.transition().duration(exitMs * 0.75).ease(ease).style("opacity", 0).remove();
    }
  }

  // --- Process lines: glide when the segment structure matches, else crossfade ---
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
    // Old routing fades out while the new one fades in behind the motion
    for (const seg of prev.processSegments) {
      n2.select("#processes")
        .append("path")
        .attr("class", "morph-ghost")
        .attr("d", seg)
        .attr("fill", "none")
        .attr("stroke", prev.processStroke ?? "#7c828b")
        .attr("stroke-width", prev.processStrokeWidth ?? 1)
        .attr("pointer-events", "none")
        .transition()
        .duration(exitMs * 0.75)
        .ease(ease)
        .style("opacity", 0)
        .remove();
    }
    for (const node of paths) {
      d3.select(node).style("opacity", 0).transition().delay(fadeInDelay).duration(fadeInMs).ease(ease).style("opacity", 1);
    }
  }
}
