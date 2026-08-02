// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ProcessModal from "./ProcessModal";
import { N2Element } from "mdo-n2";

const noop = () => {};

function makeElement(name: string, id: string): N2Element {
  return new N2Element(name, id, "explicit");
}

const aero = makeElement("Aerodynamics", "aero");
const structures = makeElement("Structures", "structures");
const propulsion = makeElement("Propulsion", "propulsion");

const elements = [aero, structures, propulsion];

function renderModal(props: Partial<React.ComponentProps<typeof ProcessModal>> = {}) {
  const defaultProps = {
    open: true,
    onClose: noop,
    onUpdate: noop,
    onDelete: noop,
    initialValues: { index: 0, steps: ["aero", "structures"], arrow: true },
    elements,
    ...props,
  };
  return render(<ProcessModal {...defaultProps} />);
}

describe("ProcessModal", () => {
  it("renders nothing when closed", () => {
    renderModal({ open: false });
    expect(screen.queryByText("Edit Process")).not.toBeInTheDocument();
  });

  it("renders edit title when open", () => {
    renderModal();
    expect(screen.getByText("Edit Process")).toBeInTheDocument();
  });

  it("shows all elements in step dropdowns", () => {
    renderModal();
    const select = screen.getByTestId("step-select-0") as HTMLSelectElement;
    const options = Array.from(select.options).map((o) => o.value).filter(Boolean);
    expect(options).toContain("aero");
    expect(options).toContain("structures");
    expect(options).toContain("propulsion");
  });

  it("can add a step via Add Step button", async () => {
    renderModal();
    expect(screen.queryByTestId("step-select-2")).not.toBeInTheDocument();

    await userEvent.click(screen.getByTestId("add-step-btn"));
    expect(screen.getByTestId("step-select-2")).toBeInTheDocument();
  });

  it("can remove a step", async () => {
    renderModal();
    await userEvent.click(screen.getByTestId("add-step-btn"));
    expect(screen.getByTestId("step-select-2")).toBeInTheDocument();

    await userEvent.click(screen.getByTestId("remove-step-2"));
    expect(screen.queryByTestId("step-select-2")).not.toBeInTheDocument();
  });

  it("cannot remove steps below minimum of 2", () => {
    renderModal();
    expect(screen.getByTestId("remove-step-0")).toBeDisabled();
    expect(screen.getByTestId("remove-step-1")).toBeDisabled();
  });

  it("pre-populates fields from initial values", async () => {
    renderModal({
      initialValues: { index: 2, steps: ["propulsion", "aero", "structures"], arrow: false },
    });

    await waitFor(() => {
      expect((screen.getByTestId("step-select-0") as HTMLSelectElement).value).toBe("propulsion");
      expect((screen.getByTestId("step-select-1") as HTMLSelectElement).value).toBe("aero");
      expect((screen.getByTestId("step-select-2") as HTMLSelectElement).value).toBe("structures");
      expect((screen.getByTestId("arrow-checkbox") as HTMLInputElement).checked).toBe(false);
    });
  });

  it("calls onUpdate with correct values", async () => {
    const onUpdate = vi.fn();
    renderModal({
      initialValues: { index: 1, steps: ["aero", "structures"], arrow: true },
      onUpdate,
    });

    await userEvent.selectOptions(screen.getByTestId("step-select-1"), "propulsion");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(onUpdate).toHaveBeenCalledWith(1, ["aero", "propulsion"], true);
  });

  it("submits on Enter", async () => {
    const onUpdate = vi.fn();
    renderModal({ onUpdate });

    await userEvent.click(screen.getByTestId("step-select-0"));
    await userEvent.keyboard("{Enter}");
    expect(onUpdate).toHaveBeenCalledWith(0, ["aero", "structures"], true);
  });

  it("calls onDelete when Delete button is clicked", async () => {
    const onDelete = vi.fn();
    const onClose = vi.fn();
    renderModal({
      initialValues: { index: 3, steps: ["aero", "structures"], arrow: true },
      onDelete,
      onClose,
    });

    await userEvent.click(screen.getByTestId("delete-process-btn"));
    expect(onDelete).toHaveBeenCalledWith(3);
    expect(onClose).toHaveBeenCalled();
  });

  it("calls onClose on backdrop click", async () => {
    const onClose = vi.fn();
    renderModal({ onClose });

    await userEvent.click(screen.getByTestId("process-modal-backdrop"));
    expect(onClose).toHaveBeenCalled();
  });

  it("calls onClose on Escape key", async () => {
    const onClose = vi.fn();
    renderModal({ onClose });

    await userEvent.click(screen.getByTestId("step-select-0"));
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalled();
  });
});
