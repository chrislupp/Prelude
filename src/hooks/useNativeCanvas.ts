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

import { useEffect, useRef, useState, type RefObject } from "react";
import { canMountEditor } from "../utils/desktop";
import { isEditorSurfaceAction, type EditorSurfaceAction, type EditorCanvasGeometry } from "../platform/preludeEditorContract";
export interface CanvasControl { id: string; kind: "insert" | "delete" | "saveGroup" | "collapse"; label: string; action: EditorSurfaceAction }
export const canvasControl = (id: string, kind: CanvasControl["kind"], label: string, action: EditorSurfaceAction) => JSON.stringify({ id, kind, label, action });
/** D3 owns positions/reveal rules. UIKit receives their screen coordinates, never selectors or scripts. */
export function readCanvasControls(svg: SVGSVGElement) {
  const result: (EditorCanvasGeometry["anchors"][number] & { action: EditorSurfaceAction })[] = [];
  for (const node of svg.querySelectorAll<SVGGElement>("[data-native-control]")) {
    if (node.style.display === "none" || node.style.opacity !== "" && Number(node.style.opacity) < 0.5) continue;
    try {
      const value = JSON.parse(node.dataset.nativeControl!) as CanvasControl;
      if (!isEditorSurfaceAction(value.action) || !["insert", "element"].includes(value.action.kind)) continue;
      const rect = (node.querySelector("circle") ?? node).getBoundingClientRect();
      const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
      if (!rect.width || !Number.isFinite(x + y)) continue;
      result.push({ id: value.id, kind: value.kind, label: value.label, x: Math.round(x * 2) / 2, y: Math.round(y * 2) / 2, action: value.action });
    } catch { /* Removed or unfinished D3 node. */ }
  }
  return result;
}
export function useNativeCanvas(svgRef: RefObject<SVGSVGElement | null>, version: string) {
  const [geometry, setGeometry] = useState({ width: 0, height: 0, anchors: [] as EditorCanvasGeometry["anchors"], inspections: [] as EditorCanvasGeometry["inspections"] });
  const current = useRef(version); current.current = version;
  const published = useRef(version);
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || !canMountEditor()) return;
    let frame = 0, live = true;
    const publish = () => {
      frame = 0; if (!live) return;
      const controls = readCanvasControls(svg);
      const anchors = controls.map(({ action: _, ...anchor }) => anchor);
      const inspections: EditorCanvasGeometry["inspections"] = [];
      for (const node of svg.querySelectorAll<SVGGraphicsElement>("[data-native-inspection]")) {
        try {
          const meta = JSON.parse(node.getAttribute("data-native-inspection")!) as { sourceId: string; targetId: string; x: number; y: number };
          const matrix = node.parentElement && (node.parentElement as unknown as SVGGraphicsElement).getScreenCTM();
          if (!matrix) continue;
          const origin = new DOMPoint(meta.x, meta.y).matrixTransform(matrix), rect = node.getBoundingClientRect();
          inspections.push({ sourceId: meta.sourceId, targetId: meta.targetId, x: rect.x, y: rect.y, originX: origin.x, originY: origin.y, pinned: true });
        } catch { /* A scene redraw can remove the old card while measuring. */ }
      }
      const next = { width: window.innerWidth, height: window.innerHeight, anchors, inspections };
      published.current = current.current;
      setGeometry(old => JSON.stringify(old) === JSON.stringify(next) ? old : next);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(publish); };
    const observer = new MutationObserver(schedule); observer.observe(svg, { subtree: true, childList: true, attributes: true });
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule); resize?.observe(svg);
    window.addEventListener("resize", schedule); schedule();
    return () => { live = false; cancelAnimationFrame(frame); observer.disconnect(); resize?.disconnect(); window.removeEventListener("resize", schedule); };
  }, [svgRef, version]);
  return { geometry: published.current === version ? geometry : { ...geometry, anchors: [], inspections: [] }, resolve: (id: string) => {
    const svg = svgRef.current;
    return svg && published.current === current.current ? readCanvasControls(svg).find(control => control.id === id) ?? null : null;
  } };
}
