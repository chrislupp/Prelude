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
import { convert, N2Data, N2Element, validateInput } from "mdo-n2";
import { BUILTIN_ELEMENT_TEMPLATES } from "../builtinTemplates";
import { canPlaceWithDefaults, configurationError, resolveConfiguration, type Choices } from "../configuration";
import { applyInterface, configurationOf, connectionError } from "../configuredElements";
import { applyExtraFields, serializeN2Data } from "../diagramFile";
import { copyTemplate } from "../templateMetadata";

const template = (name: string) => BUILTIN_ELEMENT_TEMPLATES.find((t) => t.name === name)!;
const resolve = (name: string, choices: Choices = {}) => resolveConfiguration(template(name), choices);
function setup(name: string, choices: Choices = {}) {
  const result = resolve(name, choices);
  expect(result.errors).toEqual([]);
  return result;
}

describe("Philote built-ins", () => {
  it.each([
    ["Scirocco", 5],
    ["Scirocco Kulfan", 5],
    ["Bora", 6],
    ["Zephyr Mesh", 4],
    ["Zephyr VLM", 30],
    ["Perseus", 26],
  ] as const)("ships %s as a configurable explicit discipline", (name, count) => {
    expect(template(name).type).toBe("explicit");
    expect(configurationOf(template(name))?.options).toHaveLength(count);
    expect(Object.isFrozen(configurationOf(template(name))?.options)).toBe(true);
    expect(canPlaceWithDefaults(template(name))).toBe(true);
  });

  it("sizes Scirocco without initial geometry and validates any supplied geometry", () => {
    const coords = '{"x":[1,0.5,0,1],"z":[0,0.1,0,0]}';
    const empty = setup("Scirocco");
    expect(empty.options).toEqual({ npanel: 199, warm_start: false });
    expect(empty.shapes.x).toEqual([400]);
    expect(resolve("Scirocco", { naca: "12" }).errors).toHaveLength(1);
    expect(resolve("Scirocco", { naca: "0012", coordinates: coords }).errors).toHaveLength(1);
    expect(resolve("Scirocco", { coordinates: '{"x":[1],"z":[]}' }).errors).toHaveLength(1);
    const aero = setup("Scirocco", { naca: "0012" });
    expect(aero.options).toMatchObject({ naca: "0012", npanel: 199, warm_start: false });
    expect(aero.inputs).toEqual(["x", "alpha", "Re", "Ma"]);
    expect(aero.outputs).toEqual(["cl", "cd", "cm"]);
    const geometry = setup("Scirocco Kulfan", { n_cst_upper: "9", n_cst_lower: "3" });
    expect(geometry.shapes).toMatchObject({
      cst_upper: [9],
      cst_lower: [3],
      x: [402],
      smoothness_upper: [7],
      smoothness_lower: [1],
    });
    const source = new N2Element("Shape", "shape", "explicit");
    const target = new N2Element("Flow", "flow", "explicit");
    applyInterface(source, geometry, {});
    applyInterface(target, aero, {});
    expect(connectionError(source, target, "x", "x")).toMatch(/Shapes differ/);
    const flow = setup("Scirocco", { npanel: "200" });
    applyInterface(target, flow, {});
    expect(connectionError(source, target, "x", "x")).toBeUndefined();
    expect(setup("Scirocco", { coordinates: coords, npanel: "200" }).shapes.x).toEqual([402]);
    expect(resolve("Scirocco Kulfan", { npanel: "199" }).errors[0]).toMatch(/even/);
  });

  it("keeps boundary layer, corrections and control deflections independent", () => {
    const base = setup("Bora");
    expect(base.shapes.upper_weights).toEqual([8]);
    expect(base.inputs).not.toContain("mach");
    expect(base.outputs).toHaveLength(6);
    const bl = setup("Bora", { include_boundary_layer: "true" });
    expect(bl.outputs).toHaveLength(12);
    expect(bl.shapes.lower_ue_over_vinf).toEqual([32]);
    expect(bl.outputs).not.toContain("mach_dd");
    const hinges = { control_surface_hinge_points: "0.5, 0.75 0.85" };
    expect(resolve("Bora", hinges).errors).toHaveLength(1);
    expect(setup("Bora", { ...hinges, include_corrections: "true" }).shapes.control_surface_deflections).toEqual([3]);
    expect(resolve("Bora", { include_corrections: "true", control_surface_hinge_points: "1.2" }).errors).toHaveLength(
      1,
    );
  });

  it("connects the flat mesh to named surfaces and sizes each panel and mirrored strip field", () => {
    const mesh = setup("Zephyr Mesh", { nx: "2", ny: "4" });
    expect(mesh.shapes).toMatchObject({ eta: [5], twist: [5], mesh: [45] });
    const aero = setup("Zephyr VLM", {
      surface_names: "wing,tail",
      surface_nx: "2,1",
      surface_ny: "4,2",
      surface_y_duplicated: "yes,no",
      panel_outputs: "true",
      strip_loads: "true",
      profile_drag: "{}",
    });
    expect(aero.inputs).toEqual(expect.arrayContaining(["airspeed", "kinematic_viscosity"]));
    expect(aero.shapes).toMatchObject({
      wing: [45],
      tail: [18],
      wing_circulation: [8],
      wing_span_loading: [4],
      tail_induced_velocity: [6],
      tail_coefficients: [6],
      wing_mirror_strip_force: [12],
      tail_strip_moment: [6],
      CDp: [1],
    });
    expect(aero.outputs).not.toContain("tail_mirror_strip_force");
  });

  const controls = '[{"name":"flap","surface":"Wing","span_start":0,"span_end":1,"hinge":0.7}]';
  it("exposes control geometry, hinge, stability and mode outputs", () => {
    const aero = setup("Zephyr VLM", {
      controls,
      control_geometry_inputs: "true",
      stability_outputs: "true",
      dynamic_modes: "true",
      outputs: "Ch_flap,hinge_moment_flap,Fx,CY_far",
    });
    expect(aero.inputs).toEqual(expect.arrayContaining(["mass", "pitch_attitude", "control_flap"]));
    expect(aero.shapes).toMatchObject({
      Wing_flap_hinge: [2],
      Wing_flap_gain: [1],
      stability_control_flap: [6],
      stability_alpha: [6],
      neutral_point_x: [1],
      static_margin: [1],
      lateral_eigenvalues_imag: [4],
      longitudinal_eigenvalues_real: [4],
    });
    expect(aero.outputs).toContain("hinge_moment_flap");
    expect(aero.outputs).not.toContain("CL");
  });

  it("moves solved and mixed controls to outputs and adds trim targets and gradient-only outputs", () => {
    const trim = JSON.stringify({
      variables: ["alpha", "control_pitch"],
      balances: [{ quantity: "CL" }, { quantity: "My", target_input: "pitch" }],
      mixer: { commands: ["control_pitch"], surfaces: ["flap"], matrix: [[1]] },
    });
    const aero = setup("Zephyr VLM", { controls, trim, analysis_outputs: "CD", analysis_gradients: '{"CL":["mach"]}' });
    expect(aero.outputs.sort()).toEqual(["CD", "CL", "alpha", "control_flap", "control_pitch"]);
    expect(aero.inputs).not.toContain("alpha");
    expect(aero.inputs).not.toContain("control_flap");
    expect(aero.inputs).toEqual(expect.arrayContaining(["trim_target_CL", "pitch", "external_Fz", "external_Mx"]));
  });

  it("rejects incompatible, malformed or oversized surface setups", () => {
    const invalid: Choices[] = [
      { surface_names: "a,b", num_surfaces: "1" },
      { controls: "{" },
      { surface_names: "alpha" },
      { profile_drag: "{}" },
      { y_symmetry: "symmetric" },
      { analysis_mode: "full", strip_loads: "true" },
      { num_surfaces: "4096", panel_outputs: "true" },
      { surface_nx: "1e28" },
    ];
    for (const choices of invalid) expect(resolve("Zephyr VLM", choices).errors.length).toBeGreaterThan(0);
    expect(setup("Zephyr VLM", { y_symmetry: "symmetric", fixed_inputs: "Wing" }).inputs).toContain("Wing");
  });

  it("derives Perseus design, polar, mesh, CST, stress and failure blocks", () => {
    const base = setup("Perseus");
    expect(base.inputs).toContain("member:mesh");
    expect(base.inputs).toContain("airfoil:cl_alpha");
    expect(base.outputs).toEqual([]);
    const model = setup("Perseus", {
      design_groups:
        '{"g":{"nodes":[1,2],"stiffness_props":[1,2],"mass_props":[1],"inertia_props":[2],"point_masses":[0],"point_inertias":[0]}}',
      members:
        '{"wing":{"method":"vlm","bora":true},"tail":{"method":"strip","airfoils":{"foil":{}}},"body":{"method":"structure"}}',
      elements: '{"1":{"member":"wing"},"2":{"member":"wing"},"3":{"member":"tail"},"4":{"member":"body"}}',
      failure: '{"recovery_points":3,"members":["wing"]}',
      outputs: '{"failure":true,"lift":true,"drag":true,"strain_energy":true,"failure_ks":true,"failure_qr":true}',
    });
    expect(model.options.freestream_axis).toBe("x");
    expect(model.inputs).toEqual(expect.arrayContaining(["wing:mesh", "wing:cst", "tail:mesh", "foil:cl0"]));
    expect(model.inputs).not.toContain("body:mesh");
    expect(model.shapes["wing:mesh"]).toBeUndefined();
    expect(model.shapes).toMatchObject({
      "g:nodes": [6],
      "g:stiffness": [20],
      "g:mass": [3],
      "g:inertia": [3],
      "g:point_masses": [4],
      "g:point_inertia": [6],
      stress_recovery: [216],
      failure: [6],
    });
    expect(model.outputs).toEqual(["strain_energy", "failure_qr", "failure_ks", "lift", "drag", "failure"]);
  });

  it("selects trim, inertia relief and section lift in the supported modes", () => {
    const trim = '{"controls":["pitch"],"initial":[0],"constraints":[{"component":"Fz"}]}';
    const model = setup("Perseus", { analysis_mode: "trim", trim, inertia_relief: '{"enabled":true}' });
    expect(model.outputs).toHaveLength(7);
    expect(model.outputs).toContain("trim:pitch");
    expect(model.outputs).toContain("inertia_relief:angular_az");
    expect(resolve("Perseus", { analysis_mode: "trim", trim, outputs: '{"drag":true}' }).errors).toHaveLength(1);
    const vlm = setup("Perseus", {
      members: '{"wing":{"method":"vlm"}}',
      elements: '{"0":{},"1":{}}',
      failure: '{"recovery":"equilibrium_endpoints","recovery_points":3}',
      section_lift: '{"members":{"wing":{"cl_min":-1,"cl_max":1}}}',
      outputs: '{"section_lift_ks":true}',
    });
    expect(vlm.inputs).not.toContain("airfoil:cl0");
    expect(vlm.shapes.stress_recovery).toEqual([24]);
    expect(vlm.outputs).toEqual(["section_lift_ks"]);
  });

  it("restores the setup on a renamed diagram copy and rejects unknown setup keys", () => {
    const data = new N2Data();
    const copy = copyTemplate(template("Perseus"), "structure", "Structure");
    const el = new N2Element("Beam", "beam", "explicit");
    el.templateId = copy.id;
    const options = { members: '{"wing":{"method":"vlm","bora":true}}', outputs: '{"lift":true}' };
    applyInterface(el, resolveConfiguration(copy, options), options);
    data.templates.push(copy);
    data.disciplines.push(el);
    const file = JSON.parse(JSON.stringify(serializeN2Data(data)));
    expect(validateInput(file).valid).toBe(true);
    const loaded = convert(file).data;
    applyExtraFields(loaded, file);
    expect(loaded.disciplines[0].inputs).toContain("wing:cst");
    expect(loaded.disciplines[0].outputs).toEqual(["lift"]);
    file.templates[0].configuration.philote = "constructor";
    expect(configurationError(file.templates[0])).toMatch(/Unknown Philote/);
  });
});
