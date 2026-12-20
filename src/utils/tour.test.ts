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

import { describe, it, expect, afterEach } from "vitest";
import { convert } from "mdo-n2";
import type { N2Input } from "mdo-n2";
import practiceWing from "../tutorials/aerostructural-wing.json";
import { TUTORIALS, tutorialById } from "../tutorials";
import { editorTourSteps } from "../tutorials/editorTour";
import { analyzeDiagram } from "./diagnostics";
import { clipToViewport, currentTour, endTour, firstRunTutorialSeen, markFirstRunTutorialSeen, onTourChange, placePlate, requestTour, unionRect } from "./tour";

const practiceDiagram = () => tutorialById("editor")!.diagram();

afterEach(() => endTour());

describe("the practice diagram", () => {
  it("is the quick start's wing, with its solver group", () => {
    const data = practiceDiagram();
    expect(data.disciplines.map((d) => d.id)).toEqual(["opt", "mda", "perf"]);
    expect(data.disciplines[1].children.map((c) => c.type)).toEqual(["solver", "explicit", "implicit"]);
  });

  it("opens without anything to repair", () => {
    expect(convert(practiceWing as N2Input).warnings).toEqual([]);
  });

  it("has nothing for the Problems panel to report", () => {
    // A tour that opens on a badge would be explaining a broken model.
    expect(analyzeDiagram(practiceDiagram()).filter((p) => p.severity !== "note")).toEqual([]);
  });
});

describe("the tutorials", () => {
  it("each have an id of their own, and one at most starts on first launch", () => {
    expect(new Set(TUTORIALS.map((t) => t.id)).size).toBe(TUTORIALS.length);
    expect(TUTORIALS.filter((t) => t.firstRun).length).toBeLessThanOrEqual(1);
  });

  it("opens a clean diagram except for the feedback exercise's one missing solver", () => {
    for (const tutorial of TUTORIALS) {
      const issues = analyzeDiagram(tutorial.diagram()).filter(p => p.severity !== "note");
      expect(issues.map(p => p.rule), tutorial.id).toEqual(tutorial.task === "problems" ? ["unsolved-loop"] : []);
    }
  });

  it.each(["start", "editor"])("keeps iPad input help in %s when a trackpad replaces touch", id => {
    const steps = tutorialById(id)!.steps;
    const inputs = (touch: boolean, rendererMenu: boolean) =>
      steps({ touch, rendererMenu }).find(step => step.id === "ipad-controls");
    expect(inputs(true, true)?.body).toContain("Apple Pencil");
    expect(inputs(false, true)).toEqual(inputs(true, true));
    expect(inputs(true, false)).toBeUndefined();
    expect(inputs(false, false)).toBeUndefined();
  });

  it("give a fresh diagram each time, so one run's edits never reach the next", () => {
    const tutorial = tutorialById("editor")!;
    expect(tutorial.diagram()).not.toBe(tutorial.diagram());
  });
});

describe("the running tutorial", () => {
  it("is asked for and ended, telling whoever listens", () => {
    const heard: unknown[] = [];
    const stop = onTourChange(() => heard.push(currentTour()));
    requestTour("editor", true);
    requestTour("editor", true);
    requestTour("editor");
    endTour();
    endTour();
    stop();
    expect(heard).toEqual([{ id: "editor", automatic: true }, { id: "editor", automatic: false }, null]);
  });
});

describe("the first launch", () => {
  it("is remembered once marked", () => {
    localStorage.clear();
    expect(firstRunTutorialSeen()).toBe(false);
    markFirstRunTutorialSeen();
    expect(firstRunTutorialSeen()).toBe(true);
  });
});

describe("the editor tour's steps", () => {
  it("says click to a pointer and tap to a finger", () => {
    const pointer = editorTourSteps({ touch: false }).find((s) => s.id === "connections")!;
    const finger = editorTourSteps({ touch: true }).find((s) => s.id === "connections")!;
    expect(pointer.body).toMatch(/^Click/);
    expect(finger.body).toMatch(/^Tap/);
    expect(finger.body).not.toMatch(/click/i);
  });

  it("never tells a finger to hover", () => {
    for (const step of editorTourSteps({ touch: true })) expect(step.body).not.toMatch(/\b(point at|hover)/i);
  });

  it("falls back to More for every step the toolbar can move into it", () => {
    const overflowing = ["types", "settings"];
    for (const step of editorTourSteps({ touch: false })) {
      const toMore = step.targets[step.targets.length - 1].includes("toolbar-more");
      expect(toMore, step.id).toBe(overflowing.includes(step.id));
      expect(step.inMore === true, step.id).toBe(toMore);
    }
  });
});

describe("placePlate", () => {
  const viewport = { width: 1200, height: 800 };
  const plate = { width: 300, height: 160 };

  it("goes right of a control in the toolbar's column, centred on it", () => {
    const place = placePlate({ left: 16, top: 300, width: 44, height: 44 }, plate, viewport);
    expect(place.side).toBe("right");
    expect(place.left).toBe(16 + 44 + 14);
    expect(place.top).toBe(322 - 80);
  });

  it("stays inside the window when the control is near an edge", () => {
    const place = placePlate({ left: 16, top: 740, width: 44, height: 44 }, plate, viewport);
    expect(place.top).toBe(800 - 16 - 160);
  });

  it("goes above something at the bottom right that has no room beside it", () => {
    const place = placePlate({ left: 1000, top: 700, width: 180, height: 80 }, plate, viewport);
    expect(place.side).toBe("above");
    expect(place.top).toBe(700 - 14 - 160);
  });

  it("sits over a target that fills the window", () => {
    const place = placePlate({ left: 0, top: 0, width: 1200, height: 800 }, plate, viewport);
    expect(place).toEqual({ left: 1200 - 16 - 300, top: 800 - 16 - 160, side: "over" });
  });
});

describe("rectangles", () => {
  it("joins the drawn ones and ignores the empty", () => {
    expect(unionRect([
      { left: 10, top: 10, width: 10, height: 10 },
      { left: 10, top: 30, width: 10, height: 10 },
      { left: 0, top: 0, width: 0, height: 0 },
    ])).toEqual({ left: 10, top: 10, width: 10, height: 30 });
    expect(unionRect([{ left: 0, top: 0, width: 0, height: 0 }])).toBeNull();
  });

  it("cuts to the window, and finds nothing off it", () => {
    const viewport = { width: 100, height: 100 };
    expect(clipToViewport({ left: -50, top: 20, width: 100, height: 200 }, viewport)).toEqual({ left: 0, top: 20, width: 50, height: 80 });
    expect(clipToViewport({ left: 200, top: 0, width: 10, height: 10 }, viewport)).toBeNull();
  });
});
