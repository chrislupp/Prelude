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

import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import ActionBar from "./ActionBar";

/**
 * jsdom lays nothing out, so the window, the view pill, and the bar are given
 * the sizes they have on the screens in question.
 */
function layout({ window: windowWidth, bar }: { window: number; bar: number }) {
  Object.defineProperty(window, "innerWidth", { value: windowWidth, configurable: true });
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(function (this: HTMLElement) {
    return this.dataset.testid === "bar" ? bar : 0;
  });
  // The pill: 16px in, 329px wide, 52px tall under a finger.
  const pill = document.createElement("div");
  pill.setAttribute("data-view-pill", "");
  pill.getBoundingClientRect = () => ({ left: 16, right: 345, width: 329, height: 52, top: 0, bottom: 52, x: 16, y: 0, toJSON: () => ({}) });
  document.body.append(pill);
}

afterEach(() => {
  vi.restoreAllMocks();
  document.querySelector("[data-view-pill]")?.remove();
  Object.defineProperty(window, "innerWidth", { value: 1024, configurable: true });
});

const renderBar = () =>
  render(
    <ActionBar testId="bar">
      <span>Group</span>
    </ActionBar>,
  );

describe("ActionBar", () => {
  it("is centered where there is no pill to mind", () => {
    renderBar();
    expect(screen.getByTestId("bar")).toHaveAttribute("data-placement", "centered");
  });

  it("stays centered in a window wide enough to clear the pill", () => {
    layout({ window: 1376, bar: 548 });
    renderBar();
    expect(screen.getByTestId("bar")).toHaveAttribute("data-placement", "centered");
  });

  // An 11-inch iPad on its side: centered, the bar would start under the pill.
  it("starts just past the pill when centered would run under it", () => {
    layout({ window: 1194, bar: 548 });
    renderBar();
    const bar = screen.getByTestId("bar");
    expect(bar).toHaveAttribute("data-placement", "beside");
    expect(bar.style.left).toBe("357px");
  });

  // The same iPad upright: 1:1, Fit, and Views were under the bar.
  it("goes a row above the pill when there is no room beside it", () => {
    layout({ window: 834, bar: 548 });
    renderBar();
    const bar = screen.getByTestId("bar");
    expect(bar).toHaveAttribute("data-placement", "above");
    // The pill's 52px and an 8px gap, on top of the bar's own bottom margin.
    expect(bar.style.bottom).toContain("60px");
  });

  // Hung from `left: 50%` and left to size itself, a plate is offered half the
  // window and squeezes its chips to fit.
  it("takes its content's width rather than half the window's", () => {
    renderBar();
    expect(screen.getByTestId("bar").style.width).toBe("max-content");
  });
});
