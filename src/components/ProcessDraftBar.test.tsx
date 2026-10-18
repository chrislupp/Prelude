// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { afterEach, describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ProcessDraftBar from "./ProcessDraftBar";
import { resetPointerKind } from "../hooks/usePointerKind";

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
  afterEach(() => resetPointerKind());

  it("speaks to a finger without naming keys", () => {
    const { rerender } = renderBar();
    fireEvent.pointerDown(window, { pointerType: "touch" });
    expect(screen.getByText(/Tap elements in order/)).toBeInTheDocument();
    expect(screen.queryByText(/Esc to leave/)).toBeNull();
    rerender(<ProcessDraftBar steps={twoSteps} arrow onArrowChange={noop} onRemoveStep={noop} onCommit={noop} onCancel={noop} />);
    expect(screen.getByTestId("draft-commit-btn")).toHaveTextContent(/^Add process$/);
    expect(screen.queryByText(/undo step/)).toBeNull();
  });

  it("shows a hint when no steps are drafted", () => {
    renderBar();
    expect(screen.getByTestId("process-draft-bar")).toHaveTextContent("Click elements in order");
    expect(screen.queryByTestId("draft-commit-btn")).not.toBeInTheDocument();
  });

  it("lists drafted steps in order with their numbers", () => {
    renderBar({ steps: twoSteps });
    expect(screen.getByTestId("draft-step-0")).toHaveTextContent("Optimizer");
    expect(screen.getByTestId("draft-step-1")).toHaveTextContent("Aerodynamics");
  });

  it("disables commit with fewer than two steps", () => {
    renderBar({ steps: [twoSteps[0]] });
    expect(screen.getByTestId("draft-commit-btn")).toBeDisabled();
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
