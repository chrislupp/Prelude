// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { convert, validateInput } from "mdo-n2";
import type { N2Data, N2Input } from "mdo-n2";
import type { TourContext, TourStep } from "../utils/tour";
import { editorTourSteps, tool } from "./editorTour";
import aerostructuralWing from "./aerostructural-wing.json";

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
  /** The last step hands control to the learner in the relevant editor. */
  task?: "edit" | "connections" | "problems" | "processes" | "export";
}

/** A bundled diagram, validated as a file the user opened would be. */
function practice(json: unknown, name: string): () => N2Data {
  return () => {
    const validation = validateInput(json);
    if (!validation.valid) throw new Error(`The ${name} tutorial's diagram is invalid: ${validation.errors.join("; ")}`);
    return convert(json as N2Input).data;
  };
}

const wing = practice(aerostructuralWing, "wing");
const pair = [
  { id: "aero", name: "Aerodynamics", type: "explicit", outputs: ["lift"] },
  { id: "struct", name: "Structures", type: "explicit", inputs: ["lift"] },
];
const lift = { source: "aero.lift", sink: "struct.lift" };

function exercise(title: string, goal: string, label: string, action: string, instructions: string) {
  return ({ touch }: TourContext): TourStep[] => [
    { id: "goal", title, targets: ["svg.touch-canvas #n2"], body: goal },
    { id: "task", title: action, targets: [tool(label)], body: instructions.replace("{choose}", touch ? "Tap" : "Click") },
  ];
}

export const TUTORIALS: Tutorial[] = [
  {
    id: "start", name: "Getting Started", description: "Make your first edit on a practice wing",
    firstRun: true, diagram: wing, task: "edit",
    steps: exercise("Explore a practice wing",
      "The diagonal shows the elements of the model. Circles show where data flows between them. This is a practice copy. You can safely explore it after the tour.",
      "Edit", "Rename a discipline",
      "Choose Try it to open Aerodynamics. Change its name to Wing Aerodynamics and choose Save. Use Undo beside the document name to restore the original."),
  },
  {
    id: "connect", name: "Connect Elements", description: "Send lift from Aerodynamics to Structures",
    diagram: practice({ disciplines: pair }, "connection"), task: "connections",
    steps: exercise("Pass lift to Structures",
      "Aerodynamics produces lift. Structures needs it as an input. Their connection belongs in the top right, where the Aerodynamics row meets the Structures column.",
      "Edit connections", "Wire the two ports",
      "{choose} the faint circle above the diagonal. Choose lift under Outputs, then lift under Inputs. A solid route between the elements confirms the connection."),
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
      "{choose} the warning to locate the loop. Use the wand to apply the suggested fix. Look for the solver on the diagonal and check that the warning clears."),
  },
  {
    id: "process", name: "Draw a Process", description: "Set the order in which the disciplines run",
    diagram: practice({ disciplines: pair, connections: [lift] }, "process"), task: "processes",
    steps: exercise("Choose the run order",
      "The band shows lift flowing to Structures. Draw a process to show that Aerodynamics runs first and Structures runs second.",
      "Edit processes", "Draw the two steps",
      "{choose} Aerodynamics, then Structures. Check the numbered steps and choose Add process. The arrow shows the run order."),
  },
  {
    id: "figure", name: "Export a Figure", description: "Size the wing for a publication",
    diagram: wing, task: "export",
    steps: exercise("Prepare a figure",
      "Fit this wing into a four-inch column. The white page in Export shows what the file will contain.",
      "Export", "Size and check the page",
      "Select PDF and set the width to 4 inches. Choose Fit to page and check the font size. Select Auto-fit on page resize to keep the model in view as you adjust the page."),
  },
  {
    id: "editor", name: "Editor Tour", description: "Every control in the editor",
    diagram: wing, steps: editorTourSteps,
  },
];

export function tutorialById(id: string): Tutorial | undefined {
  return TUTORIALS.find((tutorial) => tutorial.id === id);
}
