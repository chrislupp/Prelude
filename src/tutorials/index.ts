// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { convert, validateInput } from "mdo-n2";
import type { N2Data, N2Input } from "mdo-n2";
import type { TourContext, TourStep } from "../utils/tour";
import { editorTourSteps } from "./editorTour";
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
}

/** A bundled diagram, validated as a file the user opened would be. */
function practice(json: unknown, name: string): () => N2Data {
  return () => {
    const validation = validateInput(json);
    if (!validation.valid) throw new Error(`The ${name} tutorial's diagram is invalid: ${validation.errors.join("; ")}`);
    return convert(json as N2Input).data;
  };
}

export const TUTORIALS: Tutorial[] = [
  {
    id: "editor",
    name: "Editor Tour",
    description: "Every control in the editor",
    diagram: practice(aerostructuralWing, "editor tour"),
    steps: editorTourSteps,
    firstRun: true,
  },
];

export function tutorialById(id: string): Tutorial | undefined {
  return TUTORIALS.find((tutorial) => tutorial.id === id);
}
