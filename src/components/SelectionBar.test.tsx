// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SelectionBar from "./SelectionBar";

const noop = () => {};

function renderBar(props: Partial<React.ComponentProps<typeof SelectionBar>> = {}) {
  const defaults = {
    selected: [],
    onWrap: noop,
    onRemoveSelection: noop,
    onClear: noop,
    ...props,
  };
  return render(<SelectionBar {...defaults} />);
}

const twoSelected = [
  { id: "aero", name: "Aerodynamics" },
  { id: "struct", name: "Structures" },
];

describe("SelectionBar", () => {
  it("shows the cmd-click hint when nothing is selected", () => {
    renderBar();
    expect(screen.getByText(/⌘-click elements to select them/)).toBeInTheDocument();
    expect(screen.queryByTestId("wrap-group-btn")).not.toBeInTheDocument();
  });

  it("renders a chip per selected element", () => {
    renderBar({ selected: twoSelected });
    expect(screen.getByTestId("selection-chip-aero")).toHaveTextContent("Aerodynamics");
    expect(screen.getByTestId("selection-chip-struct")).toHaveTextContent("Structures");
  });

  it("clicking a chip removes that element from the selection", async () => {
    const onRemoveSelection = vi.fn();
    renderBar({ selected: twoSelected, onRemoveSelection });
    await userEvent.click(screen.getByTestId("selection-chip-aero"));
    expect(onRemoveSelection).toHaveBeenCalledWith("aero");
  });

  it("wrap buttons call onWrap with the container type", async () => {
    const onWrap = vi.fn();
    renderBar({ selected: twoSelected, onWrap });
    await userEvent.click(screen.getByTestId("wrap-group-btn"));
    expect(onWrap).toHaveBeenCalledWith("group");
    await userEvent.click(screen.getByTestId("wrap-partition-btn"));
    expect(onWrap).toHaveBeenCalledWith("partition");
  });

  it("Clear calls onClear", async () => {
    const onClear = vi.fn();
    renderBar({ selected: twoSelected, onClear });
    await userEvent.click(screen.getByTestId("selection-clear-btn"));
    expect(onClear).toHaveBeenCalled();
  });
});
