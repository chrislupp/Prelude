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
import { screen, waitFor, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { N2Template, N2Data, N2Element } from "mdo-n2";
import AddElementModal from "./AddElementModal";
import { setTemplateMetadata } from "../utils/templateMetadata";
import { resetInputKind } from "../utils/inputKind";
import { installTabFocus } from "../utils/tabFocus";
import { createElementDraft } from "../application/elementDraft";
import type { ElementValues } from "./AddElementModal";
import { renderDraft } from "./editorDraftTestHarness";

const noop = () => {};

interface FixtureProps {
  open?: boolean; onClose?: () => void;
  /** In edit mode `version` follows, "" meaning the type's default. */
  onSubmit?: (name: string, id: string, type: string, inputs: string[], outputs: string[], templateId?: string, parentId?: string | null, version?: string) => void;
  mode?: "add" | "edit"; initialValues?: ElementValues; existingIds?: string[]; templates?: N2Template[];
  onUnlink?: (id: string) => void; containers?: { id: string; name: string }[]; defaultParentId?: string;
  memberEditing?: { members: { id: string; name: string }[]; addable: { id: string; name: string }[]; onAdd: (id: string) => void; onRemove: (id: string) => void };
  onDirtyChange?: (dirty: boolean) => void;
}
function renderModal(props: FixtureProps = {}) {
  const model = new N2Data();
  const initial = props.initialValues;
  const self = initial ? new N2Element(initial.name, initial.id, initial.type) : null;
  if (self && initial) { self.inputs = [...initial.inputs ?? []]; self.outputs = [...initial.outputs ?? []]; self.templateId = initial.templateId; if (initial.version) (self as N2Element & { version?: string }).version = initial.version; model.disciplines.push(self); }
  for (const id of props.existingIds ?? []) if (id !== self?.id) model.disciplines.push(new N2Element(id, id, "explicit"));
  for (const c of props.containers ?? []) if (c.id !== self?.id) model.disciplines.push(new N2Element(c.name, c.id, "group"));
  if (props.memberEditing && self) {
    self.children = props.memberEditing.members.map(m => new N2Element(m.name, m.id, "explicit"));
    model.disciplines.push(...props.memberEditing.addable.map(m => new N2Element(m.name, m.id, "explicit")));
  }
  model.templates = props.templates ?? [];
  return renderDraft(model, deps => {
    const submit = props.onSubmit ?? noop;
    const controller = createElementDraft({ ...deps,
      addElement: (name, id, type, index, inputs = [], outputs = [], template, parent) => { deps.addElement(name, id, type, index, inputs, outputs, template, parent); submit(name, id, type, inputs, outputs, undefined, parent ?? null); },
      updateElementById: (target, name, id, type, inputs = [], outputs = [], parent, version) => { const templateId = deps.getCurrentModel()?.findElement(target)?.templateId; deps.updateElementById(target, name, id, type, inputs, outputs, parent, version); submit(name, id, type, inputs, outputs, templateId, parent, version); },
      unlinkElement: id => { deps.unlinkElement(id); props.onUnlink?.(id); },
      moveElement: (id, parent) => { deps.moveElement(id, parent); if (parent === self?.id) props.memberEditing?.onAdd(id); else props.memberEditing?.onRemove(id); },
    });
    if (props.open !== false) controller.begin(props.mode === "edit" && self ? { elementId: self.id } : { parentId: props.defaultParentId });
    return <AddElementModal controller={controller} onClose={props.onClose ?? noop} templates={props.templates} onDirtyChange={props.onDirtyChange} />;
  });
}

describe("AddElementModal", () => {
  it("tabs through fields and Add before variable buttons, in both directions", async () => {
    const onSubmit = vi.fn();
    renderModal({ onSubmit });
    await userEvent.type(screen.getByLabelText("Name"), "Wing");
    await userEvent.tab({ shift: true });
    expect(screen.getByLabelText("Type")).toHaveFocus();
    for (const label of ["Name", "ID", "Inputs"]) {
      await userEvent.tab();
      expect(screen.getByLabelText(label)).toHaveFocus();
    }
    await userEvent.keyboard("mass{Enter}drag{Tab}");
    expect(screen.getByLabelText("Outputs")).toHaveFocus();
    await userEvent.keyboard("lift{Tab}");
    const add = screen.getByRole("button", { name: "Add" });
    expect(add).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByRole("button", { name: "Add input" })).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByRole("button", { name: "Remove input mass" })).toHaveFocus();
    await userEvent.keyboard("{Shift>}{Tab}{Tab}{/Shift}");
    expect(add).toHaveFocus();
    await userEvent.tab({ shift: true });
    expect(screen.getByLabelText("Outputs")).toHaveFocus();
    await userEvent.tab({ shift: true });
    expect(screen.getByLabelText("Inputs")).toHaveFocus();
    await userEvent.keyboard("{Tab}{Tab}{Enter}");
    expect(onSubmit.mock.calls[0].slice(3, 5)).toEqual([["mass", "drag"], ["lift"]]);
  });

  it("moves one field per Tab on iPad and lets focus leave the inspector", async () => {
    renderModal({ mode: "edit", initialValues: { name: "Wing", id: "wing", type: "explicit" } });
    const after = document.body.appendChild(document.createElement("button"));
    const stop = installTabFocus();
    try {
      for (const el of document.querySelectorAll("input, button, select")) {
        el.getClientRects = () => [new DOMRect()] as unknown as DOMRectList;
      }
      await userEvent.click(screen.getByLabelText("Inputs"));
      await userEvent.tab();
      expect(screen.getByLabelText("Outputs")).toHaveFocus();
      await userEvent.tab();
      expect(screen.getByRole("button", { name: "Save" })).toHaveFocus();
      await userEvent.keyboard("{Tab}{Tab}{Tab}");
      expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
      await userEvent.tab();
      expect(after).toHaveFocus();
    } finally {
      stop();
      after.remove();
    }
  });

  it.each(["Cancel", "Close"])("respects Enter on %s with a valid draft", async (name) => {
    const onSubmit = vi.fn(), onClose = vi.fn();
    renderModal({ onSubmit, onClose });
    await userEvent.type(screen.getByLabelText("Name"), "Aero");
    screen.getByRole("button", { name }).focus();
    await userEvent.keyboard("{Enter}");
    expect(onSubmit).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("keeps ID and variable hints available to screen readers without visible captions", () => {
    renderModal();
    expect(screen.getByLabelText("ID")).toHaveAccessibleDescription(/suggested from the name/);
    expect(screen.getByLabelText("Inputs")).toHaveAccessibleDescription(/after each variable/);
    expect(screen.getByText(/ID is suggested/)).toHaveClass("sr-only");
    expect(screen.getByText(/after each variable/)).toHaveClass("sr-only");
  });

  it("blocks pending duplicates without losing other typed variables", async () => {
    const onSubmit = vi.fn();
    renderModal({ onSubmit });
    await userEvent.type(screen.getByLabelText("Name"), "Aero");
    await userEvent.type(screen.getByLabelText("Inputs"), "mass{Enter} mass ");
    await userEvent.type(screen.getByLabelText("Outputs"), " lift ");
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    const input = screen.getByLabelText("Inputs");
    expect(input).toBeInvalid();
    expect(input).toHaveFocus();
    expect(onSubmit).not.toHaveBeenCalled();
    await userEvent.clear(input);
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(onSubmit.mock.calls[0].slice(3, 5)).toEqual([["mass"], ["lift"]]);
  });

  it("tracks a pending edit and saves both fields without Return", async () => {
    const onSubmit = vi.fn(), onDirtyChange = vi.fn();
    renderModal({ mode: "edit", initialValues: { name: "Aero", id: "aero", type: "explicit" }, onSubmit, onDirtyChange });
    await waitFor(() => expect(screen.getByLabelText("Name")).toHaveFocus());
    await userEvent.type(screen.getByLabelText("Inputs"), "mass");
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
    await userEvent.type(screen.getByLabelText("Outputs"), "lift");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSubmit.mock.calls[0].slice(3, 5)).toEqual([["mass"], ["lift"]]);
  });

  it("renders nothing when closed", () => {
    renderModal({ open: false });
    expect(screen.queryByText("Add Custom Element")).not.toBeInTheDocument();
  });

  it("renders the modal when open", () => {
    renderModal();
    expect(screen.getByText("Add Custom Element")).toBeInTheDocument();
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

  it("explains missing fields on submit and focuses the first one", async () => {
    const onSubmit = vi.fn();
    renderModal({ onSubmit });
    const addBtn = screen.getByRole("button", { name: "Add" });
    const name = screen.getByLabelText("Name");
    expect(name).toBeRequired();
    expect(name).not.toHaveAttribute("aria-invalid");
    await userEvent.click(addBtn);
    expect(name).toHaveFocus();
    expect(name).toHaveAccessibleDescription("Enter an element name");
    expect(screen.getByRole("status")).toHaveTextContent("Check 2 fields");
    await userEvent.type(name, "Δ{Enter}");
    const id = screen.getByLabelText("ID");
    expect(id).toHaveFocus();
    expect(id).toBeInvalid();
    expect(screen.getByRole("status")).toHaveTextContent("unique ID");
    expect(onSubmit).not.toHaveBeenCalled();
    await userEvent.type(id, "delta{Enter}");
    expect(onSubmit).toHaveBeenCalledOnce();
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

    expect(onSubmit).toHaveBeenCalledWith("Newton", "newton", "solver", [], [], undefined, null);
  });

  it("calls onClose on Cancel click", async () => {
    const onClose = vi.fn();
    renderModal({ onClose });

    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalled();
  });

  // Docked beside the canvas rather than over it: nothing behind it is
  // blocked, and a click elsewhere does not throw the edits away.
  it("is a docked panel that a click outside leaves open", async () => {
    const onClose = vi.fn();
    renderModal({ onClose });
    const panel = screen.getByTestId("element-inspector");
    expect(panel).toHaveAttribute("aria-modal", "false");
    await userEvent.click(document.body);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("closes from its header's Close button", async () => {
    const onClose = vi.fn();
    renderModal({ onClose });
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("reports unsaved edits, and only once something changed", async () => {
    const onDirtyChange = vi.fn();
    renderModal({ mode: "edit", initialValues: { name: "Aero", id: "aero", type: "explicit" }, onDirtyChange });
    expect(onDirtyChange).not.toHaveBeenLastCalledWith(true);
    await userEvent.type(screen.getByDisplayValue("Aero"), "x");
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
  });

  describe("where the type comes from", () => {
    const aero = new N2Template("t1", "Aero", "explicit");
    setTemplateMetadata(aero, { origin: "github.com/org/aero", authors: ["Ada Lovelace", "Alan Turing"], license: "Apache-2.0" });

    it("shows a linked element's authors and license from its type, read-only", () => {
      renderModal({ mode: "edit", initialValues: { name: "Wing", id: "wing", type: "explicit", templateId: "t1" }, templates: [aero] });
      expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Ada Lovelace", "Alan Turing"]);
      expect(screen.getByText("Authors")).toBeInTheDocument();
      expect(screen.getByTestId("element-license")).toHaveTextContent("Apache-2.0");
      expect(screen.queryByRole("textbox", { name: /author|license/i })).toBeNull();
    });

    it("shows only what the type records", () => {
      const bare = new N2Template("t2", "Bare", "explicit");
      setTemplateMetadata(bare, { authors: ["Ada Lovelace"] });
      renderModal({ mode: "edit", initialValues: { name: "Wing", id: "wing", type: "explicit", templateId: "t2" }, templates: [bare] });
      expect(screen.getByText("Author")).toBeInTheDocument();
      expect(screen.queryByTestId("element-origin")).toBeNull();
      expect(screen.queryByTestId("element-license")).toBeNull();
    });

    it("shows a linked element's origin from its type, read-only", () => {
      renderModal({ mode: "edit", initialValues: { name: "Wing", id: "wing", type: "explicit", templateId: "t1" }, templates: [aero] });
      expect(screen.getByTestId("element-origin")).toHaveTextContent("github.com/org/aero");
      expect(screen.queryByRole("textbox", { name: /origin/i })).toBeNull();
    });

    it("shows none for an element that follows no type", () => {
      renderModal({ mode: "edit", initialValues: { name: "Wing", id: "wing", type: "explicit" }, templates: [aero] });
      expect(screen.queryByTestId("element-origin")).toBeNull();
    });

    it("drops it once the element is unlinked from its type", async () => {
      renderModal({
        mode: "edit",
        initialValues: { name: "Wing", id: "wing", type: "explicit", templateId: "t1" },
        templates: [aero],
        onUnlink: noop,
      });
      await userEvent.click(screen.getByTestId("unlink-btn"));
      expect(screen.queryByTestId("element-origin")).toBeNull();
    });
  });

  describe("version", () => {
    const linked = (versions: string[], defaultVersion = "") => {
      const t = new N2Template("t1", "SNOPT", "driver");
      setTemplateMetadata(t, { versions, defaultVersion });
      return t;
    };
    const editLinked = (template: N2Template, props: Partial<FixtureProps> = {}, version?: string) =>
      renderModal({
        mode: "edit",
        initialValues: { name: "Opt", id: "opt", type: "driver", templateId: "t1", version },
        templates: [template],
        ...props,
      });

    it("tabs through the linked version and skips disabled Type and read-only variables", async () => {
      editLinked(linked(["7.6", "7.7"]));
      await userEvent.click(screen.getByLabelText("Name"));
      await userEvent.tab({ shift: true });
      expect(screen.getByRole("button", { name: "Unlink" })).toHaveFocus();
      await userEvent.keyboard("{Tab}{Tab}{Tab}");
      expect(screen.getByLabelText("Version")).toHaveFocus();
      await userEvent.tab();
      expect(screen.getByRole("button", { name: "Save" })).toHaveFocus();
    });

    it("offers the type's versions, led by its default", () => {
      editLinked(linked(["7.6", "7.7"], "7.6"));
      const select = screen.getByLabelText("Version");
      expect(select).toHaveValue("");
      expect([...select.querySelectorAll("option")].map((o) => o.textContent)).toEqual(["Type default (7.6)", "7.6", "7.7"]);
    });

    it("names the latest as the default when the type sets none", () => {
      editLinked(linked(["7.6", "7.7"]));
      expect(screen.getByRole("option", { name: "Type default (7.7)" })).toBeInTheDocument();
    });

    it("shows the version the element chose, and submits a new choice", async () => {
      const onSubmit = vi.fn();
      editLinked(linked(["7.6", "7.7"]), { onSubmit }, "7.6");
      expect(screen.getByLabelText("Version")).toHaveValue("7.6");

      await userEvent.selectOptions(screen.getByLabelText("Version"), "7.7");
      await userEvent.click(screen.getByRole("button", { name: "Save" }));
      expect(onSubmit).toHaveBeenCalledWith("Opt", "opt", "driver", [], [], "t1", null, "7.7");
    });

    it("says the version is unspecified when the type lists none", () => {
      editLinked(linked([]));
      expect(screen.getByTestId("element-version-unspecified")).toHaveTextContent("Unspecified");
      expect(screen.queryByTestId("element-version-select")).toBeNull();
    });

    it("has no version for an element that follows no type", () => {
      renderModal({ mode: "edit", initialValues: { name: "Opt", id: "opt", type: "driver" } });
      expect(screen.queryByText("Version")).toBeNull();
    });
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

    expect(onSubmit).toHaveBeenCalledWith("Structures", "structures", "explicit", [], [], undefined, null);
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

      await userEvent.tab();
      expect(screen.getByTestId("duplicate-id-error")).toHaveTextContent(
        'An element with ID "aero" already exists',
      );
      await userEvent.click(screen.getByRole("button", { name: "Add" }));
      expect(idInput).toHaveFocus();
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
      // A single synchronous change event: keystroke/clipboard simulation
      // flakes under full-suite load, and the duplicate check only cares
      // about the resulting value
      fireEvent.change(idInput, { target: { value: "structures" } });

      fireEvent.blur(idInput);
      expect(await screen.findByTestId("duplicate-id-error")).toHaveTextContent(
        'An element with ID "structures" already exists',
      );
      await userEvent.click(screen.getByRole("button", { name: "Save" }));
      expect(idInput).toHaveFocus();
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

  describe("inputs/outputs editing", () => {
    it("shows I/O sections for supported types", () => {
      renderModal();
      // Default type is "explicit" which supports I/O
      expect(screen.getByTestId("inputs-section")).toBeInTheDocument();
      expect(screen.getByTestId("outputs-section")).toBeInTheDocument();
    });

    it("hides I/O sections for group type", async () => {
      renderModal();
      await userEvent.selectOptions(screen.getByTestId("element-type-select"), "group");
      expect(screen.queryByTestId("inputs-section")).not.toBeInTheDocument();
      expect(screen.queryByTestId("outputs-section")).not.toBeInTheDocument();
    });

    it("hides I/O sections for partition type", async () => {
      renderModal();
      await userEvent.selectOptions(screen.getByTestId("element-type-select"), "partition");
      expect(screen.queryByTestId("inputs-section")).not.toBeInTheDocument();
      expect(screen.queryByTestId("outputs-section")).not.toBeInTheDocument();
    });

    it("adds input chips via + button", async () => {
      renderModal();
      await userEvent.type(screen.getByTestId("element-name-input"), "Test");
      const chipInput = screen.getByTestId("input-text");
      await userEvent.type(chipInput, "velocity");
      await userEvent.click(screen.getByTestId("add-input-btn"));

      expect(screen.getByText("velocity")).toBeInTheDocument();
      expect(screen.getAllByTestId("input-chip")).toHaveLength(1);
      expect((chipInput as HTMLInputElement).value).toBe("");
    });

    it("adds output chips via + button", async () => {
      renderModal();
      await userEvent.type(screen.getByTestId("element-name-input"), "Test");
      const chipInput = screen.getByTestId("output-text");
      await userEvent.type(chipInput, "drag");
      await userEvent.click(screen.getByTestId("add-output-btn"));

      expect(screen.getByText("drag")).toBeInTheDocument();
      expect(screen.getAllByTestId("output-chip")).toHaveLength(1);
      expect((chipInput as HTMLInputElement).value).toBe("");
    });

    it.each(["input", "output"])("keeps the %s field and add button above new chips", async (side) => {
      renderModal();
      const field = screen.getByTestId(`${side}-text`);
      const add = screen.getByTestId(`add-${side}-btn`);
      await userEvent.type(field, "lift{Enter}drag{Enter}");

      expect(field).toHaveFocus();
      const chips = screen.getAllByTestId(`${side}-chip`);
      expect(chips).toHaveLength(2);
      for (const chip of chips) {
        expect(field).toAppearBefore(chip);
        expect(add).toAppearBefore(chip);
      }
    });

    it("adds input chips via Enter key", async () => {
      renderModal();
      await userEvent.type(screen.getByTestId("element-name-input"), "Test");
      const chipInput = screen.getByTestId("input-text");
      await userEvent.type(chipInput, "pressure{Enter}");

      expect(screen.getByText("pressure")).toBeInTheDocument();
      expect(screen.getAllByTestId("input-chip")).toHaveLength(1);
    });

    it("rejects duplicate inputs", async () => {
      renderModal();
      await userEvent.type(screen.getByTestId("element-name-input"), "Test");
      const chipInput = screen.getByTestId("input-text");
      await userEvent.type(chipInput, "velocity{Enter}");
      await userEvent.type(chipInput, "velocity{Enter}");

      expect(screen.getAllByTestId("input-chip")).toHaveLength(1);
    });

    it("rejects empty inputs", async () => {
      renderModal();
      await userEvent.type(screen.getByTestId("element-name-input"), "Test");
      const chipInput = screen.getByTestId("input-text");
      await userEvent.type(chipInput, "   {Enter}");
      expect(chipInput).toHaveAccessibleDescription(/Enter an input name or clear/);
      expect(chipInput).toBeInvalid();
      await userEvent.clear(chipInput);
      expect(chipInput).toBeValid();

      expect(screen.queryByTestId("input-chip")).not.toBeInTheDocument();
    });

    it("removes input chips", async () => {
      renderModal();
      await userEvent.type(screen.getByTestId("element-name-input"), "Test");
      const chipInput = screen.getByTestId("input-text");
      await userEvent.type(chipInput, "velocity{Enter}");
      await userEvent.type(chipInput, "pressure{Enter}");

      expect(screen.getAllByTestId("input-chip")).toHaveLength(2);

      await userEvent.click(screen.getByRole("button", { name: "Remove input velocity" }));
      expect(screen.getAllByTestId("input-chip")).toHaveLength(1);
      expect(screen.queryByText("velocity")).not.toBeInTheDocument();
    });

    it("removes output chips", async () => {
      renderModal();
      await userEvent.type(screen.getByTestId("element-name-input"), "Test");
      const chipInput = screen.getByTestId("output-text");
      await userEvent.type(chipInput, "lift{Enter}");

      await userEvent.click(screen.getByRole("button", { name: "Remove output lift" }));
      expect(screen.queryByTestId("output-chip")).not.toBeInTheDocument();
    });

    it("submits with inputs and outputs", async () => {
      const onSubmit = vi.fn();
      renderModal({ onSubmit });

      await userEvent.type(screen.getByTestId("element-name-input"), "Aero");
      await userEvent.type(screen.getByTestId("input-text"), "velocity{Enter}");
      await userEvent.type(screen.getByTestId("input-text"), "altitude{Enter}");
      await userEvent.type(screen.getByTestId("output-text"), "drag{Enter}");

      await userEvent.click(screen.getByRole("button", { name: "Add" }));

      expect(onSubmit).toHaveBeenCalledWith("Aero", "aero", "explicit", ["velocity", "altitude"], ["drag"], undefined, null);
    });

    it("submits empty I/O arrays for unsupported types", async () => {
      const onSubmit = vi.fn();
      renderModal({ onSubmit });

      await userEvent.type(screen.getByTestId("element-name-input"), "MyGroup");
      // Add some I/O while type supports it
      await userEvent.type(screen.getByTestId("input-text"), "velocity{Enter}");

      // Switch to group (unsupported)
      await userEvent.selectOptions(screen.getByTestId("element-type-select"), "group");

      await userEvent.click(screen.getByRole("button", { name: "Add" }));

      expect(onSubmit).toHaveBeenCalledWith("MyGroup", "mygroup", "group", [], [], undefined, null);
    });

    it("pre-populates I/O in edit mode", async () => {
      renderModal({
        mode: "edit",
        initialValues: {
          name: "Aero",
          id: "aero",
          type: "explicit",
          inputs: ["velocity", "altitude"],
          outputs: ["drag", "lift"],
        },
      });

      await waitFor(() => {
        expect(screen.getAllByTestId("input-chip")).toHaveLength(2);
        expect(screen.getAllByTestId("output-chip")).toHaveLength(2);
      });
      expect(screen.getByText("velocity")).toBeInTheDocument();
      expect(screen.getByText("altitude")).toBeInTheDocument();
      expect(screen.getByText("drag")).toBeInTheDocument();
      expect(screen.getByText("lift")).toBeInTheDocument();
    });

    it("Enter in input text field does not submit the form", async () => {
      const onSubmit = vi.fn();
      renderModal({ onSubmit });

      await userEvent.type(screen.getByTestId("element-name-input"), "Aero");
      await userEvent.type(screen.getByTestId("input-text"), "velocity{Enter}");

      // The chip should be added but the form should not be submitted
      expect(screen.getByText("velocity")).toBeInTheDocument();
      expect(onSubmit).not.toHaveBeenCalled();
    });

    it("Enter in output text field does not submit the form", async () => {
      const onSubmit = vi.fn();
      renderModal({ onSubmit });

      await userEvent.type(screen.getByTestId("element-name-input"), "Aero");
      await userEvent.type(screen.getByTestId("output-text"), "drag{Enter}");

      expect(screen.getByText("drag")).toBeInTheDocument();
      expect(onSubmit).not.toHaveBeenCalled();
    });
  });

  // Adding from a type no longer routes through this form: the add menu places
  // the element outright. What remains here is the edit-mode view of an element
  // that is already linked.
  describe("template integration", () => {
    const templates = [
      { id: "t1", name: "Aero Solver", type: "solver", inputs: ["velocity", "altitude"], outputs: ["drag", "lift"] },
      { id: "t2", name: "Aero Discipline", type: "explicit", inputs: ["mach"], outputs: ["cl"] },
    ] as any[];

    it("offers no template picker when adding, even with types available", () => {
      renderModal({ templates });
      expect(screen.queryByTestId("template-select")).not.toBeInTheDocument();
      // The type selector is not displaced by one either.
      expect(screen.getByTestId("element-type-select")).toBeInTheDocument();
    });

    it("adds an unlinked element, whatever types exist", async () => {
      const onSubmit = vi.fn();
      renderModal({ onSubmit, templates });

      await userEvent.type(screen.getByTestId("element-name-input"), "Instance 1");
      await userEvent.click(screen.getByRole("button", { name: "Add" }));

      expect(onSubmit).toHaveBeenCalledWith(
        "Instance 1", "instance_1", "explicit", [], [], undefined, null,
      );
    });

    it("keeps a linked element on its type across an edit", async () => {
      const onSubmit = vi.fn();
      renderModal({
        onSubmit,
        mode: "edit",
        initialValues: { name: "Instance", id: "inst", type: "solver", inputs: ["velocity"], outputs: ["drag"], templateId: "t1" },
        templates,
      });

      await userEvent.clear(screen.getByTestId("element-name-input"));
      await userEvent.type(screen.getByTestId("element-name-input"), "Renamed");
      await userEvent.click(screen.getByRole("button", { name: "Save" }));

      expect(onSubmit).toHaveBeenCalledWith(
        "Renamed", "inst", "solver", ["velocity"], ["drag"], "t1", null, "",
      );
    });

    it("shows a linked element's I/O as read-only chips", () => {
      renderModal({
        mode: "edit",
        initialValues: { name: "Instance", id: "inst", type: "solver", inputs: ["velocity"], outputs: ["drag"], templateId: "t1" },
        templates,
      });

      expect(screen.getByTestId("input-chip")).toHaveTextContent("velocity");
      expect(screen.queryByTestId("input-text")).not.toBeInTheDocument();
      expect(screen.queryByTestId("add-input-btn")).not.toBeInTheDocument();
    });

    it("shows linked template banner in edit mode", () => {
      renderModal({
        mode: "edit",
        initialValues: { name: "Instance", id: "inst", type: "solver", inputs: ["velocity"], outputs: ["drag"], templateId: "t1" },
        templates,
      });

      expect(screen.getByTestId("linked-template-banner")).toBeInTheDocument();
      expect(screen.getByText("Aero Solver")).toBeInTheDocument();
    });

    it("unlink button makes fields editable", async () => {
      const onUnlink = vi.fn();
      renderModal({
        mode: "edit",
        initialValues: { name: "Instance", id: "inst", type: "solver", inputs: ["velocity"], outputs: ["drag"], templateId: "t1" },
        templates,
        onUnlink,
      });

      await userEvent.click(screen.getByTestId("unlink-btn"));

      expect(onUnlink).toHaveBeenCalledWith("inst");
      await waitFor(() => {
        const typeSelect = screen.getByTestId("element-type-select") as HTMLSelectElement;
        expect(typeSelect.disabled).toBe(false);
      });
    });

    it("does not show linked banner for unlinked elements", () => {
      renderModal({
        mode: "edit",
        initialValues: { name: "Custom", id: "custom", type: "explicit" },
        templates,
      });

      expect(screen.queryByTestId("linked-template-banner")).not.toBeInTheDocument();
    });
  });

  it("keeps the insertion point’s parent without asking for it again", async () => {
    const onSubmit = vi.fn();
    renderModal({
      containers: [{ id: "grp", name: "Group 1" }],
      defaultParentId: "grp", onSubmit,
    });
    expect(screen.queryByLabelText("Place inside")).toBeNull();
    await userEvent.type(screen.getByLabelText("Name"), "Lift{Enter}");
    expect(onSubmit.mock.calls[0][6]).toBe("grp");
  });

  describe("member editing", () => {
    const groupValues = { name: "Group 1", id: "group_1", type: "group" };
    const memberEditing = {
      members: [
        { id: "aero", name: "Aerodynamics" },
        { id: "struct", name: "Structures" },
      ],
      addable: [{ id: "prop", name: "Propulsion" }],
      onAdd: noop,
      onRemove: noop,
    };

    it("shows member chips for the container's children", () => {
      renderModal({ mode: "edit", initialValues: groupValues, memberEditing });
      const chips = screen.getAllByTestId("member-chip");
      expect(chips.map((c) => c.textContent)).toEqual(["Aerodynamics", "Structures"]);
    });

    it("removing a member calls onRemove with its id", async () => {
      const onRemove = vi.fn();
      renderModal({ mode: "edit", initialValues: groupValues, memberEditing: { ...memberEditing, onRemove } });
      await userEvent.click(screen.getByLabelText("Remove member Aerodynamics"));
      expect(onRemove).toHaveBeenCalledWith("aero");
    });

    it("adding a member via the dropdown calls onAdd and resets the select", async () => {
      const onAdd = vi.fn();
      renderModal({ mode: "edit", initialValues: groupValues, memberEditing: { ...memberEditing, onAdd } });
      const addBtn = screen.getByTestId("member-add-btn");
      expect(addBtn).toBeDisabled();
      await userEvent.selectOptions(screen.getByTestId("member-add-select"), "prop");
      expect(addBtn).toBeEnabled();
      await userEvent.click(addBtn);
      expect(onAdd).toHaveBeenCalledWith("prop");
      expect(screen.queryByTestId("member-add-select")).not.toBeInTheDocument();
    });

    it("shows the empty hint when the container has no members", () => {
      renderModal({
        mode: "edit",
        initialValues: groupValues,
        memberEditing: { ...memberEditing, members: [] },
      });
      expect(screen.getByText("No members")).toBeInTheDocument();
      expect(screen.queryByTestId("member-chip")).not.toBeInTheDocument();
    });

    it("restricts the type select to container types while members exist", () => {
      renderModal({ mode: "edit", initialValues: groupValues, memberEditing });
      const select = screen.getByTestId("element-type-select") as HTMLSelectElement;
      expect(Array.from(select.options).map((o) => o.value)).toEqual(["group", "partition"]);
    });

    it("keeps all type options when the container is empty", () => {
      renderModal({
        mode: "edit",
        initialValues: groupValues,
        memberEditing: { ...memberEditing, members: [] },
      });
      const select = screen.getByTestId("element-type-select") as HTMLSelectElement;
      expect(select.options.length).toBe(7);
    });
  });
});

// Focusing a field raises the on-screen keyboard, which covers the diagram
// the element was just picked from.
describe("AddElementModal focus under a finger", () => {
  const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve(null)));

  it.each(["Add", "Save"])("keeps the keyboard up until one tap on %s commits the last field", async action => {
    const user = userEvent.setup();
    const onSubmit = vi.fn(() => document.activeElement);
    const onClose = vi.fn();
    renderModal(action === "Add" ? { onSubmit, onClose } : {
      mode: "edit", initialValues: { name: "Aero", id: "aero", type: "explicit" }, onSubmit, onClose,
    });
    if (action === "Add") await user.type(screen.getByLabelText("Name"), "Aero");
    const field = screen.getByLabelText("Outputs");
    await user.type(field, "lift");
    const button = screen.getByRole("button", { name: action });
    await user.pointer({ keys: "[TouchA>]", target: button });
    expect(onSubmit).not.toHaveBeenCalled();
    await user.pointer({ keys: "[/TouchA]", target: button });
    expect(onSubmit).toHaveBeenCalledOnce();
    expect(onSubmit).toHaveReturnedWith(field);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("keeps the caret in the variable field when adding another chip", async () => {
    const user = userEvent.setup();
    renderModal();
    const field = screen.getByLabelText("Inputs");
    await user.type(field, "mass");
    await user.pointer({ keys: "[TouchA]", target: screen.getByRole("button", { name: "Add input" }) });
    expect(screen.getByTestId("input-chip")).toHaveTextContent("mass");
    expect(field).toHaveFocus();
  });

  it("does not put the caret in the name when an element is opened by a tap", async () => {
    resetInputKind("touch");
    renderModal({ mode: "edit", initialValues: { name: "Aero", id: "aero", type: "explicit" } });
    await frame();
    expect(screen.getByTestId("element-name-input")).not.toHaveFocus();
  });

  it("still does for a new element, which has to be named", async () => {
    resetInputKind("touch");
    renderModal();
    await waitFor(() => expect(screen.getByTestId("element-name-input")).toHaveFocus());
  });

  it("still does for a pointer or a keyboard", async () => {
    renderModal({ mode: "edit", initialValues: { name: "Aero", id: "aero", type: "explicit" } });
    await waitFor(() => expect(screen.getByTestId("element-name-input")).toHaveFocus());
  });
});
