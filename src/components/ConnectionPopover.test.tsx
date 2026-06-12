import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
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

  it("lists existing connections with remove buttons", async () => {
    const user = userEvent.setup();
    const props = renderPopover({
      connections: [
        { outputName: "lift", inputName: "loads" },
        { outputName: "drag", inputName: "temps" },
      ],
    });
    const removeButtons = screen.getAllByTestId("remove-connection-btn");
    expect(removeButtons).toHaveLength(2);
    await user.click(removeButtons[0]);
    expect(props.onRemove).toHaveBeenCalledWith("lift", "loads");
  });

  it("adds a connection from picked suggestions", async () => {
    const user = userEvent.setup();
    const props = renderPopover();
    await user.type(screen.getByTestId("output-combo"), "lift");
    await user.type(screen.getByTestId("input-combo"), "loads");
    await user.click(screen.getByTestId("add-connection-btn"));
    expect(props.onAdd).toHaveBeenCalledWith("lift", "loads");
  });

  it("shows suggestions filtered by typed text", async () => {
    const user = userEvent.setup();
    renderPopover();
    await user.type(screen.getByTestId("output-combo"), "dr");
    const options = screen.getByTestId("output-combo-options");
    expect(options).toHaveTextContent("drag");
    expect(options).not.toHaveTextContent("lift");
  });

  it("suggests diagram-wide variables beyond the element's own", async () => {
    const user = userEvent.setup();
    renderPopover({ allVariables: ["mach", "altitude", "lift"] });
    await user.click(screen.getByTestId("output-combo"));
    const options = screen.getByTestId("output-combo-options");
    expect(options).toHaveTextContent("mach");
    expect(options).toHaveTextContent("altitude");
    await user.type(screen.getByTestId("output-combo"), "ma");
    expect(options).toHaveTextContent("mach");
    expect(options).not.toHaveTextContent("altitude");
  });

  it("suggests the typed output name on the input side", async () => {
    const user = userEvent.setup();
    renderPopover();
    await user.type(screen.getByTestId("output-combo"), "lift");
    await user.click(screen.getByTestId("input-combo"));
    expect(screen.getByTestId("input-combo-options")).toHaveTextContent("lift");
  });

  it("flags new variable names and still allows adding them", async () => {
    const user = userEvent.setup();
    const props = renderPopover();
    await user.type(screen.getByTestId("output-combo"), "moment");
    expect(screen.getByText("new")).toBeInTheDocument();
    await user.type(screen.getByTestId("input-combo"), "loads");
    await user.click(screen.getByTestId("add-connection-btn"));
    expect(props.onAdd).toHaveBeenCalledWith("moment", "loads");
  });

  it("commits with Enter key", async () => {
    const user = userEvent.setup();
    const props = renderPopover();
    await user.type(screen.getByTestId("output-combo"), "lift");
    await user.type(screen.getByTestId("input-combo"), "loads{Enter}");
    expect(props.onAdd).toHaveBeenCalledWith("lift", "loads");
  });

  it("prefills when source has a single output and target a single input", () => {
    const source = new N2Element("A", "a", "explicit");
    source.addOutput("only_out");
    const target = new N2Element("B", "b", "explicit");
    target.addInput("only_in");
    renderPopover({ source, target });
    expect(screen.getByTestId("output-combo")).toHaveValue("only_out");
    expect(screen.getByTestId("input-combo")).toHaveValue("only_in");
  });

  it("blocks duplicate connections", async () => {
    const user = userEvent.setup();
    const props = renderPopover({ connections: [{ outputName: "lift", inputName: "loads" }] });
    await user.type(screen.getByTestId("output-combo"), "lift");
    await user.type(screen.getByTestId("input-combo"), "loads");
    expect(screen.getByTestId("duplicate-msg")).toBeInTheDocument();
    expect(screen.getByTestId("add-connection-btn")).toBeDisabled();
    await user.click(screen.getByTestId("add-connection-btn"));
    expect(props.onAdd).not.toHaveBeenCalled();
  });

  it("closes on Escape", async () => {
    const user = userEvent.setup();
    const props = renderPopover();
    await user.type(screen.getByTestId("output-combo"), "{Escape}");
    expect(props.onClose).toHaveBeenCalled();
  });
});
