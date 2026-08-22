// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import type { N2Input } from "mdo-n2";

/**
 * The diagram on the landing page: an aerostructural wing problem, the example
 * every MDO course opens with. Aerodynamics and structures are coupled both
 * ways — lift forward, displacement back — which is the one thing an N2 chart
 * exists to show and the reason a feedback link sits below the diagonal.
 *
 * This is a real Prelude file. It is the same JSON the docs walk through in
 * "Diagram file format", and the page renders it through mdo-n2, the library
 * the app itself draws with, so the hero is the product's own output.
 */
export const HERO_DIAGRAM: N2Input = {
  disciplines: [
    {
      id: "opt",
      name: "Optimizer",
      type: "driver",
      inputs: ["range", "stress"],
      outputs: ["twist", "thickness"],
    },
    {
      id: "aero",
      name: "Aerodynamics",
      type: "explicit",
      inputs: ["twist", "displacement"],
      outputs: ["lift", "drag"],
    },
    {
      id: "struct",
      name: "Structures",
      type: "implicit",
      inputs: ["thickness", "lift"],
      outputs: ["displacement", "stress", "mass"],
    },
    {
      id: "perf",
      name: "Performance",
      type: "explicit",
      inputs: ["drag", "mass"],
      outputs: ["range"],
    },
  ],
  connections: [
    { source: "opt.twist", sink: "aero.twist" },
    { source: "opt.thickness", sink: "struct.thickness" },
    { source: "aero.lift", sink: "struct.lift" },
    { source: "struct.displacement", sink: "aero.displacement" },
    { source: "aero.drag", sink: "perf.drag" },
    { source: "struct.mass", sink: "perf.mass" },
    { source: "perf.range", sink: "opt.range" },
    { source: "struct.stress", sink: "opt.stress" },
  ],
};
