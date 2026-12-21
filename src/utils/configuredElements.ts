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

import type { N2Data, N2Element, N2Template } from "mdo-n2";
import { isDriverLike, walkElements } from "./elementTree";
import { definitionFor, versionOf, type VersionedDefinition } from "./templateMetadata";
import { elementVersion } from "./elementVersion";
import { compatibleChoices, hasRules, resolveConfiguration } from "./configuration";
import type { Choices, Definition, Resolved } from "./configuration";

interface Suspended {
  targetElementId: string;
  inputName: string;
  outputName: string;
}
export interface InstanceFields {
  optionOverrides?: Choices;
  options?: Resolved["options"];
  shapes?: Resolved["shapes"];
  inactiveConnections?: Suspended[];
}
type Element = N2Element & InstanceFields;
export const configurationOf = (t?: N2Template) => (t as Definition | undefined)?.configuration;
// Even a version with fixed ports must be able to pause and resume edges.
export const managesInterface = (t?: VersionedDefinition) => !!t && (!!t.versionDefinitions || hasRules(t.configuration));
export const overridesOf = (el: Element) => ({ ...el.optionOverrides });
export const inactiveOf = (el: Element) => el.inactiveConnections ?? [];
export function instanceFields(el: Element): InstanceFields {
  const { optionOverrides, options, shapes, inactiveConnections } = el;
  if (!options && !shapes && !inactiveConnections?.length) return {};
  return structuredClone({
    ...(options && { options, optionOverrides }),
    ...(shapes && { shapes }),
    ...(inactiveConnections?.length && { inactiveConnections }),
  });
}
export function applyInterface(el: Element, resolved: Resolved, overrides: Choices) {
  el.inputs = resolved.inputs;
  el.outputs = resolved.outputs;
  el.optionOverrides = { ...overrides };
  el.options = resolved.options;
  if (Object.keys(resolved.shapes).length) el.shapes = resolved.shapes;
  else delete el.shapes;
}
export function detachConfiguration(el: Element) {
  delete el.options;
  delete el.optionOverrides;
  delete el.shapes;
}
/** Project a change before mutating either the element or its type. A switch
 * takes compatible overrides. Editing a definition in place still flags an
 * invalid override instead of silently resetting the user's value. */
export function projectInstance(el: Element, previous: VersionedDefinition, next: VersionedDefinition,
                                version = elementVersion(el), choices?: Choices) {
  const old = elementVersion(el);
  const definition = definitionFor(next, version);
  const config = definition.configuration;
  const switching = versionOf(previous, old) !== versionOf(next, version);
  const overrides = choices ?? (switching
    ? compatibleChoices(overridesOf(el), definitionFor(previous, old).configuration, config)
    : Object.fromEntries(Object.entries(overridesOf(el)).filter(([name]) => config?.options.some(o => o.name === name))));
  return { el, overrides, result: resolveConfiguration(definition, overrides) };
}

export function loadInstance(el: Element, template: N2Template | undefined, raw: InstanceFields) {
  if (template && managesInterface(template)) {
    const definition = definitionFor(template, elementVersion(el));
    const c = definition.configuration;
    if (raw.options !== undefined && (!raw.options || typeof raw.options !== "object" || Array.isArray(raw.options)))
      throw new Error("Invalid options on " + el.id);
    const overrides =
      raw.optionOverrides ??
      Object.fromEntries(
        Object.entries(raw.options ?? {}).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)]),
      );
    if (
      !overrides ||
      typeof overrides !== "object" ||
      Array.isArray(overrides) ||
      Object.entries(overrides).some(([name, v]) => typeof v !== "string" || !c?.options.some((o) => o.name === name))
    ) {
      throw new Error("Invalid options on " + el.id);
    }
    const result = resolveConfiguration(definition, overrides);
    if (result.errors.length) throw new Error(el.id + " — " + result.errors.join(" "));
    applyInterface(el, result, overrides);
  }
  if (raw.inactiveConnections !== undefined) {
    if (
      !Array.isArray(raw.inactiveConnections) ||
      raw.inactiveConnections.some(
        (link) =>
          !link || ![link.targetElementId, link.inputName, link.outputName].every((v) => typeof v === "string" && v),
      )
    ) {
      throw new Error("Invalid inactive connections on " + el.id);
    }
    el.inactiveConnections = structuredClone(raw.inactiveConnections);
  }
}

export function connectionError(source: Element, target: Element, output: string, input: string) {
  if (source.options && !source.outputs.includes(output)) return output + " is unavailable on " + source.name + ".";
  if (target.options && !target.inputs.includes(input)) return input + " is unavailable on " + target.name + ".";
  const a = source.shapes?.[output],
    b = target.shapes?.[input];
  if (a && b && JSON.stringify(a) !== JSON.stringify(b))
    return "Shapes differ (" + a.join(" × ") + " and " + b.join(" × ") + ").";
}

function compatible(source: Element, target: Element, link: Suspended) {
  return (
    (source.outputs.includes(link.outputName) || (isDriverLike(source) && !source.options)) &&
    (target.inputs.includes(link.inputName) || (isDriverLike(target) && !target.options)) &&
    !connectionError(source, target, link.outputName, link.inputName)
  );
}

/** Evaluate the entire change before moving connections, including simultaneous edits at both ends. */
export function affectedConnections(data: N2Data, changes: Map<string, Resolved>) {
  const rows = walkElements(data.disciplines);
  const projected = new Map(
    rows.map(({ el }) => [el.id, Object.assign(Object.create(el), changes.get(el.id)) as Element]),
  );
  const affected: string[] = [];
  for (const { el } of rows) {
    for (const c of el.conn) {
      if (!changes.has(el.id) && !changes.has(c.targetElementId)) continue;
      const target = projected.get(c.targetElementId);
      if (target && !compatible(projected.get(el.id)!, target, c))
        affected.push(el.id + "." + c.outputName + " → " + target.id + "." + c.inputName);
    }
  }
  return affected;
}

/** Inactive edges belong to their source. They never reach mdo-n2, diagnostics or export.
 * An occupied input wins over a remembered edge. Deleting an element forgets its edges. */
export function reconcileConnections(data: N2Data) {
  const nodes = walkElements(data.disciplines).map((r) => r.el as Element);
  if (!nodes.some((el) => el.options || el.inactiveConnections)) return;
  const index = new Map(nodes.map((el) => [el.id, el]));
  const occupied = new Set<string>();
  const key = (c: Suspended) => JSON.stringify([c.targetElementId, c.inputName]);
  for (const el of nodes) {
    el.conn = el.conn.filter((c) => {
      const target = index.get(c.targetElementId);
      if (target && (el.options || target.options) && !compatible(el, target, c)) {
        const { targetElementId, inputName, outputName } = c;
        (el.inactiveConnections ??= []).push({ targetElementId, inputName, outputName });
        return false;
      }
      occupied.add(key(c));
      return true;
    });
  }
  for (const el of nodes) {
    if (!el.inactiveConnections) continue;
    el.inactiveConnections = el.inactiveConnections.filter((c) => {
      const target = index.get(c.targetElementId);
      if (!target) return false;
      if (!compatible(el, target, c)) return !!(el.options || target.options);
      if (el.conn.some((active) => key(active) === key(c) && active.outputName === c.outputName)) return false;
      if (occupied.has(key(c))) return true;
      el.addConnection(target.id, c.outputName, c.inputName);
      occupied.add(key(c));
      return false;
    });
    if (!el.inactiveConnections.length) delete el.inactiveConnections;
  }
}
