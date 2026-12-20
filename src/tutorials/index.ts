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

import { convert, validateInput } from "mdo-n2";
import type { N2Data, N2Input } from "mdo-n2";
import type { TourContext, TourStep } from "../utils/tour";
import { editorTourSteps, iPadControls, tool } from "./editorTour";
import aerostructuralWing from "./aerostructural-wing.json";

export type PracticeTask = "add" | "edit" | "connections" | "problems" | "processes" | "export";

/**
 * A tutorial: a practice diagram, and the controls to walk across over it.
 * Each one is a row in Home's Tutorials section, in the order listed here.
 *
 * To add one, write its steps beside `editorTour.ts` (a step lights whatever
 * its selectors find on screen, and is left out when they find nothing), give
 * it a diagram, and add it to `TUTORIALS`.
 */
export interface Tutorial {
  id: string;
  /** The row's name on Home. */
  name: string;
  /** The row's one line under the name. */
  description: string;
  /** A fresh copy of the diagram it runs on, opened untitled and unchanged. */
  diagram: () => N2Data;
  steps: (context: TourContext) => TourStep[];
  /** Starts by itself the first time the app is opened. One tutorial at most. */
  firstRun?: boolean;
  /** Try it switches from the spotlight to the live guide in this editor. */
  task?: PracticeTask;
}

/** A bundled diagram, validated as a file the user opened would be. */
function practice(json: unknown, name: string): () => N2Data {
  return () => {
    const validation = validateInput(json);
    if (!validation.valid) throw new Error(`The ${name} tutorial's diagram is invalid: ${validation.errors.join("; ")}`);
    return convert(json as N2Input).data;
  };
}

export const wing = practice(aerostructuralWing, "wing");
const pair = [
  { id: "aero", name: "Aerodynamics", type: "explicit", outputs: ["lift"] },
  { id: "struct", name: "Structures", type: "explicit", inputs: ["lift"] },
];
const lift = { source: "aero.lift", sink: "struct.lift" };

function exercise(title: string, goal: string, label: string, action: string, instructions: string) {
  return (): TourStep[] => [
    { id: "goal", title, targets: ["svg.touch-canvas #n2"], body: goal },
    { id: "task", title: action, targets: [tool(label)], body: instructions },
  ];
}

export const TUTORIALS: Tutorial[] = [
  {
    id: "start", name: "Getting Started", description: "Add an element and rename a discipline on a practice wing",
    firstRun: true, diagram: wing, task: "add",
    steps: ({ rendererMenu }) => [
      {
        id: "goal", title: "Explore a practice wing", targets: ["svg.touch-canvas #n2"],
        body: "The diagonal shows the elements of the model. Circles show where data flows between them. Practice edits last until you return Home.",
      },
      ...(rendererMenu ? [iPadControls] : []),
      {
        id: "task", title: "Add an element in Edit", targets: [tool("Edit")],
        body: "On a blank diagram, choose Add first element. On this wing, use a + on the diagonal. Choose Try it to add a calculation, then rename Aerodynamics and undo the rename.",
      },
    ],
  },
  {
    id: "connect", name: "Connect Elements", description: "Send lift from Aerodynamics to Structures",
    diagram: practice({ disciplines: pair }, "connection"), task: "connections",
    steps: exercise("Pass lift to Structures",
      "Aerodynamics produces lift. Structures needs it as an input. Their connection belongs in the top right, where the Aerodynamics row meets the Structures column.",
      "Edit connections", "Wire the two ports",
      "Choose Try it to start wiring. You’ll connect the lift output of Aerodynamics to the lift input of Structures."),
  },
  {
    id: "loop", name: "Solve a Loop", description: "Use Problems to add a solver for feedback",
    diagram: practice({
      disciplines: [{ ...pair[0], inputs: ["displacement"] }, { ...pair[1], outputs: ["displacement"] }],
      connections: [lift, { source: "struct.displacement", sink: "aero.displacement" }],
    }, "feedback"), task: "problems",
    steps: exercise("Find the feedback",
      "Lift loads the structure. Its displacement changes the aerodynamics. The circle below the diagonal carries displacement back, so the two disciplines need a solver.",
      "Problems", "Add the missing solver",
      "Choose Try it to open Problems. You’ll locate the feedback loop and apply the suggested fix."),
  },
  {
    id: "process", name: "Draw a Process", description: "Set the order in which the disciplines run",
    diagram: practice({ disciplines: pair, connections: [lift] }, "process"), task: "processes",
    steps: exercise("Choose the run order",
      "The band shows lift flowing to Structures. Draw a process to show that Aerodynamics runs first and Structures runs second.",
      "Edit processes", "Draw the two steps",
      "Choose Try it to start a process. You’ll select the disciplines in order and check the numbered steps before adding the process."),
  },
  {
    id: "figure", name: "Export a Figure", description: "Size the wing for a publication",
    diagram: wing, task: "export",
    steps: exercise("Prepare a figure",
      "Start with a four-inch column, then check the labels at print size. The white page shows what the file will contain.",
      "Export", "Size and check the page",
      "Choose Try it to open Export. You’ll size a PDF preview and check the fit and font size without saving a file."),
  },
  {
    id: "editor", name: "Editor Tour", description: "Every control in the editor",
    diagram: wing, steps: editorTourSteps,
  },
];

export function tutorialById(id: string): Tutorial | undefined {
  return TUTORIALS.find((tutorial) => tutorial.id === id);
}
