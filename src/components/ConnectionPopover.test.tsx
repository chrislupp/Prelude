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
import { screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { N2Data, N2Element } from "mdo-n2";
import ConnectionPopover, { isDriverLike } from "./ConnectionPopover";
import type { PairConnection, PopoverPlacement } from "./ConnectionPopover";

import { createConnectionDraft } from "../application/connectionDraft";
import { renderDraft } from "./editorDraftTestHarness";

function makeElements() {
  const source = new N2Element("Aerodynamics", "aero", "explicit");
  source.addOutput("lift");
  source.addOutput("drag");
  const target = new N2Element("Structures", "struct", "explicit");
  target.addInput("loads");
  target.addInput("temps");
  return { source, target };
}

function renderPopover(overrides: Partial<{ open: boolean; onClose: () => void; source: N2Element | null; target: N2Element | null; connections: PairConnection[]; onAdd: (out: string, inp: string) => void; onRemove: (out: string, inp: string) => void; anchorX: number; anchorY: number; placement: PopoverPlacement }> = {}) {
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
    placement: undefined as PopoverPlacement | undefined,
    ...overrides,
  };
  const model = new N2Data();
  model.disciplines = [props.source, props.target].filter((el): el is N2Element => el !== null);
  props.connections.forEach(c => props.source?.addConnection(props.target!.id, c.outputName, c.inputName));
  renderDraft(model, deps => {
    const controller = createConnectionDraft({ ...deps,
      addConnectionAutoVars: (src, tgt, out, inp) => { deps.addConnectionAutoVars(src, tgt, out, inp); props.onAdd(out, inp); },
      removeConnections: (src, pairs) => { deps.removeConnections(src, pairs); pairs.forEach(p => props.onRemove(p.outputName, p.inputName)); },
    });
    if (props.open && props.source && props.target) controller.begin(props.source.id, props.target.id);
    return <ConnectionPopover controller={controller} onClose={props.onClose} anchorX={props.anchorX} anchorY={props.anchorY} placement={props.placement} />;
  });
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

describe("ConnectionPopover with a driver on one side", () => {
  function makeDriver(type = "driver") {
    return new N2Element(type === "solver" ? "Newton" : "Optimizer", "opt", type);
  }

  it("lists only the driven element's inputs, and one port for the driver", () => {
    const { target } = makeElements();
    renderPopover({ source: makeDriver(), target });
    expect(screen.getByTestId("driver-port")).toHaveTextContent("Optimizer");
    expect(screen.getByTestId("input-list")).toHaveTextContent("loads");
    expect(screen.getByTestId("output-list")).not.toHaveTextContent("lift");
    expect(screen.getByText("Driver")).toBeInTheDocument();
  });

  it("lists only the feeding element's outputs when the driver is the target", () => {
    const { source } = makeElements();
    renderPopover({ source, target: makeDriver("solver") });
    expect(screen.getByTestId("output-list")).toHaveTextContent("lift");
    expect(screen.getByTestId("input-list")).not.toHaveTextContent("loads");
    expect(screen.getByText("Solver")).toBeInTheDocument();
  });

  it("couples a variable to the driver on one click, under the same name", async () => {
    const user = userEvent.setup();
    const { target } = makeElements();
    const props = renderPopover({ source: makeDriver(), target });
    await user.click(screen.getByTestId("input-item-loads"));
    expect(props.onAdd).toHaveBeenCalledWith("loads", "loads");
  });

  it("clicking a coupled variable disconnects it rather than arming a pair", async () => {
    const user = userEvent.setup();
    const { target } = makeElements();
    const props = renderPopover({
      source: makeDriver(),
      target,
      connections: [{ outputName: "loads", inputName: "loads" }],
    });
    await user.click(screen.getByTestId("input-item-loads"));
    expect(props.onRemove).toHaveBeenCalledWith("loads", "loads");
    expect(props.onAdd).not.toHaveBeenCalled();
  });

  // A coupling saved before drivers paired by name carries two different names;
  // it still has to be removable, and only under the names it was stored with.
  it("clears a legacy mismatched coupling with its own names", async () => {
    const user = userEvent.setup();
    const { target } = makeElements();
    const props = renderPopover({
      source: makeDriver(),
      target,
      connections: [{ outputName: "x_opt", inputName: "loads" }],
    });
    await user.click(screen.getByTestId("input-item-loads"));
    expect(props.onRemove).toHaveBeenCalledWith("x_opt", "loads");
  });

  it("draws a wire from the driver port to each coupled variable", async () => {
    const user = userEvent.setup();
    const { target } = makeElements();
    const props = renderPopover({
      source: makeDriver(),
      target,
      connections: [{ outputName: "loads", inputName: "loads" }],
    });
    await user.click(screen.getByTestId("wire-loads-loads"));
    expect(props.onRemove).toHaveBeenCalledWith("loads", "loads");
  });
});

describe("ConnectionPopover and undeclared variables", () => {
  it("marks a wired name the element doesn't declare, and says so", () => {
    renderPopover({ connections: [{ outputName: "thrust", inputName: "loads" }] });
    const row = screen.getByTestId("output-item-thrust");
    expect(row).toHaveAttribute("data-undeclared", "true");
    expect(row).toHaveAccessibleDescription(/thrust isn't declared.*Select both ends/);
    expect(row.className).toContain("text-error-400");
    expect(screen.getByTestId("output-item-lift")).not.toHaveAttribute("data-undeclared");
    expect(screen.getByTestId("undeclared-note")).toHaveTextContent("thrust isn't declared as an output of Aerodynamics");
  });

  it("says nothing when every wired name is declared", () => {
    renderPopover({ connections: [{ outputName: "lift", inputName: "loads" }] });
    expect(screen.queryByTestId("undeclared-note")).toBeNull();
  });
});

// A cell's two elements sit on the diagonal: left of and below a cell above
// it, right of and above a cell below it. The popover opens the other way so
// both stay in view while their wiring is edited.
describe("ConnectionPopover placement", () => {
  it("opens up and to the right of a cell above the diagonal", () => {
    renderPopover({ placement: "above-right" });
    const popover = screen.getByTestId("connection-popover");
    expect(popover.style.left).toBe("112px");
    expect(popover.style.top).toBe("88px");
  });

  it("opens down and to the left of a cell below the diagonal", () => {
    renderPopover({ placement: "below-left" });
    const popover = screen.getByTestId("connection-popover");
    expect(popover.style.left).toBe("88px");
    expect(popover.style.top).toBe("112px");
  });

  it("opens from the anchor itself by default", () => {
    renderPopover();
    const popover = screen.getByTestId("connection-popover");
    expect(popover.style.left).toBe("100px");
    expect(popover.style.top).toBe("100px");
  });
});
