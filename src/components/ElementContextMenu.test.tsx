// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ElementContextMenu from "./ElementContextMenu";
import type { ContextMenuItem } from "./ElementContextMenu";

function sections(onSelect = vi.fn()): ContextMenuItem[][] {
  return [
    [{ id: "edit", label: "Edit", title: "Open Aerodynamics in the inspector", shortcut: "Enter", onSelect }],
    [],
    [{ id: "delete", label: "Delete", title: "Delete Aerodynamics", destructive: true, onSelect }],
  ];
}

describe("ElementContextMenu", () => {
  it("draws nothing while closed", () => {
    render(<ElementContextMenu anchor={null} sections={sections()} onClose={vi.fn()} />);
    expect(screen.queryByTestId("element-context-menu")).not.toBeInTheDocument();
  });

  it("lists its actions with their shortcuts, skipping an empty section", () => {
    render(<ElementContextMenu anchor={{ x: 10, y: 10 }} sections={sections()} onClose={vi.fn()} />);
    const items = screen.getAllByRole("menuitem");
    expect(items.map((i) => i.textContent)).toEqual(["EditEnter", "Delete"]);
    expect(items[1]).toHaveClass("text-error-400");
  });

  it("closes on a choice, then runs it", async () => {
    const onSelect = vi.fn();
    const onClose = vi.fn();
    render(<ElementContextMenu anchor={{ x: 10, y: 10 }} sections={sections(onSelect)} onClose={onClose} />);
    await userEvent.click(screen.getByTestId("element-menu-delete"));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it("takes the keyboard: arrows move, Escape closes without reaching the canvas", async () => {
    const onClose = vi.fn();
    const onCanvasKey = vi.fn();
    document.addEventListener("keydown", onCanvasKey);
    render(<ElementContextMenu anchor={{ x: 10, y: 10 }} sections={sections()} onClose={onClose} />);
    expect(screen.getByTestId("element-menu-edit")).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}");
    expect(screen.getByTestId("element-menu-delete")).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}");
    expect(screen.getByTestId("element-menu-edit")).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
    // React handles the key at the root; the canvas's own listener, further
    // out on the document, must not also clear the selection.
    expect(onCanvasKey.mock.calls.filter(([e]) => (e as KeyboardEvent).key === "Escape" && !(e as KeyboardEvent).defaultPrevented)).toHaveLength(0);
    document.removeEventListener("keydown", onCanvasKey);
  });

  it("closes on a press anywhere else", () => {
    const onClose = vi.fn();
    render(<ElementContextMenu anchor={{ x: 10, y: 10 }} sections={sections()} onClose={onClose} />);
    fireEvent.pointerDown(document.body);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
