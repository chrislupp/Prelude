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

import { describe, it, expect } from "vitest";
import { spyMatrixFromContent } from "./spyMatrix";

const model = {
  disciplines: [
    { id: "opt", name: "Optimizer", type: "driver", outputs: ["x"], inputs: ["f"] },
    {
      id: "mda",
      name: "MDA",
      type: "group",
      disciplines: [
        { id: "aero", name: "Aero", type: "explicit", inputs: ["x", "u"], outputs: ["L"] },
        { id: "struct", name: "Struct", type: "explicit", inputs: ["L"], outputs: ["u", "f"] },
      ],
    },
  ],
  connections: [
    { source: "opt.x", sink: "aero.x" },
    { source: "aero.L", sink: "struct.L" },
    { source: "struct.u", sink: "aero.u" },
    { source: "struct.f", sink: "opt.f" },
  ],
};

describe("spyMatrixFromContent", () => {
  it("lays the leaves down the diagonal and skips containers", () => {
    const spy = spyMatrixFromContent(JSON.stringify(model))!;
    // opt, aero, struct — the group is a boundary, not a row.
    expect(spy.n).toBe(3);
  });

  it("marks a coupling at row source, column target", () => {
    const spy = spyMatrixFromContent(JSON.stringify(model))!;
    const cells = spy.cells.map(([r, c]) => `${r}>${c}`).sort();
    // Feed-forward above the diagonal, feedback below it.
    expect(cells).toEqual(["0>1", "1>2", "2>0", "2>1"]);
  });

  it("counts a pair once however many variables it carries", () => {
    const twice = structuredClone(model);
    twice.disciplines[0].outputs!.push("y");
    (twice.disciplines[1].disciplines![0].inputs as string[]).push("y");
    twice.connections.push({ source: "opt.y", sink: "aero.y" });
    const spy = spyMatrixFromContent(JSON.stringify(twice))!;
    expect(spy.cells.filter(([r, c]) => r === 0 && c === 1)).toHaveLength(1);
  });

  it("answers null for text that is not a diagram", () => {
    expect(spyMatrixFromContent("not json")).toBeNull();
    expect(spyMatrixFromContent(JSON.stringify({ hello: 1 }))).toBeNull();
  });
});
