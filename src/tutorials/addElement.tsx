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
      <p>In Edit, {touch ? "tap" : "click"} the <strong>+</strong> at the bottom right of <strong>Performance</strong>.</p>
      {keyboard && <p>From the canvas, press {formatKey("Tab")}, then {formatKey("Enter")}.</p>}
      <details>
        <summary className="cursor-pointer text-accent-400">Other insertion points</summary>
        <p className="mt-2">The other diagonal <strong>+</strong> buttons insert before the first element or between elements.</p>
        <p className="mt-2">The <strong>+</strong> inside a group or partition adds its last member. The one on its bottom-right corner inserts after the container.</p>
      </details>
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
