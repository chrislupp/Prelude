import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AddElementModal from "./AddElementModal";

const noop = () => {};

function renderModal(props: Partial<React.ComponentProps<typeof AddElementModal>> = {}) {
  const defaultProps = { open: true, onClose: noop, onSubmit: noop, ...props };
  return render(<AddElementModal {...defaultProps} />);
}

describe("AddElementModal", () => {
  it("renders nothing when closed", () => {
    renderModal({ open: false });
    expect(screen.queryByText("Add Element")).not.toBeInTheDocument();
  });

  it("renders the modal when open", () => {
    renderModal();
    expect(screen.getByText("Add Element")).toBeInTheDocument();
    expect(screen.getByTestId("element-type-select")).toBeInTheDocument();
    expect(screen.getByTestId("element-name-input")).toBeInTheDocument();
    expect(screen.getByTestId("element-id-input")).toBeInTheDocument();
  });

  it("has all element type options", () => {
    renderModal();
    const select = screen.getByTestId("element-type-select") as HTMLSelectElement;
    const options = Array.from(select.options).map((o) => o.value);
    expect(options).toEqual(["explicit", "implicit", "solver", "driver", "datablock", "group", "partition"]);
  });

  it("defaults to explicit type", () => {
    renderModal();
    const select = screen.getByTestId("element-type-select") as HTMLSelectElement;
    expect(select.value).toBe("explicit");
  });

  it("auto-populates ID from name", async () => {
    renderModal();
    const nameInput = screen.getByTestId("element-name-input");
    await userEvent.type(nameInput, "My Component");
    const idInput = screen.getByTestId("element-id-input") as HTMLInputElement;
    expect(idInput.value).toBe("my_component");
  });

  it("stops auto-populating ID once manually edited", async () => {
    renderModal();
    const nameInput = screen.getByTestId("element-name-input");
    const idInput = screen.getByTestId("element-id-input");

    await userEvent.type(nameInput, "First");
    expect((idInput as HTMLInputElement).value).toBe("first");

    await userEvent.clear(idInput);
    await userEvent.type(idInput, "custom_id");

    await userEvent.clear(nameInput);
    await userEvent.type(nameInput, "Second");
    expect((idInput as HTMLInputElement).value).toBe("custom_id");
  });

  it("Add button is disabled when name or id is empty", () => {
    renderModal();
    const addBtn = screen.getByRole("button", { name: "Add" });
    expect(addBtn).toBeDisabled();
  });

  it("Add button is enabled when name and id are filled", async () => {
    renderModal();
    await userEvent.type(screen.getByTestId("element-name-input"), "Aero");
    const addBtn = screen.getByRole("button", { name: "Add" });
    expect(addBtn).toBeEnabled();
  });

  it("calls onSubmit with correct values on Add click", async () => {
    const onSubmit = vi.fn();
    renderModal({ onSubmit });

    await userEvent.selectOptions(screen.getByTestId("element-type-select"), "solver");
    await userEvent.type(screen.getByTestId("element-name-input"), "Newton");
    await userEvent.click(screen.getByRole("button", { name: "Add" }));

    expect(onSubmit).toHaveBeenCalledWith("Newton", "newton", "solver");
  });

  it("calls onClose on Cancel click", async () => {
    const onClose = vi.fn();
    renderModal({ onClose });

    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("calls onClose on backdrop click", async () => {
    const onClose = vi.fn();
    renderModal({ onClose });

    await userEvent.click(screen.getByTestId("add-element-backdrop"));
    expect(onClose).toHaveBeenCalled();
  });

  it("calls onClose on Escape key", async () => {
    const onClose = vi.fn();
    renderModal({ onClose });

    // Click into the modal so focus is inside it
    await userEvent.click(screen.getByTestId("element-name-input"));
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalled();
  });

  it("submits on Enter when valid", async () => {
    const onSubmit = vi.fn();
    renderModal({ onSubmit });

    await userEvent.type(screen.getByTestId("element-name-input"), "Structures");
    await userEvent.keyboard("{Enter}");

    expect(onSubmit).toHaveBeenCalledWith("Structures", "structures", "explicit");
  });

  describe("duplicate ID validation", () => {
    it("auto-generates a unique ID by appending a number when slug conflicts", async () => {
      renderModal({ existingIds: ["aero", "structures"] });

      await userEvent.type(screen.getByTestId("element-name-input"), "Aero");
      const idInput = screen.getByTestId("element-id-input") as HTMLInputElement;
      expect(idInput.value).toBe("aero_2");
      expect(screen.queryByTestId("duplicate-id-error")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Add" })).toBeEnabled();
    });

    it("skips already-taken suffixes when auto-generating", async () => {
      renderModal({ existingIds: ["aero", "aero_2", "aero_3"] });

      await userEvent.type(screen.getByTestId("element-name-input"), "Aero");
      const idInput = screen.getByTestId("element-id-input") as HTMLInputElement;
      expect(idInput.value).toBe("aero_4");
    });

    it("does not append a number when slug is unique", async () => {
      renderModal({ existingIds: ["aero", "structures"] });

      await userEvent.type(screen.getByTestId("element-name-input"), "Propulsion");
      const idInput = screen.getByTestId("element-id-input") as HTMLInputElement;
      expect(idInput.value).toBe("propulsion");
      expect(screen.queryByTestId("duplicate-id-error")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Add" })).toBeEnabled();
    });

    it("shows error when user manually types a duplicate ID", async () => {
      renderModal({ existingIds: ["aero", "structures"] });

      await userEvent.type(screen.getByTestId("element-name-input"), "Something");
      const idInput = screen.getByTestId("element-id-input");
      await userEvent.clear(idInput);
      await userEvent.type(idInput, "aero");

      expect(screen.getByTestId("duplicate-id-error")).toHaveTextContent(
        'An element with ID "aero" already exists',
      );
      expect(screen.getByRole("button", { name: "Add" })).toBeDisabled();
    });

    it("allows keeping the same ID in edit mode", async () => {
      renderModal({
        existingIds: ["aero", "structures"],
        mode: "edit",
        initialValues: { name: "Aerodynamics", id: "aero", type: "explicit" },
      });

      // ID is pre-filled as "aero" which exists, but it's the element's own ID
      await waitFor(() => {
        expect(screen.queryByTestId("duplicate-id-error")).not.toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
      });
    });

    it("shows error in edit mode when changing to another existing ID", async () => {
      renderModal({
        existingIds: ["aero", "structures"],
        mode: "edit",
        initialValues: { name: "Aerodynamics", id: "aero", type: "explicit" },
      });

      const idInput = screen.getByTestId("element-id-input");
      await userEvent.clear(idInput);
      await userEvent.type(idInput, "structures");

      expect(screen.getByTestId("duplicate-id-error")).toHaveTextContent(
        'An element with ID "structures" already exists',
      );
      expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    });

    it("does not submit via Enter when ID is manually set to a duplicate", async () => {
      const onSubmit = vi.fn();
      renderModal({ onSubmit, existingIds: ["aero"] });

      await userEvent.type(screen.getByTestId("element-name-input"), "Something");
      const idInput = screen.getByTestId("element-id-input");
      await userEvent.clear(idInput);
      await userEvent.type(idInput, "aero");
      await userEvent.keyboard("{Enter}");

      expect(onSubmit).not.toHaveBeenCalled();
    });
  });
});
