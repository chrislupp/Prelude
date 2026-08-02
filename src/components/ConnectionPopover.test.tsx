// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { N2Element } from "mdo-n2";
import ConnectionPopover from "./ConnectionPopover";
import type { PairConnection } from "./ConnectionPopover";

function makeElements() {
  const source = new N2Element("Aerodynamics", "aero", "explicit");
  source.addOutput("lift");
  source.addOutput("drag");
  const target = new N2Element("Structures", "struct", "explicit");
  target.addInput("loads");
  target.addInput("temps");
  return { source, target };
}

function renderPopover(overrides: Partial<Parameters<typeof ConnectionPopover>[0]> = {}) {
  const { source, target } = makeElements();
  const props = {
    open: true,
    onClose: vi.fn(),
    source,
    target,
    connections: [] as PairConnection[],
    onAdd: vi.fn(),
    onRemove: vi.fn(),
    anchorX: 100,
    anchorY: 100,
    ...overrides,
  };
  render(<ConnectionPopover {...props} />);
  return props;
}

describe("ConnectionPopover", () => {
  it("renders nothing when closed", () => {
    renderPopover({ open: false });
    expect(screen.queryByTestId("connection-popover")).not.toBeInTheDocument();
  });

  it("shows source → target title", () => {
    renderPopover();
    expect(screen.getByTestId("connection-popover-title")).toHaveTextContent("Aerodynamics");
    expect(screen.getByTestId("connection-popover-title")).toHaveTextContent("Structures");
  });

  it("lists all source outputs on the left and target inputs on the right", () => {
    renderPopover();
    const outputs = screen.getByTestId("output-list");
    expect(outputs).toHaveTextContent("lift");
    expect(outputs).toHaveTextContent("drag");
    expect(outputs).not.toHaveTextContent("loads");
    const inputs = screen.getByTestId("input-list");
    expect(inputs).toHaveTextContent("loads");
    expect(inputs).toHaveTextContent("temps");
    expect(inputs).not.toHaveTextContent("lift");
  });

  it("wires an output to an input by clicking them in order", async () => {
    const user = userEvent.setup();
    const props = renderPopover();
    await user.click(screen.getByTestId("output-item-lift"));
    await user.click(screen.getByTestId("input-item-loads"));
    expect(props.onAdd).toHaveBeenCalledWith("lift", "loads");
  });

  it("wires in either order: input first, then output", async () => {
    const user = userEvent.setup();
    const props = renderPopover();
    await user.click(screen.getByTestId("input-item-temps"));
    await user.click(screen.getByTestId("output-item-drag"));
    expect(props.onAdd).toHaveBeenCalledWith("drag", "temps");
  });

  it("stays armed after wiring so one output can fan out to several inputs", async () => {
    const user = userEvent.setup();
    const props = renderPopover();
    await user.click(screen.getByTestId("output-item-lift"));
    await user.click(screen.getByTestId("input-item-loads"));
    await user.click(screen.getByTestId("input-item-temps"));
    expect(props.onAdd).toHaveBeenNthCalledWith(1, "lift", "loads");
    expect(props.onAdd).toHaveBeenNthCalledWith(2, "lift", "temps");
  });

  it("clicking the armed row again disarms it", async () => {
    const user = userEvent.setup();
    const props = renderPopover();
    await user.click(screen.getByTestId("output-item-lift"));
    await user.click(screen.getByTestId("output-item-lift"));
    await user.click(screen.getByTestId("input-item-loads"));
    expect(props.onAdd).not.toHaveBeenCalled();
  });

  it("clicking a wired pair removes the connection instead of duplicating it", async () => {
    const user = userEvent.setup();
    const props = renderPopover({ connections: [{ outputName: "lift", inputName: "loads" }] });
    await user.click(screen.getByTestId("output-item-lift"));
    await user.click(screen.getByTestId("input-item-loads"));
    expect(props.onRemove).toHaveBeenCalledWith("lift", "loads");
    expect(props.onAdd).not.toHaveBeenCalled();
  });

  it("draws a wire per connection and removes it on click", async () => {
    const user = userEvent.setup();
    const props = renderPopover({
      connections: [
        { outputName: "lift", inputName: "loads" },
        { outputName: "drag", inputName: "temps" },
      ],
    });
    expect(screen.getByTestId("wire-lift-loads")).toBeInTheDocument();
    expect(screen.getByTestId("wire-drag-temps")).toBeInTheDocument();
    await user.click(screen.getByTestId("wire-lift-loads"));
    expect(props.onRemove).toHaveBeenCalledWith("lift", "loads");
  });

  it("shows wired legacy names even when missing from the element's lists", () => {
    renderPopover({ connections: [{ outputName: "moment", inputName: "twist" }] });
    expect(screen.getByTestId("output-item-moment")).toBeInTheDocument();
    expect(screen.getByTestId("input-item-twist")).toBeInTheDocument();
    expect(screen.getByTestId("wire-moment-twist")).toBeInTheDocument();
  });

  it("offers no way to add variables — wiring only covers existing ones", () => {
    renderPopover();
    expect(screen.getByTestId("connection-popover").querySelector("input[type=text]")).toBeNull();
  });

  it("Escape disarms first, then closes", async () => {
    const user = userEvent.setup();
    const props = renderPopover();
    await user.click(screen.getByTestId("output-item-lift"));
    await user.keyboard("{Escape}");
    expect(props.onClose).not.toHaveBeenCalled();
    // Nothing armed anymore — the row click above was cancelled
    await user.keyboard("{Escape}");
    expect(props.onClose).toHaveBeenCalled();
  });

  // The dismisser listens for pointerdown, not mousedown: iOS does not reliably
  // synthesize mouse events for a tap, so a touch host could never dismiss.
  it("closes on an outside tap", () => {
    const props = renderPopover();
    fireEvent.pointerDown(document.body);
    expect(props.onClose).toHaveBeenCalled();
  });

  it("stays open when the tap lands inside", () => {
    const props = renderPopover();
    fireEvent.pointerDown(screen.getByTestId("connection-popover"));
    expect(props.onClose).not.toHaveBeenCalled();
  });
});
