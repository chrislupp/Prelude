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
import { canPlaceWithDefaults, resolveConfiguration, type Choices } from "../configuration";
import { applyInterface } from "../configuredElements";
import { applyExtraFields, serializeN2Data } from "../diagramFile";
import { elementVersion, setElementVersion } from "../elementVersion";
import { copyTemplate, definitionFor, templateVersions, versionOf } from "../templateMetadata";

const template = (name: string) => BUILTIN_ELEMENT_TEMPLATES.find(t => t.name === name)!;
const release = (name: string, tag: string) => definitionFor(template(name), tag);
function setup(name: string, tag: string, choices: Choices = {}) {
  const result = resolveConfiguration(release(name, tag), choices);
  expect(result.errors, name + " " + tag).toEqual([]);
  return result;
}

const scirocco = ["v0.2.0", "v0.3.0", "v0.3.1", "v0.4.0"];
const zephyr = Array.from({ length: 9 }, (_, i) => "v0." + (i + 1) + ".0");
const firstFour = zephyr.slice(0, 4);

describe("shipped Philote releases", () => {
  it("only offers release tags for versioned built-in types", () => {
    for (const type of BUILTIN_ELEMENT_TEMPLATES) {
      for (const tag of templateVersions(type)) {
        expect(tag, type.name).toMatch(/^v\d+\.\d+\.\d+$/);
      }
    }
  });

  it.each([
    ["Scirocco", scirocco, [4, 4, 4, 5], "v0.4.0"],
    ["Scirocco Kulfan", scirocco, [5, 5, 5, 5], "v0.4.0"],
    ["Bora", firstFour, [3, 3, 5, 6], "v0.4.0"],
    ["Zephyr Mesh", zephyr, Array(9).fill(4), "v0.9.0"],
    ["Zephyr VLM", zephyr, [9, 9, 9, 9, 9, 19, 19, 19, 30], "v0.9.0"],
    ["Perseus", firstFour, [8, 19, 25, 26], "v0.4.0"],
  ] as const)("loads every %s interface and defaults to the latest release", (name, tags, counts, latest) => {
    expect(templateVersions(template(name))).toEqual(tags);
    expect(versionOf(template(name))).toBe(latest);
    tags.forEach((tag, i) => {
      const def = release(name, tag);
      expect(def.configuration?.options).toHaveLength(counts[i]);
      expect(Object.isFrozen(def.configuration?.options)).toBe(true);
      const needsValues = (name === "Zephyr VLM" && i < 2) || (name === "Perseus" && i === 0);
      expect(canPlaceWithDefaults(def)).toBe(!needsValues);
    });
  });

  it("keeps Scirocco branch options out of releases and the two panel defaults distinct", () => {
    expect(setup("Scirocco", "v0.3.1").options).toEqual({ npanel: 199 });
    expect(setup("Scirocco", "v0.4.0").options).toEqual({ npanel: 199, warm_start: false });
    for (const tag of scirocco) {
      expect(setup("Scirocco Kulfan", tag).shapes.x).toEqual([402]);
      expect(setup("Scirocco", tag).shapes.x).toEqual([400]);
    }
  });

  it("adds Bora corrections and then hinge-dependent inputs in successive releases", () => {
    const opts = { include_corrections: "true", include_boundary_layer: "true", control_surface_hinge_points: ".1,.5" };
    for (const tag of firstFour) {
      const { inputs, shapes } = setup("Bora", tag, opts);
      expect(shapes.upper_theta).toEqual([32]);
      expect(inputs.includes("mach")).toBe(tag >= "v0.3.0");
      expect(shapes.mach_dd).toEqual(tag >= "v0.3.0" ? [1] : undefined);
      expect(shapes.control_surface_deflections).toEqual(tag === "v0.4.0" ? [2] : undefined);
    }
  });

  it("uses each Zephyr mesh station layout and spacing flag type", () => {
    const mesh = setup("Zephyr Mesh", "v0.1.0", { nx: "3", ny: "4" });
    expect(mesh.outputs).toEqual(["mesh"]);
    expect(mesh.shapes).toMatchObject({ yle: [5], mesh: [60] });
    expect(mesh.options.cosine_spanwise_spacing).toBe("false");
    expect(setup("Zephyr Mesh", "v0.2.0").options.y_duplicated).toBe("true");
    expect(setup("Zephyr Mesh", "v0.3.0").options.y_duplicated).toBe(false);
  });

  it("requires complete surface lists in early VLM releases, then supplies indexed defaults", () => {
    const surfaces = { num_surfaces: "2", surface_names: "a,b", surface_nx: "2,3", surface_ny: "4,2" };
    for (const tag of zephyr.slice(0, 2)) {
      const vlm = setup("Zephyr VLM", tag, surfaces);
      expect(vlm.shapes).toMatchObject({ a: [45], b: [36] });
      expect(vlm.outputs).toEqual(["CL", "CD", "CY", "Cl", "Cm", "Cn"]);
      expect(resolveConfiguration(release("Zephyr VLM", tag), { ...surfaces, surface_ny: "4" }).errors).toHaveLength(1);
    }
    expect(setup("Zephyr VLM", "v0.3.0").shapes.surface_0).toEqual([12]);
    expect(setup("Zephyr VLM", "v0.8.0").shapes.surface_0).toEqual([12]);
    expect(setup("Zephyr VLM", "v0.9.0").shapes.Wing).toEqual([12]);
  });

  it("distinguishes ordinary and selective VLM outputs before v0.9", () => {
    const trim = '{"variables":["alpha"],"balances":[{"quantity":"CL"}]}';
    for (const tag of zephyr.slice(5, 8)) {
      const vlm = setup("Zephyr VLM", tag, { trim, outputs: "Mx" });
      expect(vlm.inputs).toContain("trim_target_CL");
      expect(vlm.outputs).toEqual(["Mx", "alpha"]);
      expect(setup("Zephyr VLM", tag, { analysis_outputs: "CDi" }).outputs).toEqual(["CDi"]);
      const d = release("Zephyr VLM", tag);
      expect(resolveConfiguration(d, { outputs: "CDi" }).errors).toHaveLength(1);
      expect(resolveConfiguration(d, { trim, analysis_mode: "full" }).errors).toHaveLength(1);
    }
  });

  it("sizes the original Perseus beam and gates newer nested settings by interface", () => {
    const beam = setup("Perseus", "v0.1.0", { nel: "3", span: "8", chord: "1" });
    expect(beam.options.coupling_mode).toBe("monolithic");
    expect(beam.shapes).toMatchObject({
      stiffness: [12], strain: [12], mass: [9], node_positions: [12], airfoil: [4], tip_displacement: [6],
    });
    const model = { elements: '{"1":{},"2":{}}', outputs: '{"failure_ks":true}' };
    expect(setup("Perseus", "v0.2.0", model).shapes).toMatchObject({ stress_recovery: [8], failure_ks: [1] });
    const recovery = { ...model, failure: '{"recovery_points":2}', outputs: '{"failure":true}' };
    expect(resolveConfiguration(release("Perseus", "v0.2.0"), recovery).errors).toHaveLength(1);
    expect(setup("Perseus", "v0.3.0", recovery).shapes).toMatchObject({ stress_recovery: [72], failure: [4] });
    const bora = { members: '{"wing":{"method":"vlm","bora":true}}' };
    expect(resolveConfiguration(release("Perseus", "v0.3.0"), bora).errors).toHaveLength(1);
    expect(setup("Perseus", "v0.4.0", bora).inputs).toContain("wing:cst");
  });

  it("round-trips a nondefault release with its own configuration and ports", () => {
    const data = new N2Data();
    const copy = copyTemplate(template("Zephyr Mesh"), "mesh");
    const el = new N2Element("Geometry", "geometry", "explicit");
    el.templateId = copy.id;
    setElementVersion(el, "v0.1.0", copy);
    const choices = { ny: "6", cosine_spanwise_spacing: "true" };
    applyInterface(el, resolveConfiguration(definitionFor(copy, elementVersion(el)), choices), choices);
    data.templates.push(copy);
    data.disciplines.push(el);
    const file = JSON.parse(JSON.stringify(serializeN2Data(data)));
    expect(validateInput(file).valid).toBe(true);
    const loaded = convert(file).data;
    applyExtraFields(loaded, file);
    expect(elementVersion(loaded.disciplines[0])).toBe("v0.1.0");
    expect(loaded.disciplines[0]).toMatchObject({ outputs: ["mesh"], shapes: { yle: [7] }, optionOverrides: choices });
  });
});
