// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import TemplateModal from "./TemplateModal";

const noop = () => {};

function renderModal(props: Partial<React.ComponentProps<typeof TemplateModal>> = {}) {
  const defaultProps = { open: true, onClose: noop, onSubmit: noop, ...props };
  return render(<TemplateModal {...defaultProps} />);
}

describe("TemplateModal", () => {
  it("renders nothing when closed", () => {
    renderModal({ open: false });
    expect(screen.queryByText("New Type")).not.toBeInTheDocument();
  });

  it("renders the modal when open", () => {
    renderModal();
    expect(screen.getByText("New Type")).toBeInTheDocument();
    expect(screen.getByTestId("template-name-input")).toBeInTheDocument();
    expect(screen.getByTestId("template-type-select")).toBeInTheDocument();
  });

  it("shows Edit Type title in edit mode", () => {
    renderModal({ mode: "edit", initialValues: { name: "T", type: "solver", inputs: [], outputs: [] } });
    expect(screen.getByText("Edit Type")).toBeInTheDocument();
  });

  it("has only IO-supported type options", () => {
    renderModal();
    const select = screen.getByTestId("template-type-select") as HTMLSelectElement;
    const options = Array.from(select.options).map((o) => o.value);
    expect(options).toEqual(["explicit", "implicit", "solver", "driver", "datablock"]);
    expect(options).not.toContain("group");
    expect(options).not.toContain("partition");
  });

  it("Add button is disabled when name is empty", () => {
    renderModal();
    expect(screen.getByRole("button", { name: "Add" })).toBeDisabled();
  });

  it("Add button is enabled when name is filled", async () => {
    renderModal();
    await userEvent.type(screen.getByTestId("template-name-input"), "Aero Solver");
    expect(screen.getByRole("button", { name: "Add" })).toBeEnabled();
  });

  it("calls onSubmit with correct values", async () => {
    const onSubmit = vi.fn();
    renderModal({ onSubmit });

    await userEvent.type(screen.getByTestId("template-name-input"), "My Solver");
    await userEvent.selectOptions(screen.getByTestId("template-type-select"), "solver");
    await userEvent.type(screen.getByTestId("template-input-text"), "velocity{Enter}");
    await userEvent.type(screen.getByTestId("template-output-text"), "drag{Enter}");
    await userEvent.click(screen.getByRole("button", { name: "Add" }));

    expect(onSubmit).toHaveBeenCalledWith("My Solver", "solver", ["velocity"], ["drag"]);
  });

  it("calls onClose on Cancel", async () => {
    const onClose = vi.fn();
    renderModal({ onClose });
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("calls onClose on backdrop click", async () => {
    const onClose = vi.fn();
    renderModal({ onClose });
    await userEvent.click(screen.getByTestId("template-modal-backdrop"));
    expect(onClose).toHaveBeenCalled();
  });

  it("calls onClose on Escape key", async () => {
    const onClose = vi.fn();
    renderModal({ onClose });
    await userEvent.click(screen.getByTestId("template-name-input"));
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalled();
  });

  it("adds and removes input chips", async () => {
    renderModal();
    // Type name first to let requestAnimationFrame focus settle
    await userEvent.type(screen.getByTestId("template-name-input"), "Test");
    await userEvent.type(screen.getByTestId("template-input-text"), "velocity{Enter}");
    expect(screen.getAllByTestId("template-input-chip")).toHaveLength(1);

    await userEvent.click(screen.getByRole("button", { name: "Remove input velocity" }));
    expect(screen.queryByTestId("template-input-chip")).not.toBeInTheDocument();
  });

  it("adds and removes output chips", async () => {
    renderModal();
    await userEvent.type(screen.getByTestId("template-name-input"), "Test");
    await userEvent.type(screen.getByTestId("template-output-text"), "drag{Enter}");
    expect(screen.getAllByTestId("template-output-chip")).toHaveLength(1);

    await userEvent.click(screen.getByRole("button", { name: "Remove output drag" }));
    expect(screen.queryByTestId("template-output-chip")).not.toBeInTheDocument();
  });

  it("pre-populates values in edit mode", async () => {
    renderModal({
      mode: "edit",
      initialValues: { name: "Aero Solver", type: "solver", inputs: ["velocity"], outputs: ["drag"] },
    });

    await waitFor(() => {
      expect((screen.getByTestId("template-name-input") as HTMLInputElement).value).toBe("Aero Solver");
      expect((screen.getByTestId("template-type-select") as HTMLSelectElement).value).toBe("solver");
      expect(screen.getAllByTestId("template-input-chip")).toHaveLength(1);
      expect(screen.getAllByTestId("template-output-chip")).toHaveLength(1);
    });
  });

  it("shows duplicate name error", async () => {
    renderModal({ existingNames: ["Aero Solver"] });
    await userEvent.type(screen.getByTestId("template-name-input"), "Aero Solver");

    expect(screen.getByTestId("duplicate-name-error")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add" })).toBeDisabled();
  });

  it("allows keeping the same name in edit mode", async () => {
    renderModal({
      mode: "edit",
      existingNames: ["Aero Solver"],
      initialValues: { name: "Aero Solver", type: "solver", inputs: [], outputs: [] },
    });

    await waitFor(() => {
      expect(screen.queryByTestId("duplicate-name-error")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
    });
  });
});
