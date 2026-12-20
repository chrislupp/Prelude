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
import { act, renderHook } from "@testing-library/react";
import { convert, N2Data, N2Template, validateInput } from "mdo-n2";
import { createElementDraft } from "../application/elementDraft";
import { templateDTO, templateFromDTO } from "../application/catalog";
import { DiagramProvider, useDiagram } from "../context/DiagramContext";
import { inactiveOf } from "../utils/configuredElements";
import { applyExtraFields, serializeN2Data } from "../utils/diagramFile";
import { instantiateGroup, snapshotGroup } from "../utils/groupSnapshot";
import { setTemplateMetadata, templateMetadata } from "../utils/templateMetadata";

function makeType() {
  const t = new N2Template("flow", "Flow", "explicit");
  setTemplateMetadata(t, {
    versions: ["1", "2", "3"], defaultVersion: "1",
    versionDefinitions: {
      "1": { inputs: ["a"], outputs: ["force"], configuration: {
        options: [
          { name: "fast", type: "bool", default: "false" },
          { name: "limit", type: "int", default: "10" },
          { name: "old", type: "int" },
        ], variables: [{ name: "loads", side: "output", shape: "2" }], exclusions: [],
      } },
      "2": { inputs: ["angle"], outputs: [], configuration: {
        options: [
          { name: "fast", type: "bool", default: "false" },
          { name: "limit", type: "int", max: "5", default: "3" },
          { name: "old", type: "string", default: "new" },
        ], variables: [{ name: "loads", side: "output", shape: "limit" }], exclusions: [],
      } },
      "3": { inputs: [], outputs: ["force"] },
    },
  });
  return templateFromDTO(templateDTO(t));
}

function model() {
  const { result } = renderHook(() => useDiagram(), { wrapper: DiagramProvider });
  const api = result.current;
  const data = () => api.getCurrentModel()!;
  const el = (id: string) => data().findElement(id)!;
  const template = makeType();
  act(() => {
    api.setN2Data(new N2Data());
    api.addElement("G", "g", "group");
    api.addElement("Flow", "a", "explicit", undefined, [], [], template, "g", "", { fast: "true", limit: "7", old: "1" });
    api.addElement("Flow", "p", "explicit", undefined, [], [], template, "g", "1");
    const target = new N2Template("target", "Target", "explicit");
    setTemplateMetadata(target, { configuration: {
      options: [], variables: [{ name: "load", side: "input", shape: "2" }], exclusions: [],
    } });
    api.addElement("Target", "b", "explicit", undefined, [], [], target, "g");
    api.addConnection("a", "b", "loads", "load");
    api.addConnection("p", "a", "force", "a");
  });
  return { api, data, el };
}

describe("version-specific interfaces", () => {
  it("switches the draft first, carries only compatible overrides and restores paused edges", () => {
    const { api, data, el } = model();
    const draft = createElementDraft(api);
    draft.begin({ elementId: "a" });
    draft.dispatch(draft.intent({ kind: "setVersion", value: "2" }));
    expect(draft.getSnapshot().values.choices).toEqual({ fast: "true" });
    expect(draft.getSnapshot().configuration?.warning).toContain("a.loads → b.load");
    expect(draft.getSnapshot().configuration?.warning).toContain("p.force → a.a");
    expect(el("a").conn).toHaveLength(1);
    draft.dispatch(draft.intent({ kind: "setVersion", value: "" }));
    expect(draft.getSnapshot().values.choices).toEqual({ fast: "true", limit: "7", old: "1" });
    expect(draft.hasChanges()).toBe(false);
    draft.dispatch(draft.intent({ kind: "setVersion", value: "2" }));
    act(() => { draft.dispatch(draft.intent({ kind: "commit" })); });
    expect(el("a")).toMatchObject({
      version: "2", inputs: ["angle"], outputs: ["loads"], shapes: { loads: [3] },
      options: { fast: true, limit: 3, old: "new" }, optionOverrides: { fast: "true" },
    });
    expect(inactiveOf(el("a"))).toHaveLength(1);
    expect(inactiveOf(el("p"))).toHaveLength(1);
    act(() => api.undo());
    expect(el("a").conn).toHaveLength(1);
    act(() => api.redo());
    const json = JSON.parse(JSON.stringify(serializeN2Data(data())));
    expect(validateInput(json).valid).toBe(true);
    const restored = convert(json).data;
    applyExtraFields(restored, json);
    expect(serializeN2Data(restored)).toEqual(json);
    const copy = instantiateGroup(snapshotGroup(restored, "g")!.json, new N2Data())!;
    expect(copy.children[0]).toMatchObject({ version: "2", shapes: { loads: [3] } });
    act(() => api.updateElementById("a", "Flow", "a", "explicit", undefined, undefined, undefined, "3"));
    expect(el("a")).toMatchObject({ inputs: [], outputs: ["force"], optionOverrides: {} });
    expect(inactiveOf(el("a"))).toHaveLength(1);
    act(() => api.updateElementById("a", "Flow", "a", "explicit", undefined, undefined, undefined, "1"));
    expect(el("a").conn).toHaveLength(1);
    expect(el("p").conn).toHaveLength(1);
  });

  it("places a nondefault version directly and updates only instances of its edited definition", () => {
    const { api, data, el } = model();
    act(() => api.addElement("Flow", "explicit2", "explicit", undefined, [], [], makeType(), "g", "2"));
    expect(el("explicit2")).toMatchObject({ inputs: ["angle"], outputs: ["loads"], shapes: { loads: [3] } });
    const type = data().templates[0];
    const definitions = templateMetadata(type).versionDefinitions!;
    definitions["2"].inputs = ["beta"];
    definitions["2"].configuration!.options[1].default = "4";
    act(() => api.updateTemplate(type.id, type.name, type.type, type.inputs, type.outputs, { versionDefinitions: definitions }));
    expect(el("explicit2")).toMatchObject({ inputs: ["beta"], shapes: { loads: [4] } });
    expect(el("a").inputs).toEqual(["a"]);
    expect(el("p").inputs).toEqual(["a"]);
    expect(el("p").conn).toHaveLength(1);
    expect(el("a").conn).toHaveLength(1);
  });

  it("moves followers only, handles removal, and rejects invalid versions atomically", () => {
    const { api, data, el } = model();
    const id = el("a").templateId!;
    act(() => api.updateTemplate(id, "Flow", "explicit", [], [], { defaultVersion: "2" }));
    expect(el("p").inputs).toEqual(["a"]);
    expect(el("a")).toMatchObject({ inputs: ["angle"], optionOverrides: { fast: "true" } });
    const before = serializeN2Data(data());
    const definitions = templateMetadata(data().templates[0]).versionDefinitions!;
    definitions["1"].configuration!.options.push({ name: "required", type: "int", required: true });
    act(() => api.updateTemplate(id, "Flow", "explicit", [], [], { versionDefinitions: definitions }));
    expect(serializeN2Data(data())).toEqual(before);
    act(() => api.updateTemplate(id, "Flow", "explicit", [], [], { versions: ["2", "3"] }));
    expect(el("p")).not.toHaveProperty("version");
    expect(el("p").inputs).toEqual(["angle"]);
  });
});
