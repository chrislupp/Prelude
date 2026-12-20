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
import type { N2Data, N2Element } from "mdo-n2";
import { captureGeometry, morphDiagram } from "./diagramMorph";
import { drawContainerTabs, recolorForDarkCanvas, styleContainerBoundaries } from "./diagramStyle";
import { dropSlot, previewModel, relocate, type DropSlot } from "./elementMove";
import { walkVisibleElements } from "./elementTree";

type Layer = d3.Selection<SVGGElement, unknown, null, undefined>;

/** A temporary drawing beside the original. The original stays mounted for
 * hit testing, the arrow marker definition and an exact rollback on cancel. */
function lift(svg: SVGSVGElement, live: Layer, data: N2Data, moving: N2Element, accent: string) {
  const camera = d3.zoomTransform(svg);
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const overlay = d3.select(svg).append("g").attr("class", "element-drag")
    .attr("aria-hidden", "true").attr("pointer-events", "none").attr("transform", camera.toString());
  const preview = overlay.append("g").attr("class", "move-preview");
  const floating = overlay.append("g").attr("class", "moving-element");
  const subtree = new Set(walkVisibleElements([moving]).map(({ el }) => el.id));
  const belongs = function (this: SVGGElement) {
    return subtree.has(this.dataset.elementId ?? this.dataset.groupId ?? "");
  };
  const visuals = "g.element-group, g.group-name-tab";
  live.selectAll<SVGGElement, unknown>(visuals).filter(belongs).each(function () {
    floating.node()!.appendChild(this.cloneNode(true));
  });
  floating.selectAll("[id]").attr("id", null);
  const ring = floating.append("rect").attr("x", moving.x - 3).attr("y", moving.y - 3)
    .attr("width", moving.width + 6).attr("height", moving.height + 6).attr("rx", moving.radius + 3)
    .attr("fill", "none").attr("stroke-width", 2).attr("vector-effect", "non-scaling-stroke");
  let geometry = captureGeometry(data, live);
  live.attr("opacity", 0);
  svg.classList.add("dragging-element");

  let slot: DropSlot | null | undefined;
  let dx = 0, dy = 0;
  function update(next: DropSlot | null, x: number, y: number) {
    dx = x / camera.k;
    dy = y / camera.k;
    floating.attr("transform", `translate(${dx},${dy})`);
    if (slot !== undefined && next?.parentId === slot?.parentId && next?.index === slot?.index) return slot;

    const model = previewModel(data);
    if (next && !relocate(model.disciplines, moving.id, next.parentId, next.index)) next = null;
    slot = next;
    // Re-layout only on a change of gap. Reuse the editor's layout morph so
    // bands, processes and group boundaries follow the neighbouring cells.
    // mdo-n2 finds its layers by id. Keep them outside the document until
    // its queries are complete so the original drawing cannot win a lookup.
    preview.remove();
    preview.selectAll("*").interrupt().remove();
    model.createDiagram(0, 0, preview);
    styleContainerBoundaries(preview, model);
    if (model.isDarkMode) recolorForDarkCanvas(preview, model);
    const target = captureGeometry(model, preview);
    const duration = 150;
    if (!reduced) morphDiagram(preview, geometry, target, duration);
    overlay.node()!.insertBefore(preview.node()!, floating.node());
    drawContainerTabs(preview, model, reduced ? undefined : { prev: geometry, next: target, duration });
    geometry = target;
    preview.selectAll<SVGGElement, unknown>(visuals).filter(belongs).attr("opacity", 0.3);
    preview.selectAll("[id]").attr("id", null);
    if (slot) {
      const box = target.elements.get(moving.id)!;
      preview.append("rect").attr("class", "move-slot").attr("x", box.x - 3).attr("y", box.y - 3)
        .attr("width", box.width + 6).attr("height", box.height + 6).attr("rx", moving.radius + 3)
        .attr("fill", "none").attr("stroke", accent).attr("stroke-width", 2)
        .attr("stroke-dasharray", "5 3").attr("vector-effect", "non-scaling-stroke");
    }
    ring.attr("stroke", slot ? accent : "var(--color-error-400)");
    return slot;
  }

  function remove() {
    overlay.selectAll("*").interrupt();
    overlay.remove();
    live.attr("opacity", null);
    svg.classList.remove("dragging-element");
  }
  function rebound() {
    if (reduced) return remove();
    if (slot) update(null, dx * camera.k, dy * camera.k);
    ring.attr("stroke", null);
    floating.attr("class", "moving-element returning").transition().duration(460)
      .ease(d3.easeElasticOut.period(0.58))
      .attrTween("transform", () => t => `translate(${dx * (1 - t)},${dy * (1 - t)})`)
      .on("end", remove);
  }
  return { update, remove, rebound };
}

/** One press in Edit. A click, long press, or second finger can win before
 * the drag threshold. Capture only a drag so ordinary taps still click. */
export function trackElementDrag(
  down: PointerEvent, live: Layer, data: N2Data, moving: N2Element, accent: string,
  cancelPress: (dragged: boolean) => void, commit: (slot: DropSlot) => void,
) {
  const svg = live.node()!.ownerSVGElement!;
  const camera = d3.zoomTransform(svg);
  const listeners = new AbortController();
  const options = { capture: true, signal: listeners.signal };
  let drawing: ReturnType<typeof lift> | undefined;

  function cleanup() {
    if (listeners.signal.aborted) return;
    listeners.abort();
    cancelPress(!!drawing);
    if (svg.hasPointerCapture?.(down.pointerId)) svg.releasePointerCapture(down.pointerId);
  }
  function cancel() {
    cleanup();
    drawing?.remove();
  }
  function position(event: PointerEvent) {
    const rect = svg.getBoundingClientRect();
    const [x, y] = camera.invert([event.clientX - rect.left, event.clientY - rect.top]);
    const hit = document.elementFromPoint(event.clientX, event.clientY);
    const outside = (hit && !svg.contains(hit)) || (rect.width && (event.clientX < rect.left ||
      event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom));
    const slot = outside ? null : dropSlot(data.disciplines, moving, x, y, camera.k);
    return drawing!.update(slot, event.clientX - down.clientX, event.clientY - down.clientY);
  }
  function move(event: PointerEvent) {
    if (event.pointerId !== down.pointerId) return;
    if (d3.zoomTransform(svg) !== camera) return cancel();
    if (!drawing) {
      if (Math.hypot(event.clientX - down.clientX, event.clientY - down.clientY) < (down.pointerType === "mouse" ? 5 : 9)) return;
      cancelPress(true);
      svg.setPointerCapture?.(down.pointerId);
      drawing = lift(svg, live, data, moving, accent);
    }
    position(event);
  }
  function end(event: PointerEvent) {
    if (event.pointerId !== down.pointerId) return;
    cleanup();
    if (!drawing) return;
    if (d3.zoomTransform(svg) !== camera) return drawing.remove();
    const slot = position(event);
    if (!slot) return drawing.rebound();
    drawing.remove();
    commit(slot);
  }
  function escape(event: KeyboardEvent) {
    if (event.key !== "Escape" || !drawing) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    cleanup();
    drawing.rebound();
  }
  window.addEventListener("pointermove", move, options);
  window.addEventListener("pointerup", end, options);
  window.addEventListener("pointerdown", cancel, options);
  window.addEventListener("pointercancel", cancel, options);
  window.addEventListener("blur", cancel, { signal: listeners.signal });
  window.addEventListener("keydown", escape, options);
  return cancel;
}
