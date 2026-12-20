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

import { check, dict, list, strings, type Dict, type Ports } from "./ports";

// Perseus src/philote.rs, DesignGroupInfo::inputs. One flat block per
// nonempty list, in the same order as the structural design variables.
const blocks = [
  ["stiffness_props", "stiffness", 10],
  ["mass_props", "mass", 3],
  ["nodes", "nodes", 3],
  ["point_masses", "point_masses", 4],
  ["inertia_props", "inertia", 3],
  ["point_inertias", "point_inertia", 6],
] as const;

function entries(value: unknown, key: string) {
  const table = dict(value ?? {}, key);
  return Object.keys(table)
    .sort()
    .map((name) => {
      check(name.trim() && !name.includes("."), "Invalid name in " + key + ".");
      return [name, dict(table[name], key + " " + name)] as const;
    });
}

function flag(obj: Dict, name: string) {
  const value = obj[name] ?? false;
  check(typeof value === "boolean", name + " must be a boolean.");
  return value;
}

// These dictionaries are supplied as JSON. Check nested choices here too,
// so switching to an earlier release cannot generate newer ports.
export function perseus(
  { options: o, input, output, size }: Ports,
  version: "v0.2" | "v0.3" | "v0.4" = "v0.4",
) {
  function unsupported(obj: Dict, ...keys: string[]) {
    for (const key of keys) check(!(key in obj), key + " is unavailable in this Perseus version.");
  }
  for (const [name, group] of entries(o.design_groups, "design_groups")) {
    if (version === "v0.2") unsupported(group, "inertia_props", "point_inertias");
    for (const [field, suffix, width] of blocks) {
      const ids = list(group[field] ?? [], name + " " + field);
      check(
        ids.every((id) => typeof id === "number" && Number.isSafeInteger(id) && id >= 0),
        field + " needs nonnegative integer IDs.",
      );
      if (ids.length) input(name + ":" + suffix, width * ids.length);
    }
  }

  const trim = o.analysis_mode === "trim";
  const relief = flag(dict(o.inertia_relief ?? {}, "inertia_relief"), "enabled");
  const failure = dict(o.failure ?? {}, "failure");
  if (version === "v0.2") unsupported(failure, "recovery_points", "members", "qr_tau");
  if (version !== "v0.4") unsupported(failure, "recovery");
  const endpoints = failure.recovery === "equilibrium_endpoints";
  check(!failure.recovery || endpoints || failure.recovery === "constitutive", "Unknown failure recovery method.");
  check(!endpoints || !relief, "Equilibrium endpoints cannot be used with inertia relief.");

  const members = new Map(entries(o.members, "members"));
  if (!members.size) members.set("member", { method: "strip" });
  const polars = new Set(entries(o.airfoils, "airfoils").map(([name]) => name));
  let strip = false;
  let vlm = false;
  for (const [name, member] of members) {
    if (version === "v0.2") unsupported(member, "mirror");
    if (version !== "v0.4") unsupported(member, "bora", "bora_linear_lift_mapping", "kinematic_viscosity");
    const method = member.method ?? "none";
    check(["none", "structure", "strip", "vlm"].includes(String(method)), "Unknown method for " + name + ".");
    if (method === "strip") strip = true;
    if (method === "vlm") vlm = true;
    if (method === "strip" || method === "vlm") input(name + ":mesh", null);
    if (flag(member, "mirror")) {
      check(
        method === "vlm" && !trim && !relief && !endpoints,
        "Mirroring requires static VLM without inertia relief or equilibrium endpoints.",
      );
    }
    check(!relief || !member.frozen_jacobian, "Inertia relief requires exact VLM Jacobians.");
    for (const [foil] of entries(member.airfoils, "airfoils")) polars.add(foil);
  }
  o.freestream_axis ??= vlm ? "x" : "y";
  check(!vlm || o.freestream_axis === "x", "VLM members require freestream_axis x.");
  for (const [name, member] of members) {
    if (flag(member, "bora")) {
      check(member.method === "vlm", "Bora requires a VLM member.");
      // Both mesh and CST lengths are supplied by the upstream mesh generator.
      input(name + ":cst", null);
    } else {
      check(
        !member.bora_linear_lift_mapping && member.kinematic_viscosity == null,
        "Bora settings require bora on " + name + ".",
      );
    }
  }
  if (strip) {
    if (!polars.size) polars.add("airfoil");
    for (const foil of [...polars].sort()) {
      for (const parameter of ["cl0", "cl_alpha", "cd0", "cm0"]) input(foil + ":" + parameter);
    }
  }

  // A diagram can describe the interface before the beam model is supplied.
  // Leave model-dependent widths open until its element count is known.
  const elements = entries(o.elements, "elements");
  check(!o.elements || elements.length, "Perseus needs at least one element.");
  const counts = new Map<string, number>();
  for (const [, el] of elements) {
    if (el.member === undefined) continue;
    check(typeof el.member === "string" && members.has(el.member), "Each element must name a known member.");
    counts.set(el.member, (counts.get(el.member) ?? 0) + 1);
  }
  if (elements.length && !counts.size && members.size === 1) counts.set([...members.keys()][0], elements.length);
  check(!elements.length || counts.size === members.size, "Assign elements to every named member.");
  const points = failure.recovery_points ?? 1;
  check(
    typeof points === "number" && Number.isInteger(points) && points >= 1 && points <= 64,
    "recovery_points must be an integer from 1 to 64.",
  );
  const terms = endpoints || failure.recovery_points == null ? 4 : 18;
  size("stress_recovery", elements.length ? terms * points * elements.length : null);
  let rows = elements.length;
  if (failure.members != null) {
    const selected = new Set(strings(failure.members, "failure.members"));
    check(selected.size && [...selected].every((name) => members.has(name)), "Select known failure members.");
    rows = [...selected].reduce((n, name) => n + (counts.get(name) ?? 0), 0);
  }

  if (trim) {
    const spec = dict(o.trim, "trim");
    const controls = strings(spec.controls, "trim.controls");
    check(
      controls.length >= 1 &&
        controls.length <= 6 &&
        controls.every((name) => /^[a-zA-Z0-9_]+$/.test(name)) &&
        list(spec.initial, "trim.initial").length === controls.length &&
        list(spec.constraints, "trim.constraints").length === controls.length,
      "Use 1–6 trim controls with one initial value and constraint each.",
    );
    for (const control of controls) output("trim:" + control);
  } else check(!o.trim, "Set analysis_mode to trim to use trim options.");
  if (relief) {
    for (const name of ["ax", "ay", "az", "angular_ax", "angular_ay", "angular_az"]) output("inertia_relief:" + name);
  }

  const selected = dict(o.outputs ?? {}, "outputs");
  if (version === "v0.2") unsupported(selected, "lift", "drag", "failure");
  if (version !== "v0.4") unsupported(selected, "section_lift_ks");
  if (trim || relief || endpoints) {
    check(
      !selected.failure && !selected.lift && !selected.drag,
      "Vector failure, lift and drag require static constitutive recovery without inertia relief.",
    );
  }
  check(
    !endpoints || (failure.members == null && failure.qr_tau == null),
    "Equilibrium endpoints cannot use failure members or qr_tau.",
  );
  if (selected.section_lift_ks) {
    check(
      (trim || endpoints) && !relief,
      "section_lift_ks requires trim or equilibrium endpoints without inertia relief.",
    );
    const limits = entries(dict(o.section_lift, "section_lift").members, "section_lift.members");
    check(
      limits.length &&
        limits.every(
          ([name, v]) => members.get(name)?.method === "vlm" && Number(v.cl_min) < 0 && Number(v.cl_max) > 0,
        ),
      "Supply cl_min < 0 and cl_max > 0 for the selected VLM members.",
    );
  }
  for (const name of ["strain_energy", "failure_qr", "failure_ks", "lift", "drag", "failure", "section_lift_ks"]) {
    if (flag(selected, name)) output(name, name === "failure" ? rows * points || null : 1);
  }
}
