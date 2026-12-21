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

import { check, dict, list, meshLength, type Ports } from "./ports";
import { perseus } from "./perseus";
import { zephyrVlm } from "./zephyrVlm";

// Files store a stable key, independent of a type's editable name and id.
// Only these local setup functions can run, including for imported diagrams.
export const disciplines = {
  scirocco({ options: o, size }: Ports) {
    // Initial geometry is needed by the solver at runtime. The diagram
    // can already size the geometry input from the panel count alone.
    size("x", 2 * (Number(o.npanel) + 1));
    check(!o.naca || !o.coordinates, "Choose either naca or coordinates, or leave both blank.");
    if (o.naca) {
      check(/^(?:\d{4}|2[1-5]0\d{2})$/.test(String(o.naca)), "Enter four NACA digits or a five-digit 2X0 series.");
    } else if (o.coordinates) {
      const coords = dict(o.coordinates, "coordinates");
      const x = list(coords.x, "coordinates.x");
      const z = list(coords.z, "coordinates.z");
      check(
        x.length >= 4 && x.length === z.length && x.every(Number.isFinite) && z.every(Number.isFinite),
        "Provide equal x and z arrays of at least four numbers.",
      );
    }
  },
  scirocco_kulfan({ options: o, size }: Ports) {
    check(Number(o.npanel) % 2 === 0, "Kulfan needs an even npanel.");
    size("x", 2 * (Number(o.npanel) + 1));
    for (const side of ["upper", "lower"]) {
      const n = Number(o["n_cst_" + side]);
      size("cst_" + side, n);
      size("smoothness_" + side, n - 2);
    }
  },
  bora({ options: o, size, input }: Ports) {
    size("upper_weights", 8);
    size("lower_weights", 8);
    const hinges = String(o.control_surface_hinge_points ?? "")
      .split(/[,\s]+/)
      .filter(Boolean)
      .map(Number);
    if (hinges.length) {
      check(o.include_corrections, "control_surface_hinge_points requires include_corrections.");
      check(
        hinges.every((h) => h >= 0 && h <= 1),
        "Enter hinge locations between 0 and 1.",
      );
      input("control_surface_deflections", hinges.length);
    }
  },
  zephyr_mesh({ options: o, size }: Ports) {
    for (const name of ["chord", "twist", "xle", "yle", "zle", "eta"]) size(name, Number(o.ny) + 1);
    size("mesh", meshLength(Number(o.nx), Number(o.ny)));
  },
  zephyr_vlm_v01: (ports: Ports) => zephyrVlm(ports, "v0.1"),
  zephyr_vlm_v03: (ports: Ports) => zephyrVlm(ports, "v0.3"),
  zephyr_vlm_v06: (ports: Ports) => zephyrVlm(ports, "v0.6"),
  zephyr_vlm: zephyrVlm,
  perseus_beam({ options: o, size }: Ports) {
    const n = Number(o.nel);
    check(Number(o.span) > 0 && Number(o.chord) > 0, "Span and chord must be positive.");
    size("stiffness", 4 * n);
    size("strain", 4 * n);
    size("node_positions", 3 * (n + 1));
    size("mass", 3 * n);
    size("airfoil", 4);
    size("tip_displacement", 6);
  },
  perseus_v02: (ports: Ports) => perseus(ports, "v0.2"),
  perseus_v03: (ports: Ports) => perseus(ports, "v0.3"),
  perseus,
};
