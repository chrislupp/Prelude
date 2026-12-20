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

import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import KindFilter, { countKinds } from "./KindFilter";

const counts = countKinds([{ type: "driver" }, { type: "driver" }, { type: "solver" }]);

/**
 * The kind filter comes in two forms, and the bar's width (a container query)
 * shows one of them: the tabs where they fit on one row, the picker where they
 * would not. jsdom applies no stylesheet, so both are in the document here.
 */
describe("KindFilter", () => {
  it("offers every kind with its count in the picker form", () => {
    render(<KindFilter counts={counts} typeTab="all" onSelectTab={vi.fn()} controls="list" />);
    const picker = screen.getByTestId("type-kind-select");
    expect(Array.from(picker.querySelectorAll("option")).map((o) => o.textContent)).toEqual([
      "All (3)",
      "Explicit (0)",
      "Implicit (0)",
      "Solver (1)",
      "Driver (2)",
      "Datablock (0)",
    ]);
    expect(picker).toHaveValue("all");
  });

  it("filters from the picker as it does from a tab", async () => {
    const onSelectTab = vi.fn();
    render(<KindFilter counts={counts} typeTab="all" onSelectTab={onSelectTab} controls="list" />);
    await userEvent.selectOptions(screen.getByTestId("type-kind-select"), "driver");
    expect(onSelectTab).toHaveBeenCalledWith("driver");
    await userEvent.click(screen.getByTestId("type-tab-solver"));
    expect(onSelectTab).toHaveBeenLastCalledWith("solver");
  });

  // Hidden or shown by the container query, never wrapped onto a second row.
  it("shows the tabs and hides the picker by the bar's width", () => {
    render(<KindFilter counts={counts} typeTab="all" onSelectTab={vi.fn()} controls="list" />);
    expect(screen.getByRole("tablist")).toHaveClass("hidden", "@min-[44rem]:flex", "flex-nowrap");
    expect(screen.getByTestId("type-kind-select").closest(".select-field")!.parentElement).toHaveClass("@min-[44rem]:hidden");
  });
});
