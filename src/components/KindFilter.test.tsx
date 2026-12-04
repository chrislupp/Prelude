// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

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
