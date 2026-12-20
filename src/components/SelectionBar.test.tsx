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
import { render, screen, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SelectionBar from "./SelectionBar";
import { resetInputKind } from "../utils/inputKind";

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
  // jsdom reports no platform, which is not an Apple one, so the hint names
  // the modifier a PC keyboard has.
  // A bar with nothing to act on would be a standing instruction.
  it("stays away while nothing is selected", () => {
    renderBar();
    expect(screen.queryByTestId("selection-bar")).not.toBeInTheDocument();
  });

  it("names the modifier the platform in hand has", () => {
    Object.defineProperty(navigator, "platform", { value: "MacIntel", configurable: true });
    renderBar({ selected: twoSelected });
    expect(screen.getByTestId("wrap-group-btn")).toHaveTextContent("Group ⌘G");
    expect(screen.getByTestId("wrap-partition-btn")).toHaveTextContent("Partition ⇧⌘G");

    cleanup();
    Object.defineProperty(navigator, "platform", { value: "Win32", configurable: true });
    renderBar({ selected: twoSelected });
    expect(screen.getByTestId("wrap-group-btn")).toHaveTextContent("Group Ctrl+G");
    expect(screen.getByTestId("wrap-partition-btn")).toHaveTextContent("Partition Ctrl+Shift+G");
    Object.defineProperty(navigator, "platform", { value: "", configurable: true });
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

  // Under a finger the bar is the only place these are: a pointer finds
  // delete on an element's corner as it hovers, and a finger has no hover.
  describe("acting on the selection", () => {
    it("offers Edit for a selection of one, and names it", async () => {
      const onEdit = vi.fn();
      renderBar({ selected: [twoSelected[0]], onEdit });
      const edit = screen.getByTestId("selection-edit-btn");
      expect(edit).toHaveAttribute("title", expect.stringContaining("Open Aerodynamics in the inspector"));
      await userEvent.click(edit);
      expect(onEdit).toHaveBeenCalledTimes(1);
    });

    it("has no Edit where the editor was not offered one", () => {
      renderBar({ selected: twoSelected });
      expect(screen.queryByTestId("selection-edit-btn")).not.toBeInTheDocument();
    });

    it("hands Delete the button it was pressed on, to ask a follow-up beside", async () => {
      const onDelete = vi.fn();
      renderBar({ selected: twoSelected, onDelete });
      const del = screen.getByTestId("selection-delete-btn");
      expect(del).toHaveAttribute("title", expect.stringContaining("Delete the 2 selected elements"));
      await userEvent.click(del);
      expect(onDelete).toHaveBeenCalledWith(del);
    });

    // A keycap on a tablet with no keyboard is a key nobody can press.
    it("prints shortcuts only once a hardware keyboard has been used", () => {
      resetInputKind("touch", false);
      renderBar({ selected: twoSelected, onDelete: noop });
      expect(screen.getByTestId("wrap-group-btn")).toHaveTextContent(/^Group$/);
      expect(screen.getByTestId("selection-delete-btn")).toHaveTextContent(/^Delete$/);
      // The tooltip still says it, for the day a keyboard is attached.
      expect(screen.getByTestId("wrap-group-btn")).toHaveAttribute("title", expect.stringContaining("Ctrl+G"));
    });
  });
});

// The fallback for a phone whose toolbar stands in a strip along one edge
// (iPhone Duo). The page hands the bar lanes only when there is such a strip.
describe("SelectionBar beside a toolbar strip", () => {
  const lanes = { top: { left: 0, right: 74 }, bottom: { left: 260, right: 74 } };

  it("is placed as everywhere else where there is no strip", () => {
    renderBar({ selected: twoSelected });
    expect(screen.getByTestId("selection-bar")).toHaveAttribute("data-placement", "centered");
  });

  it("centers in the lane beside the strip, held to the width beside it", () => {
    Object.defineProperty(window, "innerWidth", { value: 874, configurable: true });
    renderBar({ selected: twoSelected, lanes });
    const bar = screen.getByTestId("selection-bar");
    expect(bar).toHaveAttribute("data-placement", "bottom");
    // Midway between the pill's end at 260 and the strip's edge at 800
    expect(bar.style.left).toBe("530px");
    expect(bar.style.maxWidth).toBe("784px");
    expect(bar.className).toContain("shadow-float");
    expect(bar.className).not.toContain("backdrop-blur");
    Object.defineProperty(window, "innerWidth", { value: 1024, configurable: true });
  });

  it("moves to the top lane when it does not fit beside the pill", () => {
    Object.defineProperty(window, "innerWidth", { value: 874, configurable: true });
    const box = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const width = this.dataset.testid === "selection-bar" ? 600 : 0;
      return { left: 0, top: 0, width, height: width ? 48 : 0, right: width, bottom: 48, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
    });
    renderBar({ selected: twoSelected, lanes });
    const bar = screen.getByTestId("selection-bar");
    expect(bar).toHaveAttribute("data-placement", "top");
    expect(bar.style.left).toBe("400px");
    box.mockRestore();
    Object.defineProperty(window, "innerWidth", { value: 1024, configurable: true });
  });
});

describe("SelectionBar while the editor is busy", () => {
  it("holds every action", () => {
    renderBar({ selected: twoSelected, onSaveGroup: noop, onEdit: noop, onDelete: noop, disabled: true });
    for (const button of screen.getAllByRole("button")) expect(button).toBeDisabled();
  });

  it("holds none otherwise", () => {
    renderBar({ selected: twoSelected, onSaveGroup: noop, onEdit: noop, onDelete: noop });
    for (const button of screen.getAllByRole("button")) expect(button).toBeEnabled();
  });
});
