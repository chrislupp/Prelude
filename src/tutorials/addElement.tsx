// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import type { ElementDraftSnapshot } from "../application/elementDraft";
import { formatKey } from "../utils/shortcuts";

const roles: Record<string, string> = {
  explicit: "An Explicit Discipline computes outputs directly from inputs.",
  implicit: "An Implicit Discipline solves equations to find its outputs.",
  driver: "A Driver sets design variables and evaluates objectives and constraints.",
  solver: "A Solver iterates coupled disciplines until they agree.",
  datablock: "A Datablock supplies fixed data to the model.",
  group: "A Group holds elements solved together inside a solid boundary.",
  partition: "A Partition organizes elements inside a dashed boundary.",
};

/** Follow the open editor so the explanations stay put while someone types. */
export function addElementStep(element: ElementDraftSnapshot, choosing: boolean, touch: boolean, keyboard: boolean) {
  if (choosing) return {
    title: "Choose Custom Element",
    body: <>
      <p><strong>Position</strong> sets the order along the diagonal. Choose <strong>Custom Element</strong> to define it yourself.</p>
      <p>Pick a type from <strong>In this diagram</strong> or <strong>Library</strong>. If it has a sliders button, choose the name to use all defaults or the sliders to change options and preview inputs and outputs.</p>
      <p>If you’ve saved a group, choose it under <strong>Groups</strong> to insert all its members at once.</p>
    </>,
  };

  if (!element.open || element.mode !== "add") return {
    title: "Add an element",
    body: <>
      <p>In Edit, {touch ? "tap" : "click"} the <strong>+</strong> at the bottom right of <strong>Performance</strong> to add the next element.</p>
      <p>Other diagonal <strong>+</strong> buttons insert before the first element or between elements.</p>
      <p>The <strong>+</strong> inside a group or partition adds its last member. The one on its bottom-right corner inserts after the container.</p>
      {keyboard && <p>From the canvas, press {formatKey("Tab")} to reach the final <strong>+</strong>, then {formatKey("Enter")} to open it.</p>}
    </>,
  };

  if (element.linkedType) return {
    title: `Configure ${element.linkedType.name}`,
    body: <p>Choose the options and check the inputs and outputs in <strong>Preview</strong>. Choose <strong>Add</strong> to place the element.</p>,
  };

  return {
    title: "Define Efficiency",
    body: <>
      <p><strong>Type</strong> sets the element’s role. {roles[element.values.type]} Use <strong>Explicit Discipline</strong> here.</p>
      <p><strong>Name</strong> is the label on the diagram. Enter <strong>Efficiency</strong>.</p>
      <p><strong>ID</strong> uniquely identifies the element in connections and processes. Prelude suggests one from the name. You can change it.</p>
      {element.supportsIO && <>
        <p><strong>Inputs</strong> are values it receives. Enter <code>lift</code> and <code>drag</code>, using <strong>+</strong> after each.</p>
        <p><strong>Outputs</strong> are values it produces. Enter <code>ratio</code> for lift divided by drag.</p>
      </>}
      <p>Choose <strong>Add</strong> to place the element. Drag it along the diagonal in Edit to move it, including into or out of a group.</p>
    </>,
  };
}
