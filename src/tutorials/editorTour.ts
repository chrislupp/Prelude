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

import { actionKeyLabel, formatActionShortcut, formatKey } from "../utils/shortcuts";
import type { TourContext, TourStep } from "../utils/tour";

/**
 * The editor tour: every control on the editor's document bar, toolbar and view pill, one
 * at a time, on the quick start's aerostructural wing.
 */

/** A toolbar button in the column, by its accessible name. */
export const tool = (label: string) => `[data-testid="toolbar"] > button[aria-label="${label}"]`;
const action = (label: string) => `[data-testid="document-chip"] button[aria-label="${label}"]`;
const MORE = '[data-testid="toolbar"] [data-testid="toolbar-more"]';

// Keep this step available when the last pointer was a trackpad. A learner
// may switch between any of these inputs without leaving the tutorial.
export const iPadControls: TourStep = {
  id: "ipad-controls",
  targets: ["svg.touch-canvas"],
  title: "Editing on iPad",
  body: "In Edit, tap an element with your finger or Apple Pencil to select it. Tap again to open it. To select several, press and hold each one.\n\n" +
    "With a trackpad or mouse, click once to open an element. Pinch on the screen or trackpad to zoom.\n\n" +
    `With a keyboard, press ${formatKey("a")} or choose Edit from the Mode menu. On the canvas, use the arrow keys to move and ${formatKey("enter")} to open an element.`,
};

/**
 * The steps, in the order a model is made: what is open, how it reads, the
 * four tools, then keeping, publishing, and checking it, and the way out.
 */
export function editorTourSteps({ touch, rendererMenu }: TourContext): TourStep[] {
  const click = touch ? "tap" : "click";
  const Click = touch ? "Tap" : "Click";
  return [
    {
      id: "document",
      targets: ['[data-testid="document-chip"]'],
      title: "The open model",
      body:
        "This practice copy stays open after the tour. Home closes it without saving. The matrix beside the name highlights feedback.",
    },
    {
      id: "diagram",
      targets: ["svg.touch-canvas #n2"],
      title: "The N2 diagram",
      body:
        "Elements sit on the diagonal. Where one's row meets another's column, a coupling carries data from the row to the column. " +
        "Above the diagonal it runs forward; below it, it is feedback, and the pair has to be iterated. " +
        "Here a solver converges Aerodynamics and Structures, and the optimizer drives the whole wing.",
    },
    ...(rendererMenu ? [iPadControls] : []),
    {
      id: "pan",
      targets: [tool("Pan")],
      title: "Pan",
      keys: [formatKey("v")],
      body: touch
        ? "Inspect the model and move around it. Drag to pan and pinch to zoom."
        : "Inspect the model and move around it. Drag or scroll to pan; pinch or turn the wheel to zoom. " +
          "Point at a coupling to see the variables it carries, and click it to pin that card to the canvas.",
    },
    {
      id: "edit",
      targets: [tool("Edit")],
      title: "Edit",
      keys: [formatKey("a")],
      body: touch
        ? "Tap a + on the diagonal to insert there. The + inside a group or partition, off the diagonal, adds its last member. " +
          "Tap an element to select it, then tap again to open it. Drag it to reorder it or move it into or out of a group. The dashed outline shows where it will land."
        : "Click a + on the diagonal to insert there. The + inside a group or partition, off the diagonal, adds its last member. " +
          `Click an element to open it, or hold ${actionKeyLabel()} and click to select several. Drag to reorder or move into or out of a group. The dashed outline shows where it will land.`,
    },
    {
      id: "connections",
      targets: [tool("Edit connections")],
      title: "Edit connections",
      keys: [formatKey("c")],
      body:
        `${Click} a faint ring where a row meets a column. For a new connection, the row's element is the source and the column's the target. ` +
        `Then ${click} an output and an input to wire them. A coupling that lands below the diagonal is feedback.`,
    },
    {
      id: "processes",
      targets: [tool("Edit processes")],
      title: "Edit processes",
      keys: [formatKey("x")],
      body:
        `${Click} elements in the order they run to draw the solution procedure over the matrix. ` +
        `${Click}ing a group adds its members, and a group with a solver becomes a loop through it.`,
    },
    {
      id: "history",
      targets: [`${action("Undo")}, ${action("Redo")}`],
      title: "Undo and Redo",
      keys: [formatActionShortcut("z"), formatActionShortcut("z", { shift: true })],
      body: "Every change to the model can be taken back, and put back again.",
    },
    {
      id: "save",
      targets: ['[data-testid="document-chip"]'],
      title: "Save",
      keys: [formatActionShortcut("s")],
      body:
        "On your own diagrams, Save appears beside Undo. A dot marks unsaved changes. " +
        "Save writes to a JSON file or a cloud connected in Settings. Practice diagrams stay temporary.",
    },
    {
      id: "export",
      targets: [tool("Export")],
      title: "Export",
      keys: [formatKey("e")],
      body: "Frames the diagram as a figure sized for the page, in inches, millimetres, or centimetres, and saves it as SVG or PDF on white.",
    },
    {
      id: "problems",
      targets: [tool("Problems")],
      title: "Problems",
      keys: [formatActionShortcut("m", { shift: true })],
      body:
        "Checks the model against the formalism: feedback no solver converges, connections to variables that are gone, processes that skip their solver. " +
        "Each problem comes with a fix where there is one. The badge counts what is left.",
    },
    {
      id: "types",
      targets: [tool("Types"), MORE],
      inMore: true,
      title: "Types",
      keys: [formatKey("t")],
      body: "Open the Library to see the element types used in this diagram and save them for reuse.",
    },
    {
      id: "settings",
      targets: [tool("Settings"), MORE],
      inMore: true,
      title: "Settings",
      keys: [formatActionShortcut(",")],
      body: "Appearance and palette, the diagram's own style, and the cloud account your diagrams can be kept in.",
    },
    {
      id: "view",
      targets: ['[data-testid="view-controls"]'],
      title: "Zoom and views",
      body:
        "Zoom, actual size, and fit to screen. Views keeps named cameras, with which groups were collapsed, " +
        "so a review can step from one part of the model to the next.",
    },
  ];
}
