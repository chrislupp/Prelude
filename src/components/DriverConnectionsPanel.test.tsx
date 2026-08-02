// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { N2Element } from "mdo-n2";
import DriverConnectionsPanel, { isDriverLike } from "./DriverConnectionsPanel";

function makeScene() {
  const driver = new N2Element("Optimizer", "opt", "driver");
  const struct = new N2Element("Structures", "struct", "explicit");
  struct.addInput("thickness");
  struct.addInput("sweep");
  struct.addOutput("mass");
  const perf = new N2Element("Performance", "perf", "explicit");
  perf.addInput("mass");
  perf.addOutput("range");
  return { driver, elements: [struct, perf] };
}

function renderPanel(overrides: Partial<Parameters<typeof DriverConnectionsPanel>[0]> = {}) {
  const { driver, elements } = makeScene();
  const props = {
    open: true,
    onClose: vi.fn(),
    driver,
    elements,
    incoming: [],
    onConnect: vi.fn(),
    onDisconnect: vi.fn(),
    anchorX: 100,
    anchorY: 100,
    ...overrides,
  };
  render(<DriverConnectionsPanel {...props} />);
  return props;
}

describe("isDriverLike", () => {
  it("matches drivers and solvers only", () => {
    expect(isDriverLike(new N2Element("O", "o", "driver"))).toBe(true);
    expect(isDriverLike(new N2Element("S", "s", "solver"))).toBe(true);
    expect(isDriverLike(new N2Element("D", "d", "explicit"))).toBe(false);
    expect(isDriverLike(null)).toBe(false);
  });
});

describe("DriverConnectionsPanel", () => {
  it("renders nothing when closed", () => {
    renderPanel({ open: false });
    expect(screen.queryByTestId("driver-connections-panel")).not.toBeInTheDocument();
  });

  it("lists other elements' inputs as driven candidates and outputs as feedback candidates, namespaced", () => {
    renderPanel();
    const driven = screen.getByTestId("driven-section");
    expect(driven).toHaveTextContent("struct");
    expect(driven).toHaveTextContent("thickness");
    expect(driven).toHaveTextContent("sweep");
    expect(driven).not.toHaveTextContent("range");
    const feedback = screen.getByTestId("feedback-section");
    expect(feedback).toHaveTextContent("mass");
    expect(feedback).toHaveTextContent("range");
    expect(feedback).not.toHaveTextContent("thickness");
  });

  it("uses optimizer wording for drivers and plain wording for solvers", () => {
    renderPanel();
    expect(screen.getByText("Design variables (driven)")).toBeInTheDocument();
    expect(screen.getByText("Objectives & constraints (feedback)")).toBeInTheDocument();
  });

  it("labels solver sections without objective wording", () => {
    const { elements } = makeScene();
    renderPanel({ driver: new N2Element("Newton", "nl", "solver"), elements });
    expect(screen.getByText("Driven variables")).toBeInTheDocument();
    expect(screen.getByText("Feedback")).toBeInTheDocument();
  });

  it("checking a driven variable connects driver → element with the same name", async () => {
    const user = userEvent.setup();
    const props = renderPanel();
    await user.click(screen.getByTestId("var-row-struct.thickness"));
    expect(props.onConnect).toHaveBeenCalledWith("opt", "struct", "thickness");
  });

  it("checking a feedback variable connects element → driver with the same name", async () => {
    const user = userEvent.setup();
    const props = renderPanel();
    await user.click(screen.getByTestId("var-row-perf.range"));
    expect(props.onConnect).toHaveBeenCalledWith("perf", "opt", "range");
  });

  it("reflects existing couplings as checked and unchecks by disconnecting", async () => {
    const user = userEvent.setup();
    const { driver, elements } = makeScene();
    driver.addOutput("thickness");
    driver.addConnection("struct", "thickness", "thickness");
    const props = renderPanel({ driver, elements, incoming: [{ elementId: "struct", variable: "mass" }] });

    const drivenBox = screen.getByTestId("var-row-struct.thickness").querySelector("input") as HTMLInputElement;
    expect(drivenBox.checked).toBe(true);
    const feedbackBox = screen.getByTestId("var-row-struct.mass").querySelector("input") as HTMLInputElement;
    expect(feedbackBox.checked).toBe(true);

    await user.click(drivenBox);
    expect(props.onDisconnect).toHaveBeenCalledWith("opt", "struct", "thickness");
    await user.click(feedbackBox);
    expect(props.onDisconnect).toHaveBeenCalledWith("struct", "opt", "mass");
  });

  it("ignores legacy mismatched-name connections when computing checked state", () => {
    const { driver, elements } = makeScene();
    driver.addOutput("x_opt");
    driver.addConnection("struct", "x_opt", "thickness");
    renderPanel({ driver, elements });
    const box = screen.getByTestId("var-row-struct.thickness").querySelector("input") as HTMLInputElement;
    expect(box.checked).toBe(false);
  });

  it("filters both sections by namespaced name", async () => {
    const user = userEvent.setup();
    renderPanel();
    await user.type(screen.getByTestId("driver-panel-filter"), "struct.th");
    expect(screen.getByTestId("var-row-struct.thickness")).toBeInTheDocument();
    expect(screen.queryByTestId("var-row-struct.sweep")).not.toBeInTheDocument();
    expect(screen.getByTestId("feedback-section")).toHaveTextContent("No matches.");
  });

  it("closes on Escape", async () => {
    const user = userEvent.setup();
    const props = renderPanel();
    await user.type(screen.getByTestId("driver-panel-filter"), "{Escape}");
    expect(props.onClose).toHaveBeenCalled();
  });

  // Dismissal is bound to pointerdown so a tap works on a touch host, where
  // iOS does not reliably synthesize the mouse events this once listened for.
  it("closes on an outside tap", () => {
    const props = renderPanel();
    fireEvent.pointerDown(document.body);
    expect(props.onClose).toHaveBeenCalled();
  });

  it("stays open when the tap lands inside", () => {
    const props = renderPanel();
    fireEvent.pointerDown(screen.getByTestId("driver-panel-filter"));
    expect(props.onClose).not.toHaveBeenCalled();
  });
});
