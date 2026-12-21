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

import { useState } from "react";
import { describe, expect, it } from "vitest";
import userEvent from "@testing-library/user-event";
import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { convert, N2Data, N2Template, validateInput } from "mdo-n2";
import { createElementDraft } from "../application/elementDraft";
import { templateDTO, templateFromDTO } from "../application/catalog";
import { DiagramProvider, useDiagram } from "../context/DiagramContext";
import { setTemplateMetadata } from "../utils/templateMetadata";
import { applyExtraFields, serializeN2Data } from "../utils/diagramFile";
import { instantiateGroup, snapshotGroup } from "../utils/groupSnapshot";
import { configurationOf, inactiveOf } from "../utils/configuredElements";
import type { Configuration } from "../utils/configuration";
import { ConfigurationEditor } from "./ConfigurationEditor";
import { renderDraft } from "./editorDraftTestHarness";
import AddElementModal from "./AddElementModal";

function aero() {
  const template = new N2Template("aero", "Aero", "explicit");
  template.inputs = ["alpha"];
  template.outputs = ["lift"];
  setTemplateMetadata(template, {
    configuration: {
      options: [
        { name: "fast", type: "bool", default: "false" },
        { name: "n", type: "int", min: "1", required: true },
      ],
      exclusions: [],
      variables: [
        { name: "mach", side: "input", when: { option: "fast", op: "=", value: "true" } },
        { name: "drag", side: "output", shape: "n", when: { option: "fast", op: "=", value: "true" } },
      ],
    },
  });
  return templateFromDTO(templateDTO(template));
}

describe("configurable types", () => {
  it("edits and previews a rule without changing the default", () => {
    function Editor() {
      const [configuration, change] = useState<Configuration>();
      return <ConfigurationEditor definition={{ inputs: ["a"], outputs: [], configuration }} change={change} />;
    }
    render(<Editor />);
    const click = (text: string) => fireEvent.click(screen.getByText(text));
    const set = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
    click("Add option");
    set("Option name", "fast");
    set("Default", "false");
    click("Add output rule");
    set("Output name", "drag");
    click("Add condition");
    set("Value", "true");
    expect(screen.queryByText("drag")).toBeNull();
    expect(screen.getByLabelText("fast")).toHaveValue("false");
    set("fast", "true");
    expect(screen.getByText("drag")).toBeVisible();
    click("Reset preview");
    expect(screen.getByLabelText("fast")).toHaveValue("false");
    expect(screen.queryByText("drag")).toBeNull();
    expect(screen.getByLabelText("Default")).toHaveValue("false");
  });

  it("fills dependent defaults, lets users replace them, and keeps inherited values out of overrides", async () => {
    const model = new N2Data();
    const template = aero();
    const configuration = structuredClone(configurationOf(template)!);
    configuration.options[1].default = "2";
    configuration.options[1].defaults = [{ when: { option: "fast", op: "=", value: "true" }, value: "4" }];
    setTemplateMetadata(template, { configuration });
    renderDraft(model, deps => {
      const controller = createElementDraft(deps);
      controller.begin({ template, id: "first" });
      return <AddElementModal controller={controller} templates={[template]} onClose={() => {}} />;
    });
    const n = screen.getByLabelText("n");
    const fast = screen.getByLabelText("fast");
    expect(fast).toHaveValue("false");
    expect(n).toHaveValue("2");
    await userEvent.selectOptions(fast, "true");
    expect(n).toHaveValue("4");
    await userEvent.clear(n);
    await userEvent.type(n, "12");
    expect(screen.getByText("drag [12]")).toBeVisible();
    await userEvent.clear(n);
    await userEvent.tab();
    expect(n).toHaveValue("4");
    await userEvent.selectOptions(fast, "");
    expect(fast).toHaveValue("false");
    expect(n).toHaveValue("2");
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(model.disciplines[0]).toMatchObject({ options: { fast: false, n: 2 }, optionOverrides: {} });
  });

  it("requires valid options before placement", () => {
    const model = new N2Data();
    const template = aero();
    renderDraft(model, (deps) => {
      const controller = createElementDraft(deps);
      controller.begin({ template, id: "first" });
      return <AddElementModal controller={controller} templates={[template]} onClose={() => {}} />;
    });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(model.disciplines).toHaveLength(0);
    fireEvent.change(screen.getByLabelText("n"), { target: { value: "4" } });
    fireEvent.change(screen.getByLabelText("fast"), { target: { value: "true" } });
    expect(screen.getByText("drag [4]")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(model.disciplines[0]).toMatchObject({
      id: "first",
      inputs: ["alpha", "mach"],
      outputs: ["lift", "drag"],
      options: { fast: true, n: 4 },
    });
  });

  it("starts on the chosen version and adds the linked type with the revised choices", async () => {
    const model = new N2Data();
    const template = aero();
    setTemplateMetadata(template, { versions: ["1.0", "2.0"] });
    renderDraft(model, (deps) => {
      const controller = createElementDraft(deps);
      controller.begin({ template, id: "aero_1", version: "1.0" });
      return <AddElementModal controller={controller} templates={[template]} onClose={() => {}} />;
    });
    const version = screen.getByLabelText("Version");
    await waitFor(() => expect(version).toHaveFocus());
    expect(version).toHaveValue("1.0");
    await userEvent.selectOptions(version, "2.0");
    await userEvent.tab();
    expect(screen.getByLabelText("fast")).toHaveFocus();
    await userEvent.selectOptions(screen.getByLabelText("fast"), "true");
    await userEvent.tab();
    await userEvent.keyboard("4{Tab}");
    expect(screen.getByRole("button", { name: "Add" })).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByRole("region", { name: "Variable preview" })).toHaveFocus();
    await userEvent.tab({ shift: true });
    await userEvent.keyboard("{Enter}");
    expect(model.disciplines[0]).toMatchObject({
      name: "Aero", id: "aero_1", templateId: "aero", version: "2.0",
      inputs: ["alpha", "mach"], outputs: ["lift", "drag"], shapes: { drag: [4] },
    });
  });

  it("propagates defaults per instance, preserves overrides and rejects incompatible type edits atomically", () => {
    const { result } = renderHook(() => useDiagram(), { wrapper: DiagramProvider });
    const api = result.current;
    const type = aero();
    const model = () => api.getCurrentModel()!;
    const c = structuredClone(configurationOf(type)!);
    act(() => {
      api.setN2Data(new N2Data());
      api.addElement("A", "a", "explicit", undefined, [], [], type, undefined, undefined, { n: "3" });
      api.addElement("B", "b", "explicit", undefined, [], [], type, undefined, undefined, { n: "2", fast: "false" });
      c.options[0].default = "true";
      api.updateTemplate("aero", "Aero", "explicit", type.inputs, type.outputs, { configuration: c });
    });
    expect(model().findElement("a")).toMatchObject({ outputs: ["lift", "drag"], shapes: { drag: [3] } });
    expect(model().findElement("b")).toMatchObject({ outputs: ["lift"], options: { fast: false } });
    const saved = serializeN2Data(model());
    c.options[1].max = "2";
    act(() => api.updateTemplate("aero", "Invalid", "explicit", [], [], { configuration: c }));
    expect(serializeN2Data(model())).toEqual(saved);
    act(() => api.unlinkElement("a"));
    expect(model().findElement("a")!.outputs).toEqual(["lift", "drag"]);
    expect(model().findElement("a")).not.toHaveProperty("options");
  });

  it("pauses both directions, supports undo, renames, occupied inputs and group round trips", () => {
    const { result } = renderHook(() => useDiagram(), { wrapper: DiagramProvider });
    const api = result.current;
    const model = () => api.getCurrentModel()!;
    const instance = (id: string) => model().findElement(id)!;
    const change = (fast: boolean) =>
      api.updateElementById("a", "Aero", "a", "explicit", undefined, undefined, undefined, "", {
        fast: String(fast),
        n: "2",
      });
    act(() => {
      api.setN2Data(new N2Data());
      api.addElement("Group", "g", "group");
      api.addElement("Aero", "a", "explicit", undefined, [], [], aero(), "g", undefined, { fast: "true", n: "2" });
      api.addElement("B", "b", "explicit", undefined, ["x"], ["y"], undefined, "g");
      api.addElement("C", "c", "explicit", undefined, [], ["z"]);
      api.addConnection("a", "b", "drag", "x");
      api.addConnection("b", "a", "y", "mach");
    });
    const controller = createElementDraft(api);
    controller.begin({ elementId: "a" });
    controller.dispatch(controller.intent({ kind: "setOption", name: "fast", value: "false" }));
    expect(controller.getSnapshot().configuration?.warning).toContain("a.drag → b.x");
    expect(instance("a").conn).toHaveLength(1);
    act(() => {
      controller.dispatch(controller.intent({ kind: "commit" }));
    });
    expect(instance("a").conn).toHaveLength(0);
    expect(instance("b").conn).toHaveLength(0);
    act(() => api.undo());
    expect(instance("a").conn).toHaveLength(1);
    act(() => api.redo());
    const file = serializeN2Data(model());
    expect(validateInput(file).valid).toBe(true);
    expect(file.connections).toBeUndefined();
    const { data } = convert(file);
    applyExtraFields(data, file);
    expect(serializeN2Data(data)).toEqual(file);
    const group = snapshotGroup(data, "g")!;
    const copy = instantiateGroup(group.json, data)!;
    expect(inactiveOf(copy.children[0])[0].targetElementId).toBe(copy.children[1].id);
    act(() => {
      api.updateElementById("b", "B", "new", "explicit");
      api.addConnection("c", "new", "z", "x");
      change(true);
    });
    expect(instance("new").conn[0].inputName).toBe("mach");
    expect(instance("a").conn).toHaveLength(0);
    act(() => api.removeConnection("c", "new", "z", "x"));
    expect(instance("a").conn[0].targetElementId).toBe("new");
    act(() => {
      change(false);
      api.removeElementById("new");
    });
    expect(inactiveOf(instance("a"))).toEqual([]);
  });
});
