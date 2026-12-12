// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { actionKeyLabel, formatActionShortcut, formatKey } from "../utils/shortcuts";
import type { TourContext, TourStep } from "../utils/tour";

/**
 * The editor tour: every control on the editor's toolbar and view pill, one
 * at a time, on the quick start's aerostructural wing. It is the tutorial
 * that starts by itself the first time the app is opened.
 */

/** A toolbar button in the column, by its accessible name. */
const tool = (label: string) => `[data-testid="toolbar"] > button[aria-label="${label}"]`;
const MORE = '[data-testid="toolbar"] [data-testid="toolbar-more"]';

/**
 * The steps, in the order a model is made: what is open, how it reads, the
 * four tools, then keeping, publishing, and checking it, and the way out.
 */
export function editorTourSteps({ touch }: TourContext): TourStep[] {
  const click = touch ? "tap" : "click";
  const Click = touch ? "Tap" : "Click";
  return [
    {
      id: "document",
      targets: ['[data-testid="document-chip"]'],
      title: "The open model",
      body:
        "Its name, beside its coupling matrix drawn small: couplings that run forward above the diagonal, and feedback below it, picked out in colour. " +
        "A dot after the name means there are changes not yet saved.",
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
        ? "Add and change elements. Tap near the diagonal and a + appears where an element can go. " +
          "Tap an element to select it, and the bar at the bottom carries what can be done to it: edit, group, partition, delete. Tap it again to open it."
        : "Add and change elements. A + follows the pointer along the diagonal to wherever an element can go. " +
          `Click an element to open it in the inspector, or hold ${actionKeyLabel()} and click to select several, then group or partition them from the bar at the bottom.`,
    },
    {
      id: "connections",
      targets: [tool("Edit connections")],
      title: "Edit connections",
      keys: [formatKey("c")],
      body:
        `${Click} the cell where a row meets a column: the row's element is the source and the column's the target. ` +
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
      targets: [`${tool("Undo")}, ${tool("Redo")}`, MORE],
      inMore: true,
      title: "Undo and Redo",
      keys: [formatActionShortcut("z"), formatActionShortcut("z", { shift: true })],
      body: "Every change to the model can be taken back, and put back again.",
    },
    {
      id: "save",
      targets: [tool("Save"), MORE],
      inMore: true,
      title: "Save",
      keys: [formatActionShortcut("s")],
      body:
        "Writes the model to a JSON file, or to a cloud connected in Settings. " +
        "This practice diagram is yours to change; nothing is written until you save it.",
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
      id: "places",
      targets: [`${tool("Home")}, ${tool("Types")}`, MORE],
      inMore: true,
      title: "Home and Types",
      keys: [formatActionShortcut("h", { shift: true }), formatKey("t")],
      body: "Home goes back to your diagrams. Types opens the element types this diagram uses, in the Library, where reusable ones are kept.",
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
