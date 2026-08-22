// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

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
