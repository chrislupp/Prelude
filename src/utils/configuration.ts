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

import { disciplines } from "./philote";
import { ports } from "./philote/ports";

/** Serializable rules only. No expression in a diagram is executable. */
export const kinds = ["bool", "int", "float", "string", "dict"] as const;
export const operators = ["=", "!=", "in", "<", "<=", ">", ">="] as const;
export type Rule =
  | { match: "all" | "any"; rules: Rule[] }
  | { option: string; op: (typeof operators)[number]; value: string };
export interface Option {
  name: string;
  type: (typeof kinds)[number];
  description?: string;
  required?: boolean;
  default?: string;
  choices?: string;
  min?: string;
  max?: string;
  defaults?: { when: Rule; value: string }[];
}
export interface Variable {
  side: "input" | "output";
  name: string;
  when?: Rule;
  shape?: string;
  repeat?: string;
}
export interface Configuration {
  philote?: keyof typeof disciplines;
  options: Option[];
  variables: Variable[];
  exclusions: { when: Rule; message: string }[];
}
export interface Definition {
  inputs: string[];
  outputs: string[];
  configuration?: Configuration;
}
export type Choices = Record<string, string>;
type Value = string | boolean | number | Record<string, unknown>;
export interface Resolved {
  inputs: string[];
  outputs: string[];
  shapes: Record<string, number[]>;
  options: Record<string, Value>;
  errors: string[];
}
export const emptyConfiguration = (): Configuration => ({ options: [], variables: [], exclusions: [] });
export function hasRules(c?: Configuration) {
  return !!c && !!(c.philote || c.options.length || c.variables.length || c.exclusions.length);
}
function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}
const split = (s: string) => s.split(",").map((v) => v.trim());
const numeric = (o: Option) => o.type === "int" || o.type === "float";
function parse(o: Option, text: string): Value {
  check(typeof text === "string" && text.trim(), "Enter a value for " + o.name);
  if (o.type === "string") return text;
  if (o.type === "bool") {
    check(text === "true" || text === "false", o.name + " must be true or false.");
    return text === "true";
  }
  if (o.type === "dict") {
    let obj;
    try {
      obj = JSON.parse(text);
    } catch {
      /* reported below */
    }
    check(obj && typeof obj === "object" && !Array.isArray(obj), o.name + " needs a JSON object.");
    return obj;
  }
  const n = Number(text);
  check(
    Number.isFinite(n) && (o.type !== "int" || Number.isSafeInteger(n)),
    o.name + " needs " + (o.type === "int" ? "an integer." : "a number."),
  );
  return n;
}
function validated(o: Option, text: string) {
  const value = parse(o, text);
  if (o.choices)
    check(
      split(o.choices).some((v) => parse(o, v) === value),
      o.name + " must be one of " + o.choices + ".",
    );
  if (o.min) check(Number(value) >= Number(o.min), o.name + " must be at least " + o.min + ".");
  if (o.max) check(Number(value) <= Number(o.max), o.name + " must be at most " + o.max + ".");
  return value;
}
/** Only carry explicit values whose meaning and constraints still match. */
export function compatibleChoices(choices: Choices, from?: Configuration, to?: Configuration): Choices {
  return Object.fromEntries(Object.entries(choices).filter(([name, value]) => {
    const target = to?.options.find(o => o.name === name);
    if (!target || from?.options.find(o => o.name === name)?.type !== target.type) return false;
    try {
      validated(target, value);
      return true;
    } catch {
      return false;
    }
  }));
}

function compare(left: Value | undefined, op: (typeof operators)[number], right: Value) {
  if (left === undefined) return false;
  switch (op) {
    case "=":
    case "in":
      return left === right;
    case "!=":
      return left !== right;
    case "<":
      return left < right;
    case ">":
      return left > right;
    case "<=":
      return left <= right;
    case ">=":
      return left >= right;
  }
}
const namePattern = /^[A-Za-z_][A-Za-z0-9_]*$/;
const reference = (s: string) => namePattern.test(s);
const dimensions = (v: Variable) => (v.shape ? split(v.shape) : []);
/** Check every branch, even if the current options make it unreachable. */
export function configurationError(t: Definition): string | undefined {
  const c = t.configuration;
  if (c === undefined) return;
  try {
    check(c && [c.options, c.variables, c.exclusions].every(Array.isArray), "Invalid configuration.");
    if (c.philote !== undefined) {
      check(typeof c.philote === "string" && Object.prototype.hasOwnProperty.call(disciplines, c.philote),
        "Unknown Philote discipline.");
    }
    const options = new Map(c.options.map((o) => [o.name, o]));
    check(options.size === c.options.length, "Use a unique name for each option.");
    function inspect(rule: Rule, depth = 0): string[] {
      check(depth <= 8, "Use at most eight levels of conditions.");
      if ("rules" in rule) {
        check(
          ["any", "all"].includes(rule.match) && Array.isArray(rule.rules) && rule.rules.length,
          "Add a condition to each group.",
        );
        return rule.rules.flatMap((r) => inspect(r, depth + 1));
      }
      const o = options.get(rule.option);
      check(o && o.type !== "dict", "Choose an existing scalar option for each condition.");
      check(
        operators.includes(rule.op) && (numeric(o) || ["=", "!=", "in"].includes(rule.op)),
        "Only numbers support ordering.",
      );
      for (const v of rule.op === "in" ? split(rule.value) : [rule.value]) parse(o, v);
      return [o.name];
    }
    const dependencies = new Map<string, string[]>();
    for (const o of c.options) {
      check(
        typeof o.name === "string" && reference(o.name) && o.name !== "__proto__",
        "Use a letter or underscore first, then letters, digits or underscores for option names.",
      );
      check(
        kinds.includes(o.type) &&
          (o.required === undefined || typeof o.required === "boolean") &&
          (o.description === undefined || typeof o.description === "string"),
        "Invalid option declaration.",
      );
      check(
        [o.default, o.choices, o.min, o.max].every((v) => v === undefined || typeof v === "string"),
        "Invalid option fields.",
      );
      if (o.min || o.max) {
        check(numeric(o), "Bounds require a numeric option.");
        if (o.min) parse(o, o.min);
        if (o.max) parse(o, o.max);
        check(!o.min || !o.max || Number(o.min) <= Number(o.max), "Minimum exceeds maximum for " + o.name + ".");
      }
      if (o.choices) {
        check(o.type !== "dict", "Objects cannot have a choice list.");
        const allowed = split(o.choices).map((v) => validated({ ...o, choices: undefined }, v));
        check(new Set(allowed).size === allowed.length, "Remove duplicate choices for " + o.name + ".");
      }
      if (o.default) validated(o, o.default);
      dependencies.set(
        o.name,
        (o.defaults ?? []).flatMap((d) => {
          validated(o, d.value);
          return inspect(d.when);
        }),
      );
    }
    const path = new Set<string>();
    function visit(name: string) {
      check(!path.has(name), "Circular default for " + name + ".");
      path.add(name);
      dependencies.get(name)?.forEach(visit);
      dependencies.delete(name);
      path.delete(name);
    }
    options.forEach((o) => visit(o.name));
    const names = new Set([
      ...t.inputs,
      ...t.outputs,
      ...c.variables.filter((v) => !v.when && !v.repeat).map((v) => v.name),
    ]);
    const seen = new Set<string>();
    for (const v of c.variables) {
      check(
        ["input", "output"].includes(v.side) &&
          typeof v.name === "string" &&
          !!v.name.trim() &&
          !v.name.includes(".") &&
          v.name.trim() === v.name,
        "Enter a variable name without dots.",
      );
      // Mutually exclusive rules can put the same name on different sides.
      // Detect overlap after resolving the instance, without enumerating combinations.
      if (!v.repeat) {
        const fixed = t.inputs.includes(v.name) || t.outputs.includes(v.name);
        check(!fixed && !(v.when ? names.has(v.name) : seen.has(v.name)), "Duplicate variable " + v.name + ".");
        seen.add(v.name);
      }
      if (v.when !== undefined) inspect(v.when);
      for (const field of [v.shape, v.repeat])
        check(field === undefined || typeof field === "string", "Invalid dimension.");
      for (const n of [...dimensions(v), ...(v.repeat ? [v.repeat] : [])]) {
        check(
          options.get(n)?.type === "int" || (/^[1-9]\d*$/.test(n) && Number.isSafeInteger(Number(n))),
          "Dimensions and repeats need positive integers or integer option names.",
        );
      }
    }
    for (const x of c.exclusions) {
      inspect(x.when);
      check(typeof x.message === "string" && x.message.trim(), "Explain each incompatible combination.");
    }
  } catch (e) {
    return e instanceof Error && !(e instanceof TypeError) ? e.message : "Invalid configuration.";
  }
}

/** Optional values may stay unset. The resolver checks required values,
 * active dimensions, exclusions and discipline-specific dependencies. */
export function canPlaceWithDefaults(t: Definition) {
  return !!t.configuration && resolveConfiguration(t).errors.length === 0;
}

/** Display inherited values without turning them into instance overrides. */
export function optionField(o: Option, overrides: Choices, result: Resolved) {
  const resolved = result.options[o.name];
  const choices = o.choices ? split(o.choices) : o.type === "bool" ? ["true", "false"] : [];
  const inherited = !Object.prototype.hasOwnProperty.call(overrides, o.name);
  const fallback = typeof resolved === "object" ? JSON.stringify(resolved)
    : typeof resolved === "number" ? choices.find(v => Number(v) === resolved) ?? String(resolved)
    : String(resolved ?? "");
  return {
    name: o.name, required: !!o.required, choices,
    value: inherited ? fallback : overrides[o.name],
    hint: [o.description, o.type, inherited && fallback ? "Default" : ""].filter(Boolean).join(" · "),
  };
}

/** Values stay as text while being edited. Save typed values on each instance. */
export function resolveConfiguration(t: Definition, choices: Choices = {}): Resolved {
  const result: Resolved = {
    inputs: [...t.inputs],
    outputs: [...t.outputs],
    shapes: Object.create(null),
    options: Object.create(null),
    errors: [],
  };
  const c = t.configuration;
  if (!c) return result;
  const error = configurationError(t);
  if (error) {
    result.errors.push(error);
    return result;
  }
  const byName = new Map(c.options.map((o) => [o.name, o]));
  const done = new Set<string>();
  function matches(rule: Rule): boolean {
    if ("rules" in rule) return rule.match === "all" ? rule.rules.every(matches) : rule.rules.some(matches);
    const o = byName.get(rule.option)!;
    resolve(o);
    return (rule.op === "in" ? split(rule.value) : [rule.value]).some((v) =>
      compare(result.options[o.name], rule.op, parse(o, v)),
    );
  }
  function resolve(o: Option) {
    if (done.has(o.name)) return;
    done.add(o.name);
    const chosen = Object.prototype.hasOwnProperty.call(choices, o.name) ? choices[o.name] : undefined;
    const value = chosen ?? o.defaults?.find((d) => matches(d.when))?.value ?? o.default;
    if (!value && !o.required) return;
    try {
      result.options[o.name] = validated(o, value ?? "");
    } catch (e) {
      result.errors.push((e as Error).message);
    }
  }
  c.options.forEach(resolve);
  if (result.errors.length) return result;
  for (const x of c.exclusions) if (matches(x.when)) result.errors.push(x.message);
  const dimension = (n: string) => Number(reference(n) ? result.options[n] : n);
  const names = new Set([...t.inputs, ...t.outputs]);
  let generated = 0;
  for (const v of c.variables) {
    if (v.when && !matches(v.when)) continue;
    const shape = dimensions(v).map(dimension);
    const count = v.repeat ? dimension(v.repeat) : 1;
    if (![...shape, count].every((n) => Number.isSafeInteger(n) && n > 0)) {
      result.errors.push("Set positive dimensions and count for " + v.name + ".");
      continue;
    }
    generated += count;
    if (generated > 4096) {
      result.errors.push("Limit generated variables to 4096 per element.");
      break;
    }
    for (let i = 1; i <= count; ++i) {
      const name = v.repeat ? v.name + "_" + i : v.name;
      if (names.has(name)) {
        result.errors.push("Duplicate variable " + name + ".");
        break;
      }
      names.add(name);
      result[v.side === "input" ? "inputs" : "outputs"].push(name);
      if (shape.length) result.shapes[name] = shape;
    }
  }
  if (c.philote && !result.errors.length) {
    try {
      disciplines[c.philote](ports(result, 4096 - generated));
    } catch (e) {
      result.errors.push(e instanceof Error ? e.message : "Invalid Philote options.");
    }
  }
  return result;
}
