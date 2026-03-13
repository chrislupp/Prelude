import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ConnectionModal from "./ConnectionModal";
import { N2Element } from "mdo-n2";

const noop = () => {};

function makeElement(name: string, id: string, inputs: string[], outputs: string[]): N2Element {
  const el = new N2Element(name, id, "explicit");
  inputs.forEach((i) => el.addInput(i));
  outputs.forEach((o) => el.addOutput(o));
  return el;
}

const aero = makeElement("Aerodynamics", "aero", ["velocity", "altitude"], ["drag", "lift"]);
const structures = makeElement("Structures", "structures", ["load", "pressure"], ["displacement", "stress"]);
const propulsion = makeElement("Propulsion", "propulsion", [], []);

const elements = [aero, structures, propulsion];

function renderModal(props: Partial<React.ComponentProps<typeof ConnectionModal>> = {}) {
  const defaultProps = { open: true, onClose: noop, onAdd: noop, elements, ...props };
  return render(<ConnectionModal {...defaultProps} />);
}

describe("ConnectionModal", () => {
  it("renders nothing when closed", () => {
    renderModal({ open: false });
    expect(screen.queryByText("Add Connection")).not.toBeInTheDocument();
  });

  it("renders add mode when open", () => {
    renderModal();
    expect(screen.getByText("Add Connection")).toBeInTheDocument();
    expect(screen.getByTestId("source-select")).toBeInTheDocument();
    expect(screen.getByTestId("target-select")).toBeInTheDocument();
    expect(screen.getByTestId("output-select")).toBeInTheDocument();
    expect(screen.getByTestId("input-select")).toBeInTheDocument();
  });

  it("renders edit mode title", () => {
    // Add a connection to aero so edit mode pre-population works
    aero.addConnection("structures", "drag", "load");
    renderModal({
      mode: "edit",
      initialValues: { sourceId: "aero", targetId: "structures", outputName: "drag", inputName: "load" },
    });
    expect(screen.getByText("Edit Connection")).toBeInTheDocument();
    aero.removeConnection("structures", "drag", "load");
  });

  it("shows all elements in source dropdown", () => {
    renderModal();
    const select = screen.getByTestId("source-select") as HTMLSelectElement;
    const options = Array.from(select.options).map((o) => o.value);
    expect(options).toContain("aero");
    expect(options).toContain("structures");
    expect(options).toContain("propulsion");
  });

  it("filters outputs based on selected source", async () => {
    renderModal();
    await userEvent.selectOptions(screen.getByTestId("source-select"), "aero");

    const outputSelect = screen.getByTestId("output-select") as HTMLSelectElement;
    const options = Array.from(outputSelect.options).map((o) => o.value).filter(Boolean);
    expect(options).toEqual(["drag", "lift"]);
  });

  it("excludes source from target dropdown (prevents self-connection)", async () => {
    renderModal();
    await userEvent.selectOptions(screen.getByTestId("source-select"), "aero");

    const targetSelect = screen.getByTestId("target-select") as HTMLSelectElement;
    const options = Array.from(targetSelect.options).map((o) => o.value).filter(Boolean);
    expect(options).not.toContain("aero");
    expect(options).toContain("structures");
  });

  it("filters inputs based on selected target", async () => {
    renderModal();
    await userEvent.selectOptions(screen.getByTestId("source-select"), "aero");
    await userEvent.selectOptions(screen.getByTestId("target-select"), "structures");

    const inputSelect = screen.getByTestId("input-select") as HTMLSelectElement;
    const options = Array.from(inputSelect.options).map((o) => o.value).filter(Boolean);
    expect(options).toEqual(["load", "pressure"]);
  });

  it("Add button is disabled until all fields are selected", async () => {
    renderModal();
    const addBtn = screen.getByRole("button", { name: "Add" });
    expect(addBtn).toBeDisabled();

    await userEvent.selectOptions(screen.getByTestId("source-select"), "aero");
    expect(addBtn).toBeDisabled();

    await userEvent.selectOptions(screen.getByTestId("output-select"), "drag");
    expect(addBtn).toBeDisabled();

    await userEvent.selectOptions(screen.getByTestId("target-select"), "structures");
    expect(addBtn).toBeDisabled();

    await userEvent.selectOptions(screen.getByTestId("input-select"), "load");
    expect(addBtn).toBeEnabled();
  });

  it("calls onAdd with correct values", async () => {
    const onAdd = vi.fn();
    renderModal({ onAdd });

    await userEvent.selectOptions(screen.getByTestId("source-select"), "aero");
    await userEvent.selectOptions(screen.getByTestId("output-select"), "drag");
    await userEvent.selectOptions(screen.getByTestId("target-select"), "structures");
    await userEvent.selectOptions(screen.getByTestId("input-select"), "load");
    await userEvent.click(screen.getByRole("button", { name: "Add" }));

    expect(onAdd).toHaveBeenCalledWith("aero", "structures", "drag", "load");
  });

  it("shows error for duplicate connection", async () => {
    aero.addConnection("structures", "drag", "load");
    const onAdd = vi.fn();
    renderModal({ onAdd });

    await userEvent.selectOptions(screen.getByTestId("source-select"), "aero");
    await userEvent.selectOptions(screen.getByTestId("output-select"), "drag");
    await userEvent.selectOptions(screen.getByTestId("target-select"), "structures");
    await userEvent.selectOptions(screen.getByTestId("input-select"), "load");
    await userEvent.click(screen.getByRole("button", { name: "Add" }));

    expect(screen.getByTestId("connection-error")).toBeInTheDocument();
    expect(onAdd).not.toHaveBeenCalled();
    aero.removeConnection("structures", "drag", "load");
  });

  it("shows no-outputs message for elements without outputs", async () => {
    renderModal();
    await userEvent.selectOptions(screen.getByTestId("source-select"), "propulsion");

    expect(screen.getByTestId("no-outputs-msg")).toBeInTheDocument();
  });

  it("shows no-inputs message for elements without inputs", async () => {
    renderModal();
    await userEvent.selectOptions(screen.getByTestId("source-select"), "aero");
    await userEvent.selectOptions(screen.getByTestId("target-select"), "propulsion");

    expect(screen.getByTestId("no-inputs-msg")).toBeInTheDocument();
  });

  it("calls onClose on backdrop click", async () => {
    const onClose = vi.fn();
    renderModal({ onClose });

    await userEvent.click(screen.getByTestId("connection-modal-backdrop"));
    expect(onClose).toHaveBeenCalled();
  });

  it("calls onClose on Escape key", async () => {
    const onClose = vi.fn();
    renderModal({ onClose });

    await userEvent.click(screen.getByTestId("source-select"));
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalled();
  });

  it("submits on Enter when valid", async () => {
    const onAdd = vi.fn();
    renderModal({ onAdd });

    await userEvent.selectOptions(screen.getByTestId("source-select"), "aero");
    await userEvent.selectOptions(screen.getByTestId("output-select"), "lift");
    await userEvent.selectOptions(screen.getByTestId("target-select"), "structures");
    await userEvent.selectOptions(screen.getByTestId("input-select"), "pressure");
    await userEvent.keyboard("{Enter}");

    expect(onAdd).toHaveBeenCalledWith("aero", "structures", "lift", "pressure");
  });

  it("pre-selects source via defaultSourceId", () => {
    renderModal({ defaultSourceId: "structures" });

    const sourceSelect = screen.getByTestId("source-select") as HTMLSelectElement;
    expect(sourceSelect.value).toBe("structures");
  });

  describe("edit mode", () => {
    it("shows Delete button only in edit mode", () => {
      aero.addConnection("structures", "drag", "load");
      renderModal({
        mode: "edit",
        initialValues: { sourceId: "aero", targetId: "structures", outputName: "drag", inputName: "load" },
        onDelete: noop,
      });
      expect(screen.getByTestId("delete-connection-btn")).toBeInTheDocument();
      aero.removeConnection("structures", "drag", "load");
    });

    it("does not show Delete button in add mode", () => {
      renderModal();
      expect(screen.queryByTestId("delete-connection-btn")).not.toBeInTheDocument();
    });

    it("calls onDelete when Delete button is clicked", async () => {
      aero.addConnection("structures", "drag", "load");
      const onDelete = vi.fn();
      const onClose = vi.fn();
      renderModal({
        mode: "edit",
        initialValues: { sourceId: "aero", targetId: "structures", outputName: "drag", inputName: "load" },
        onDelete,
        onClose,
      });

      await userEvent.click(screen.getByTestId("delete-connection-btn"));
      expect(onDelete).toHaveBeenCalledWith("aero", "structures", "drag", "load");
      expect(onClose).toHaveBeenCalled();
      aero.removeConnection("structures", "drag", "load");
    });

    it("pre-populates fields in edit mode", async () => {
      aero.addConnection("structures", "drag", "load");
      renderModal({
        mode: "edit",
        initialValues: { sourceId: "aero", targetId: "structures", outputName: "drag", inputName: "load" },
      });

      await waitFor(() => {
        expect((screen.getByTestId("source-select") as HTMLSelectElement).value).toBe("aero");
        expect((screen.getByTestId("target-select") as HTMLSelectElement).value).toBe("structures");
        expect((screen.getByTestId("output-select") as HTMLSelectElement).value).toBe("drag");
        expect((screen.getByTestId("input-select") as HTMLSelectElement).value).toBe("load");
      });
      aero.removeConnection("structures", "drag", "load");
    });

    it("calls onUpdate with old and new values", async () => {
      aero.addConnection("structures", "drag", "load");
      const onUpdate = vi.fn();
      renderModal({
        mode: "edit",
        initialValues: { sourceId: "aero", targetId: "structures", outputName: "drag", inputName: "load" },
        onUpdate,
      });

      // Change output
      await userEvent.selectOptions(screen.getByTestId("output-select"), "lift");
      await userEvent.click(screen.getByRole("button", { name: "Save" }));

      expect(onUpdate).toHaveBeenCalledWith(
        "aero", "structures", "drag", "load",
        "aero", "structures", "lift", "load",
      );
      aero.removeConnection("structures", "drag", "load");
    });
  });

  it("clears target when source changes to match current target", async () => {
    renderModal();
    await userEvent.selectOptions(screen.getByTestId("source-select"), "aero");
    await userEvent.selectOptions(screen.getByTestId("target-select"), "structures");

    // Now change source to structures — target should clear
    await userEvent.selectOptions(screen.getByTestId("source-select"), "structures");

    const targetSelect = screen.getByTestId("target-select") as HTMLSelectElement;
    expect(targetSelect.value).toBe("");
  });
});
