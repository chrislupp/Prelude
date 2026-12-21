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
import { configurationError, canPlaceWithDefaults, resolveConfiguration } from "./configuration";
import type { Definition, Rule } from "./configuration";

const viscous: Rule = { option: "fidelity", op: "in", value: "viscous, high" };
const fast: Rule = { option: "fast", op: "=", value: "true" };
const aero: Definition = {
  inputs: ["alpha"],
  outputs: ["lift"],
  configuration: {
    options: [
      { name: "n", type: "int", default: "1", min: "1", max: "8", defaults: [{ when: viscous, value: "3" }] },
      { name: "fidelity", type: "string", choices: "low, viscous, high", default: "low" },
      { name: "fast", type: "bool", default: "false" },
      { name: "data", type: "dict" },
      { name: "scale", type: "float", required: true },
    ],
    variables: [
      { side: "input", name: "mach", when: fast },
      {
        side: "output",
        name: "pressure",
        shape: "n, 2",
        when: { match: "all", rules: [viscous, { match: "any", rules: [fast, { option: "n", op: ">", value: "4" }] }] },
      },
      { side: "output", name: "load", repeat: "n" },
    ],
    exclusions: [
      { when: { match: "all", rules: [fast, { option: "n", op: "<", value: "2" }] }, message: "Need two panels" },
    ],
  },
};
describe("element configurations", () => {
  it("skips unset optional values but still checks required values, active dimensions and exclusions", () => {
    const t = structuredClone(aero);
    const [n, fidelity, fast, , scale] = t.configuration!.options;
    expect(canPlaceWithDefaults(t)).toBe(false);
    scale.default = "0";
    expect(canPlaceWithDefaults(t)).toBe(true);
    expect(resolveConfiguration(t).options).not.toHaveProperty("data");
    // n is optional, but load repeats n times so a count is necessary.
    delete n.default;
    expect(canPlaceWithDefaults(t)).toBe(false);
    fidelity.default = "high";
    expect(canPlaceWithDefaults(t)).toBe(true);
    fast.default = "true";
    n.defaults![0].value = "1";
    expect(canPlaceWithDefaults(t)).toBe(false);
  });
  it("resolves nested rules, typed values, dependent defaults, shape and multiplicity", () => {
    const result = resolveConfiguration(aero, { fidelity: "high", fast: "true", data: '{"x":[1]}', scale: "0.5" });
    expect(result).toEqual({
      inputs: ["alpha", "mach"],
      outputs: ["lift", "pressure", "load_1", "load_2", "load_3"],
      options: { fidelity: "high", fast: true, n: 3, data: { x: [1] }, scale: 0.5 },
      shapes: { pressure: [3, 2] },
      errors: [],
    });
    expect(resolveConfiguration(aero, { scale: "1" }).outputs).toEqual(["lift", "load_1"]);
  });
  it("permits alternating roles and rejects simultaneous definitions", () => {
    const t = structuredClone(aero);
    t.configuration!.variables.push({
      name: "mach",
      side: "output",
      when: { ...fast, op: "!=", value: "true" } as Rule,
    });
    expect(resolveConfiguration(t, { scale: "1", fast: "false" }).outputs).toContain("mach");
    expect(resolveConfiguration(t, { scale: "1", fast: "true" }).outputs).not.toContain("mach");
    t.configuration!.variables.push({ name: "mach", side: "input", when: fast });
    expect(resolveConfiguration(t, { scale: "1", fast: "true" }).errors).toContain("Duplicate variable mach.");
  });

  it("rejects invalid combinations and values", () => {
    expect(resolveConfiguration(aero, { fast: "true", n: "1", fidelity: "high", scale: "1" }).errors).toEqual([
      "Need two panels",
    ]);
    expect(resolveConfiguration(aero, { n: "9", fidelity: "none", data: "[]", fast: "yes" }).errors).toHaveLength(5);
    expect(resolveConfiguration(aero, { n: "1.5", scale: "1" }).errors[0]).toMatch(/integer/);
  });
  it("rejects cyclic defaults and invalid rules, even on inactive branches", () => {
    const t = structuredClone(aero);
    t.configuration!.options[1].defaults = [{ when: { option: "n", op: "=", value: "2" }, value: "low" }];
    expect(configurationError(t)).toMatch(/Circular/);
    t.configuration!.options.pop();
    t.configuration!.options.splice(1, 1);
    expect(configurationError(t)).toMatch(/existing/);
  });
});
