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

import { describe, expect, it } from "vitest";
import { canvasControl, readCanvasControls } from "./useNativeCanvas";
import { isNativeEditorState } from "../platform/preludeEditorContract";
import fixture from "../../docs/plans/fixtures/native-editor-surface.json";
function scene() {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const control = document.createElementNS(svg.namespaceURI, "g") as SVGGElement;
  const circle = document.createElementNS(svg.namespaceURI, "circle");
  circle.getBoundingClientRect = () => ({ x: 100, y: 150, width: 14, height: 14 }) as DOMRect;
  svg.append(control); control.append(circle);
  control.dataset.nativeControl = canvasControl("gap-a", "insert", "Insert here", { kind: "insert", targetId: "a", placement: "before" });
  return { svg, control };
}
describe("native controls follow D3 affordances", () => {
  it("retains the insertion target and screen-space center while the SVG visual is hidden", () => {
    const { svg, control } = scene(); control.style.visibility = "hidden";
    expect(readCanvasControls(svg)).toEqual([{ id: "gap-a", kind: "insert", label: "Insert here", x: 107, y: 157, action: { kind: "insert", targetId: "a", placement: "before" } }]);
    control.style.display = "none"; expect(readCanvasControls(svg)).toEqual([]);
    control.style.display = ""; control.style.opacity = "0"; expect(readCanvasControls(svg)).toEqual([]);
  });
  it("does not reuse a revealed insertion target after D3 moves it to another gap", () => {
    const { svg, control } = scene();
    control.dataset.nativeControl = canvasControl("gap-b", "insert", "Insert here", { kind: "insert", targetId: "b", placement: "after" });
    expect(readCanvasControls(svg).find(c => c.id === "gap-a")).toBeUndefined();
    expect(readCanvasControls(svg)[0].action).toEqual({ kind: "insert", targetId: "b", placement: "after" });
    control.remove(); expect(readCanvasControls(svg)).toEqual([]);
  });
  it("validates bounded native geometry and rejects injected actions", () => {
    expect(isNativeEditorState(fixture)).toBe(true);
    expect(isNativeEditorState({ ...fixture, canvas: { ...fixture.canvas, width: Infinity } })).toBe(false);
    const { svg, control } = scene();
    control.dataset.nativeControl = JSON.stringify({ id: "x", kind: "insert", action: { kind: "script", code: "unexpected" } });
    expect(readCanvasControls(svg)).toEqual([]);
  });
});
