// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ProcessDraftBar from "./ProcessDraftBar";

const noop = () => {};

function renderBar(props: Partial<React.ComponentProps<typeof ProcessDraftBar>> = {}) {
  const defaults = {
    steps: [],
    arrow: true,
    onArrowChange: noop,
    onRemoveStep: noop,
    onCommit: noop,
    onCancel: noop,
    ...props,
  };
  return render(<ProcessDraftBar {...defaults} />);
}

const twoSteps = [
  { id: "opt", name: "Optimizer" },
  { id: "aero", name: "Aerodynamics" },
];

describe("ProcessDraftBar", () => {
  // A bar with nothing to act on would only explain the mode.
  it("stays away until the first step is drafted", () => {
    renderBar();
    expect(screen.queryByTestId("process-draft-bar")).not.toBeInTheDocument();
  });

  it("lists drafted steps in order with their numbers", () => {
    renderBar({ steps: twoSteps });
    expect(screen.getByTestId("draft-step-0")).toHaveTextContent("Optimizer");
    expect(screen.getByTestId("draft-step-1")).toHaveTextContent("Aerodynamics");
  });

  it("disables commit with fewer than two steps", () => {
    renderBar({ steps: [twoSteps[0]] });
    expect(screen.getByTestId("draft-commit-btn")).toBeDisabled();
    expect(screen.getByTestId("draft-commit-btn")).toHaveAccessibleDescription(/Add another step/);
    expect(screen.getByTestId("draft-step-0")).toHaveAccessibleName("Remove step 1, Optimizer");
  });

  it("commits the draft", async () => {
    const onCommit = vi.fn();
    renderBar({ steps: twoSteps, onCommit });
    await userEvent.click(screen.getByTestId("draft-commit-btn"));
    expect(onCommit).toHaveBeenCalled();
  });

  it("removes a step when its chip is clicked", async () => {
    const onRemoveStep = vi.fn();
    renderBar({ steps: twoSteps, onRemoveStep });
    await userEvent.click(screen.getByTestId("draft-step-1"));
    expect(onRemoveStep).toHaveBeenCalledWith(1);
  });

  it("toggles arrowheads", async () => {
    const onArrowChange = vi.fn();
    renderBar({ steps: twoSteps, onArrowChange });
    await userEvent.click(screen.getByTestId("draft-arrow-checkbox"));
    expect(onArrowChange).toHaveBeenCalledWith(false);
  });

  it("cancels the draft", async () => {
    const onCancel = vi.fn();
    renderBar({ steps: twoSteps, onCancel });
    await userEvent.click(screen.getByTestId("draft-cancel-btn"));
    expect(onCancel).toHaveBeenCalled();
  });
});

// The fallback for a phone whose toolbar stands in a strip along one edge
// (iPhone Duo). The page hands the bar lanes only when there is such a strip.
describe("ProcessDraftBar beside a toolbar strip", () => {
  const lanes = { top: { left: 0, right: 74 }, bottom: { left: 260, right: 74 } };

  it("is placed as everywhere else where there is no strip", () => {
    renderBar({ steps: twoSteps });
    expect(screen.getByTestId("process-draft-bar")).toHaveAttribute("data-placement", "centered");
  });

  it("centers in the lane beside the strip", () => {
    Object.defineProperty(window, "innerWidth", { value: 874, configurable: true });
    renderBar({ steps: twoSteps, lanes });
    const bar = screen.getByTestId("process-draft-bar");
    expect(bar).toHaveAttribute("data-placement", "bottom");
    expect(bar.style.left).toBe("530px");
    Object.defineProperty(window, "innerWidth", { value: 1024, configurable: true });
  });
});

describe("ProcessDraftBar while the editor is busy", () => {
  it("holds every action", () => {
    renderBar({ steps: twoSteps, disabled: true });
    for (const button of screen.getAllByRole("button")) expect(button).toBeDisabled();
    expect(screen.getByTestId("draft-arrow-checkbox")).toBeDisabled();
  });
});
