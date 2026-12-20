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

/**
 * The specimen diagram every diagram-style preview is drawn from.
 *
 * It is built to be a colour chart rather than a plausible model: between them
 * these eleven elements use all seven element types, so every colour a style sets
 * has something on screen carrying it. The nesting brings out both container
 * boundaries, the collapsed group shows the colour an open one hides behind its
 * boundary, the feedback edges put coupling points above the diagonal as well
 * as below it, and the process visits the cycle twice so its line doubles back
 * instead of running straight down. Nothing here can be styled and not seen.
 *
 * Kept as JSON text because that is what `renderDiagramPreview` reads — the same
 * door a diagram on disk comes through, so a preview cannot drift from a file.
 */
export const STYLE_SAMPLE_DIAGRAM = JSON.stringify({
  disciplines: [
    { id: "opt", name: "Optimizer", type: "driver", inputs: ["f"], outputs: ["x"] },
    {
      id: "cycle",
      name: "Aerostructural",
      type: "group",
      disciplines: [
        { id: "mda", name: "Solver", type: "solver", inputs: ["r"], outputs: ["r"] },
        { id: "aero", name: "Aerodynamics", type: "explicit", inputs: ["x", "u"], outputs: ["L"] },
        { id: "struct", name: "Structures", type: "implicit", inputs: ["L"], outputs: ["u"] },
      ],
    },
    {
      id: "sweep",
      name: "Trade Study",
      type: "group",
      collapsed: true,
      disciplines: [
        { id: "grid", name: "Sample Grid", type: "explicit", inputs: ["x"], outputs: ["s"] },
        { id: "eval", name: "Evaluate", type: "explicit", inputs: ["s"], outputs: ["t"] },
      ],
    },
    {
      id: "post",
      name: "Post",
      type: "partition",
      disciplines: [
        { id: "perf", name: "Performance", type: "explicit", inputs: ["L", "u"], outputs: ["f"] },
        { id: "consts", name: "Constants", type: "datablock", inputs: [], outputs: ["r"] },
      ],
    },
  ],
  connections: [
    { source: "opt.x", sink: "aero.x" },
    { source: "aero.L", sink: ["struct.L", "perf.L"] },
    { source: "struct.u", sink: ["aero.u", "perf.u"] },
    { source: "perf.f", sink: "opt.f" },
    { source: "consts.r", sink: "mda.r" },
    { source: "opt.x", sink: "grid.x" },
  ],
  processes: [
    { steps: ["opt", "mda", "aero", "struct", "mda", "sweep", "perf", "opt"], arrow: true },
  ],
});
