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
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ProcessModal from "./ProcessModal";
import { N2Data, N2Element } from "mdo-n2";

import { createProcessDraft } from "../application/processDraft";
interface ProcessValues { index: number; steps: string[]; arrow: boolean }
import { renderDraft } from "./editorDraftTestHarness";

const noop = () => {};

function makeElement(name: string, id: string): N2Element {
  return new N2Element(name, id, "explicit");
}

const aero = makeElement("Aerodynamics", "aero");
const structures = makeElement("Structures", "structures");
const propulsion = makeElement("Propulsion", "propulsion");

const elements = [aero, structures, propulsion];

function renderModal(props: Partial<{ open: boolean; onClose: () => void; onUpdate: (index: number, steps: string[], arrow?: boolean) => void; onDelete: (index: number) => void; initialValues: ProcessValues; elements: N2Element[] }> = {}) {
  const defaultProps = {
    open: true,
    onClose: noop,
    onUpdate: noop,
    onDelete: noop,
    initialValues: { index: 0, steps: ["aero", "structures"], arrow: true },
    elements,
    ...props,
  };
  const model = new N2Data(); model.disciplines = defaultProps.elements;
  const initial = defaultProps.initialValues;
  model.processes = Array.from({ length: initial.index + 1 }, () => ({ steps: [...initial.steps], arrow: initial.arrow }));
  return renderDraft(model, deps => {
    const controller = createProcessDraft({ ...deps,
      updateProcess: (index, steps, arrow) => { deps.updateProcess(index, steps, arrow); defaultProps.onUpdate(index, steps, arrow); },
      removeProcess: index => { deps.removeProcess(index); defaultProps.onDelete(index); },
    });
    if (defaultProps.open) controller.begin({ document: { documentId: deps.getDocumentState()!.documentId, revision: deps.getDocumentState()!.revision }, index: initial.index });
    return <ProcessModal controller={controller} onClose={defaultProps.onClose} />;
  });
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

  it("identifies the affected step when changing its predecessor creates a repeat", async () => {
    renderModal();
    await userEvent.selectOptions(screen.getByTestId("step-select-0"), "structures");
    const second = screen.getByTestId("step-select-1");
    expect(second).toHaveAttribute("aria-invalid", "true");
    expect(second).toHaveAccessibleDescription(/different element/);
    await userEvent.selectOptions(second, "aero");
    expect(second).not.toHaveAttribute("aria-invalid");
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

    screen.getByRole("button", { name: "Save" }).focus();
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

describe("ProcessModal and containers", () => {
  function withGroup() {
    const group = new N2Element("MDA", "mda", "group");
    const a = makeElement("Aero", "aero2");
    const s = makeElement("Struct", "struct2");
    group.children.push(a, s);
    return [aero, group];
  }

  it("never offers a group or partition as a step", () => {
    renderModal({ elements: withGroup() });
    const select = screen.getByTestId("step-select-0") as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.value)).not.toContain("mda");
  });

  it("won't save a group step it was given, and expands it into the group's elements", async () => {
    const onUpdate = vi.fn();
    renderModal({ elements: withGroup(), onUpdate, initialValues: { index: 0, steps: ["aero", "mda"], arrow: true } });
    expect(screen.getByTestId("step-container-1")).toHaveTextContent("A process goes to the elements in a group");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByTestId("step-select-1")).toHaveFocus();
    expect(screen.getByTestId("step-select-1")).toBeInvalid();
    expect(onUpdate).not.toHaveBeenCalled();

    await userEvent.click(screen.getByTestId("expand-step-1"));
    expect(screen.queryByTestId("step-container-1")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onUpdate).toHaveBeenCalledWith(0, ["aero", "aero2", "struct2"], true);
  });
});

describe("ProcessModal and missing elements", () => {
  it("marks a step naming an element that is gone, and won't save it", async () => {
    const onUpdate = vi.fn();
    renderModal({ onUpdate, initialValues: { index: 0, steps: ["aero", "ghost", "structures"], arrow: true } });
    const select = screen.getByTestId("step-select-1") as HTMLSelectElement;
    // Shown as what it is rather than as an unset step
    expect(select.value).toBe("ghost");
    expect(screen.getByTestId("step-select-1")).toHaveAccessibleDescription(/No element has the id ghost/);
    expect(screen.getByTestId("step-missing-1")).toHaveTextContent("No element has the id ghost");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByTestId("step-select-1")).toHaveFocus();
    expect(screen.getByTestId("step-select-1")).toBeInvalid();
    expect(onUpdate).not.toHaveBeenCalled();

    await userEvent.selectOptions(select, "propulsion");
    expect(screen.queryByTestId("step-missing-1")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onUpdate).toHaveBeenCalledWith(0, ["aero", "propulsion", "structures"], true);
  });
});
