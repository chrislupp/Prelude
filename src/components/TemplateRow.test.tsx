import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { N2Template } from "mdo-n2";
import TemplateRow from "./TemplateRow";

function makeTemplate(): N2Template {
  const tmpl = new N2Template("aero_solver", "Aero Solver", "solver");
  tmpl.inputs = ["velocity"];
  tmpl.outputs = ["drag", "lift"];
  return tmpl;
}

function renderRow(props: Partial<React.ComponentProps<typeof TemplateRow>> = {}) {
  return render(
    <TemplateRow
      template={makeTemplate()}
      expanded={false}
      onToggle={vi.fn()}
      actions={<button data-testid="row-action">Edit</button>}
      {...props}
    />,
  );
}

describe("TemplateRow", () => {
  it("shows name, type, and port counts when collapsed", () => {
    renderRow();

    expect(screen.getByTestId("template-row-name")).toHaveTextContent("Aero Solver");
    expect(screen.getByTestId("template-row-type")).toHaveTextContent("Solver");
    expect(screen.getByTestId("template-row-ports")).toHaveTextContent("1 in · 2 out");
  });

  it("hides the port chips and actions until expanded", () => {
    const { rerender } = renderRow();

    expect(screen.queryByTestId("template-row-panel")).toBeNull();
    expect(screen.queryByText("velocity")).toBeNull();
    expect(screen.queryByTestId("row-action")).toBeNull();

    rerender(
      <TemplateRow
        template={makeTemplate()}
        expanded
        onToggle={vi.fn()}
        actions={<button data-testid="row-action">Edit</button>}
      />,
    );

    expect(screen.getByTestId("template-row-panel")).toBeInTheDocument();
    expect(screen.getByText("velocity")).toBeInTheDocument();
    expect(screen.getByText("drag")).toBeInTheDocument();
    expect(screen.getByTestId("row-action")).toBeInTheDocument();
  });

  it("reflects the expanded state in aria-expanded and points aria-controls at the panel", () => {
    renderRow({ expanded: true });

    const toggle = screen.getByTestId("template-row-toggle");
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(toggle).toHaveAttribute("aria-controls", "template-panel-aero_solver");
    expect(screen.getByTestId("template-row-panel")).toHaveAttribute("id", "template-panel-aero_solver");
  });

  it("passes the template id to onToggle", async () => {
    const onToggle = vi.fn();
    renderRow({ onToggle });

    await userEvent.click(screen.getByTestId("template-row-toggle"));
    expect(onToggle).toHaveBeenCalledWith("aero_solver");
  });

  it("renders the instance count only when it is above zero", () => {
    const { rerender } = renderRow({ instanceCount: 0 });
    expect(screen.queryByTestId("template-row-instances")).toBeNull();

    rerender(
      <TemplateRow template={makeTemplate()} expanded={false} onToggle={vi.fn()} actions={null} instanceCount={1} />,
    );
    expect(screen.getByTestId("template-row-instances")).toHaveAttribute("title", "Used by 1 element");

    rerender(
      <TemplateRow template={makeTemplate()} expanded={false} onToggle={vi.fn()} actions={null} instanceCount={3} />,
    );
    expect(screen.getByTestId("template-row-instances")).toHaveAttribute("title", "Used by 3 elements");
  });

  it("renders a badge when given one", () => {
    renderRow({ badge: "Read-only" });
    expect(screen.getByTestId("template-row-badge")).toHaveTextContent("Read-only");
  });

  it("marks a library type the diagram already holds", () => {
    const { rerender } = renderRow();
    expect(screen.queryByTestId("template-row-in-diagram")).toBeNull();

    rerender(
      <TemplateRow template={makeTemplate()} expanded={false} onToggle={vi.fn()} actions={null} inDiagram />,
    );
    expect(screen.getByTestId("template-row-in-diagram")).toBeInTheDocument();
  });

  it("namespaces the panel id and toggle argument when given a rowId", async () => {
    const onToggle = vi.fn();
    renderRow({ rowId: "library:aero_solver", expanded: true, onToggle });

    expect(screen.getByTestId("template-row-panel")).toHaveAttribute(
      "id",
      "template-panel-library:aero_solver",
    );
    await userEvent.click(screen.getByTestId("template-row-toggle"));
    expect(onToggle).toHaveBeenCalledWith("library:aero_solver");
  });

  it("marks a freshly added row so it can flash", () => {
    const { rerender } = renderRow();
    expect(screen.getByTestId("template-row")).not.toHaveAttribute("data-new");

    rerender(
      <TemplateRow template={makeTemplate()} expanded={false} onToggle={vi.fn()} actions={null} isNew />,
    );
    expect(screen.getByTestId("template-row")).toHaveAttribute("data-new", "true");
  });

  it("explains an expanded type that has no ports at all", () => {
    const bare = new N2Template("empty", "Bare", "explicit");
    renderRow({ template: bare, expanded: true });

    expect(screen.getByText("No inputs or outputs")).toBeInTheDocument();
  });
});
