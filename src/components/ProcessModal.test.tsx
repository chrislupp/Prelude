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
  const defaultProps = { open: true, onClose: noop, onAdd: noop, elements, ...props };
  return render(<ProcessModal {...defaultProps} />);
}

describe("ProcessModal", () => {
  it("renders nothing when closed", () => {
    renderModal({ open: false });
    expect(screen.queryByText("Add Process")).not.toBeInTheDocument();
  });

  it("renders add mode when open", () => {
    renderModal();
    expect(screen.getByText("Add Process")).toBeInTheDocument();
    expect(screen.getByTestId("step-select-0")).toBeInTheDocument();
    expect(screen.getByTestId("step-select-1")).toBeInTheDocument();
  });

  it("renders edit mode title", () => {
    renderModal({
      mode: "edit",
      initialValues: { index: 0, steps: ["aero", "structures"], arrow: true },
    });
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
    // Add a third step first
    await userEvent.click(screen.getByTestId("add-step-btn"));
    expect(screen.getByTestId("step-select-2")).toBeInTheDocument();

    await userEvent.click(screen.getByTestId("remove-step-2"));
    expect(screen.queryByTestId("step-select-2")).not.toBeInTheDocument();
  });

  it("cannot remove steps below minimum of 2", () => {
    renderModal();
    const removeBtn0 = screen.getByTestId("remove-step-0");
    const removeBtn1 = screen.getByTestId("remove-step-1");
    expect(removeBtn0).toBeDisabled();
    expect(removeBtn1).toBeDisabled();
  });

  it("Add button is disabled until all steps are selected", async () => {
    renderModal();
    const addBtn = screen.getByRole("button", { name: "Add" });
    expect(addBtn).toBeDisabled();

    await userEvent.selectOptions(screen.getByTestId("step-select-0"), "aero");
    expect(addBtn).toBeDisabled();

    await userEvent.selectOptions(screen.getByTestId("step-select-1"), "structures");
    expect(addBtn).toBeEnabled();
  });

  it("calls onAdd with correct values", async () => {
    const onAdd = vi.fn();
    renderModal({ onAdd });

    await userEvent.selectOptions(screen.getByTestId("step-select-0"), "aero");
    await userEvent.selectOptions(screen.getByTestId("step-select-1"), "structures");
    await userEvent.click(screen.getByRole("button", { name: "Add" }));

    expect(onAdd).toHaveBeenCalledWith(["aero", "structures"], true);
  });

  it("arrow checkbox toggles", async () => {
    const onAdd = vi.fn();
    renderModal({ onAdd });

    const checkbox = screen.getByTestId("arrow-checkbox") as HTMLInputElement;
    expect(checkbox.checked).toBe(true);

    await userEvent.click(checkbox);
    expect(checkbox.checked).toBe(false);

    await userEvent.selectOptions(screen.getByTestId("step-select-0"), "aero");
    await userEvent.selectOptions(screen.getByTestId("step-select-1"), "structures");
    await userEvent.click(screen.getByRole("button", { name: "Add" }));

    expect(onAdd).toHaveBeenCalledWith(["aero", "structures"], false);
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

  it("submits on Enter when valid", async () => {
    const onAdd = vi.fn();
    renderModal({ onAdd });

    await userEvent.selectOptions(screen.getByTestId("step-select-0"), "aero");
    await userEvent.selectOptions(screen.getByTestId("step-select-1"), "structures");
    await userEvent.keyboard("{Enter}");

    expect(onAdd).toHaveBeenCalledWith(["aero", "structures"], true);
  });

  describe("edit mode", () => {
    it("shows Delete button only in edit mode", () => {
      renderModal({
        mode: "edit",
        initialValues: { index: 0, steps: ["aero", "structures"], arrow: true },
        onDelete: noop,
      });
      expect(screen.getByTestId("delete-process-btn")).toBeInTheDocument();
    });

    it("does not show Delete button in add mode", () => {
      renderModal();
      expect(screen.queryByTestId("delete-process-btn")).not.toBeInTheDocument();
    });

    it("pre-populates fields in edit mode", async () => {
      renderModal({
        mode: "edit",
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
        mode: "edit",
        initialValues: { index: 1, steps: ["aero", "structures"], arrow: true },
        onUpdate,
      });

      await userEvent.selectOptions(screen.getByTestId("step-select-1"), "propulsion");
      await userEvent.click(screen.getByRole("button", { name: "Save" }));

      expect(onUpdate).toHaveBeenCalledWith(1, ["aero", "propulsion"], true);
    });

    it("calls onDelete when Delete button is clicked", async () => {
      const onDelete = vi.fn();
      const onClose = vi.fn();
      renderModal({
        mode: "edit",
        initialValues: { index: 3, steps: ["aero", "structures"], arrow: true },
        onDelete,
        onClose,
      });

      await userEvent.click(screen.getByTestId("delete-process-btn"));
      expect(onDelete).toHaveBeenCalledWith(3);
      expect(onClose).toHaveBeenCalled();
    });
  });
});
