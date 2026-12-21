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

import { check, dict, list, meshLength, strings, type Dict, type Ports } from "./ports";

const coefficients = ["CL", "CD", "CY", "Cl", "Cm", "Cn"];
const loads = ["Fx", "Fy", "Fz", "Mx", "My", "Mz"];
const operating = ["alpha", "beta", "roll_rate", "pitch_rate", "yaw_rate"];

function tokens(value: unknown): string[] {
  if (Array.isArray(value)) return strings(value, "Input list");
  check(typeof value === "string", "Expected a comma-separated list.");
  return value
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function json(value: unknown, name: string): unknown {
  try {
    return JSON.parse(String(value));
  } catch {
    throw new Error("Enter valid JSON for " + name + ".");
  }
}

// The first tag of each distinct Philote setup, independent of the
// version label a user gives a copied interface.
type Interface = "v0.1" | "v0.3" | "v0.6" | "v0.9";

function surfaces(o: Dict, version: Interface) {
  const names = o.surface_names === undefined ? undefined : tokens(o.surface_names);
  const count = Number(o.num_surfaces ?? names?.length ?? 1);
  check(Number.isSafeInteger(count) && count > 0 && count <= 4096, "Use 1–4096 surfaces.");
  check(!names || names.length === count, "surface_names must match num_surfaces.");
  check(!names || new Set(names).size === count, "Use distinct surface names.");
  const series = (key: string) => {
    const values = tokens(o[key] ?? "");
    check(values.length <= count, "Too many values for " + key + ".");
    return values;
  };
  const flags = (key: string) =>
    series(key).map((token) => {
      check(/^(true|false|yes|no|y|n|1|0)$/i.test(token), "Invalid flag for " + key + ".");
      return /^(true|yes|y|1)$/i.test(token);
    });
  const integers = (key: string, min: number) =>
    series(key).map((token) => {
      const n = Number(token);
      check(Number.isSafeInteger(n) && n >= min, "Invalid integer for " + key + ".");
      return n;
    });
  const nx = integers("surface_nx", 1);
  const ny = integers("surface_ny", 1);
  if (version === "v0.1") {
    check(nx.length === count && ny.length === count, "Supply surface_nx and surface_ny for every surface.");
  }
  const mirror = flags("surface_y_duplicated");
  flags("surface_has_wake");
  flags("surface_affected_by_freestream");
  integers("surface_component_index", 0);
  check(
    series("surface_y_duplicate_plane").every((v) => Number.isFinite(Number(v))),
    "Invalid mirror plane.",
  );
  return Array.from({ length: count }, (_, i) => ({
    name: names?.[i] ?? (version === "v0.9" && count === 1 ? "Wing" : "surface_" + i),
    nx: nx[i] ?? 1,
    ny: ny[i] ?? 1,
    mirror: mirror[i],
  }));
}

function controlLayout(o: Dict, layout: ReturnType<typeof surfaces>) {
  const controls = new Set<string>();
  const geometry = new Map<string, number>();
  for (const entry of list(json(o.controls ?? "[]", "controls"), "controls")) {
    const c = dict(entry, "control");
    const surface = layout.find((s) => s.name === c.surface);
    check(surface && typeof c.name === "string" && c.name.trim(), "Each control needs a known surface and a name.");
    const { nx, ny, name } = surface;
    const start = c.span_start,
      end = c.span_end;
    check(
      typeof start === "number" &&
        typeof end === "number" &&
        Number.isInteger(start) &&
        Number.isInteger(end) &&
        start >= 0 &&
        start < end &&
        end <= ny,
      "Invalid span for " + c.name + ".",
    );
    const valid = (h: unknown) => typeof h === "number" && h >= 0 && h <= nx;
    check(
      Array.isArray(c.hinge) ? c.hinge.length === ny + 1 && c.hinge.every(valid) : valid(c.hinge),
      "Invalid hinge for " + c.name + ".",
    );
    controls.add(c.name);
    if (o.control_geometry_inputs) {
      const stem = name + "_" + c.name;
      check(!geometry.has(stem + "_hinge"), "Duplicate control geometry for " + stem + ".");
      geometry.set(stem + "_hinge", ny + 1);
      geometry.set(stem + "_gain", 1);
    }
  }
  return { controls: [...controls].sort(), geometry };
}

// A trim state replaces its prescribed input. A mixer additionally owns
// each physical control it drives. Dimensional balances need all six loads.
function trimPorts(o: Dict, controls: string[]) {
  const trim = dict(json(o.trim ?? '{"enabled":false}', "trim"), "trim");
  const targets: string[] = [];
  const states = new Set<string>();
  check(trim.enabled === undefined || typeof trim.enabled === "boolean", "trim.enabled must be a boolean.");
  if (trim.enabled === false) return { targets, states };
  const variables = strings(trim.variables, "trim.variables");
  const balances = list(trim.balances, "trim.balances");
  check(variables.length && variables.length === balances.length, "Use one balance per trim variable.");
  const physical = controls.map((name) => "control_" + name);
  const mixer = trim.mixer === undefined ? undefined : dict(trim.mixer, "trim.mixer");
  const commands = mixer ? strings(mixer.commands, "mixer.commands") : [];
  for (const name of variables) {
    check(
      !states.has(name) && (operating.includes(name) || physical.includes(name) || commands.includes(name)),
      "Unknown or duplicate trim state " + name + ".",
    );
    states.add(name);
  }
  if (mixer) {
    const mixed = strings(mixer.surfaces, "mixer.surfaces");
    const matrix = list(mixer.matrix, "mixer.matrix");
    check(
      commands.length &&
        mixed.length &&
        new Set(commands).size === commands.length &&
        commands.every((n) => n.startsWith("control_") && states.has(n) && !physical.includes(n)) &&
        matrix.length === mixed.length &&
        matrix.every((row) => Array.isArray(row) && row.length === commands.length),
      "Check mixer commands, surfaces and matrix dimensions.",
    );
    for (const name of mixed) {
      check(controls.includes(name) && !states.has("control_" + name), "Invalid mixed control " + name + ".");
      states.add("control_" + name);
    }
  }
  const quantities = new Set<string>();
  for (const entry of balances) {
    const { quantity, target_input } = dict(entry, "balance");
    check(
      typeof quantity === "string" && !quantities.has(quantity) && [...coefficients, ...loads].includes(quantity),
      "Select distinct force or coefficient balances.",
    );
    quantities.add(quantity);
    check(target_input === undefined || typeof target_input === "string", "Invalid target_input.");
    targets.push(target_input ?? "trim_target_" + quantity);
  }
  if (loads.some((name) => quantities.has(name))) targets.push(...loads.map((name) => "external_" + name));
  return { states, targets };
}

function pairs(value: unknown, key: string) {
  return Object.entries(dict(value ?? {}, key)).flatMap(([output, inputs]) =>
    tokens(inputs).map((input) => ({ output, input })),
  );
}

export function zephyrVlm(
  { options: o, inputs: physicalInputs, input, output }: Ports,
  version: Interface = "v0.9",
) {
  const layout = surfaces(o, version);
  for (const s of layout) input(s.name, meshLength(s.nx, s.ny));
  // Before v0.6 only the mesh inputs vary. The six coefficients and
  // operating conditions are fixed in the definition.
  if (version === "v0.1" || version === "v0.3") return;
  const { controls, geometry } = controlLayout(o, layout);
  const { states, targets } = trimPorts(o, controls);
  for (const name of [...operating, ...controls.map((n) => "control_" + n)]) {
    if (!states.has(name)) input(name);
  }
  for (const [name, width] of geometry) input(name, width);
  for (const name of targets) input(name);

  const profile = o.profile_drag && dict(o.profile_drag, "profile_drag");
  check(
    !profile || profile.enabled === undefined || typeof profile.enabled === "boolean",
    "profile_drag.enabled must be a boolean.",
  );
  const profileEnabled = profile && profile.enabled !== false;
  if (profileEnabled) {
    check(o.strip_loads, "Enable strip_loads to use profile_drag.");
    for (const name of Object.keys(dict(profile.airfoils ?? {}, "profile_drag.airfoils"))) {
      check(
        layout.some((s) => s.name === name),
        "Unknown profile_drag surface " + name + ".",
      );
    }
    input("airspeed");
    input("kinematic_viscosity");
  }

  const inputs = new Set(physicalInputs);
  const fixed = tokens(o.fixed_inputs ?? "");
  const partials = pairs(o.declared_partials, "declared_partials");
  const gradients = pairs(o.analysis_gradients, "analysis_gradients");
  const selective = ["analysis_outputs", "analysis_gradients", "analysis_mode"].some((k) => o[k] !== undefined);
  const image = version === "v0.9" && (o.y_symmetry !== "none" || o.z_symmetry !== "none");
  const ordinary = tokens(o.outputs);
  check(ordinary.length, "Select at least one output.");
  if (selective) {
    check(
      version === "v0.9" || (!controls.length && !states.size),
      "Selective analysis in this release excludes controls and trim.",
    );
    check(
      ordinary.join() === coefficients.join() &&
        !fixed.length &&
        !partials.length &&
        !o.strip_loads &&
        !o.stability_outputs &&
        !o.dynamic_modes &&
        !image,
      "Selective analysis requires default outputs and no fixed inputs, declared partials, strip loads, stability, modes or image planes.",
    );
  }
  const selected = new Set(selective ? tokens(o.analysis_outputs ?? coefficients.join()) : ordinary);
  const allowed = new Set(coefficients);
  if (selective || version === "v0.9") {
    for (const name of ["CDi_near", "CDv", "CL_far", "CY_far", "CDi", "e"]) allowed.add(name);
  }
  if (!selective) for (const name of loads) allowed.add(name);
  if (version === "v0.9") {
    for (const name of controls) {
      allowed.add("Ch_" + name);
      if (!selective) allowed.add("hinge_moment_" + name);
    }
  }
  for (const name of selected) check(allowed.has(name), "Unknown Zephyr output " + name + ".");
  for (const pair of gradients) {
    check(
      inputs.has(pair.input) && (allowed.has(pair.output) || states.has(pair.output)),
      "Unknown analysis gradient pair.",
    );
    selected.add(pair.output);
  }
  for (const name of states) selected.add(name);
  for (const name of fixed) check(inputs.has(name), "Unknown fixed input " + name + ".");
  if (image) {
    check(!o.strip_loads && !selected.has("CDi") && !selected.has("e"), "Image planes exclude strip loads, CDi and e.");
    for (const name of [...layout.map((s) => s.name), ...geometry.keys()]) {
      check(
        fixed.includes(name) || (partials.length && !partials.some((p) => p.input === name)),
        "List " + name + " in fixed_inputs for image symmetry.",
      );
    }
  }
  for (const name of selected) output(name);
  if (o.panel_outputs) {
    for (const { name, nx, ny } of layout) {
      output(name + "_circulation", nx * ny);
      output(name + "_span_loading", ny);
      output(name + "_induced_velocity", 3 * nx * ny);
      output(name + "_coefficients", 6);
    }
  }
  function stripOutput(name: string, width: number) {
    selected.add(name);
    output(name, width);
  }
  if (o.strip_loads) {
    for (const { name, mirror, ny } of layout) {
      for (const stem of mirror ? [name, name + "_mirror"] : [name]) {
        stripOutput(stem + "_strip_force", 3 * ny);
        stripOutput(stem + "_strip_moment", 3 * ny);
      }
    }
    if (profileEnabled) stripOutput("CDp", 1);
  }
  for (const pair of partials) {
    check(
      selected.has(pair.output) && inputs.has(pair.input) && !fixed.includes(pair.input),
      "Invalid declared_partials pair.",
    );
  }
  if (o.stability_outputs) {
    for (const name of operating) output("stability_" + name, 6);
    for (const name of controls) output("stability_control_" + name, 6);
    output("neutral_point_x");
    output("static_margin");
  }
  if (o.dynamic_modes) {
    for (const name of ["mass", "inertia_xx", "inertia_yy", "inertia_zz", "air_density", "gravity", "pitch_attitude"])
      input(name);
    for (const family of ["longitudinal", "lateral"]) {
      output(family + "_eigenvalues_real", 4);
      output(family + "_eigenvalues_imag", 4);
    }
  }
}
