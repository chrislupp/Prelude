import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { N2Template } from "mdo-n2";
import TemplateCard from "./TemplateCard";

function makeTemplate(): N2Template {
  const tmpl = new N2Template("aero_solver", "Aero Solver", "solver");
  tmpl.inputs = ["velocity"];
  tmpl.outputs = ["drag", "lift"];
  return tmpl;
}

function renderCard(props: Partial<React.ComponentProps<typeof TemplateCard>> = {}) {
  return render(<TemplateCard template={makeTemplate()} {...props} />);
}

/** Index of the arrow rail among the card's direct children. */
function arrowPosition() {
  const card = screen.getByTestId("template-card");
  return [...card.children].indexOf(screen.getByTestId("arrow"));
}

describe("TemplateCard", () => {
  it("shows the name, type, and every port without any interaction", () => {
    renderCard();

    expect(screen.getByTestId("template-card-name")).toHaveTextContent("Aero Solver");
    expect(screen.getByTestId("template-card-type")).toHaveTextContent("Solver");
    expect(screen.getByText("velocity")).toBeInTheDocument();
    expect(screen.getByText("drag")).toBeInTheDocument();
    expect(screen.getByText("lift")).toBeInTheDocument();
  });

  it("says so when a type has no ports at all", () => {
    renderCard({ template: new N2Template("empty", "Bare", "explicit") });
    expect(screen.getByText("No inputs or outputs")).toBeInTheDocument();
  });

  it("renders the instance count only when it is above zero", () => {
    const { rerender } = renderCard({ instanceCount: 0 });
    expect(screen.queryByTestId("template-card-instances")).toBeNull();

    rerender(<TemplateCard template={makeTemplate()} instanceCount={1} />);
    expect(screen.getByTestId("template-card-instances")).toHaveTextContent("1 instance");

    rerender(<TemplateCard template={makeTemplate()} instanceCount={3} />);
    expect(screen.getByTestId("template-card-instances")).toHaveTextContent("3 instances");
  });

  it("renders a badge when given one", () => {
    renderCard({ badge: "Read-only" });
    expect(screen.getByTestId("template-card-badge")).toHaveTextContent("Read-only");
  });

  it("marks a library type the diagram already holds", () => {
    const { rerender } = renderCard();
    expect(screen.queryByTestId("template-card-in-diagram")).toBeNull();

    rerender(<TemplateCard template={makeTemplate()} inDiagram />);
    expect(screen.getByTestId("template-card-in-diagram")).toBeInTheDocument();
  });

  it("marks a freshly added card so it can flash", () => {
    const { rerender } = renderCard();
    expect(screen.getByTestId("template-card")).not.toHaveAttribute("data-new");

    rerender(<TemplateCard template={makeTemplate()} isNew />);
    expect(screen.getByTestId("template-card")).toHaveAttribute("data-new", "true");
  });

  it("omits the footer entirely when there are no actions", () => {
    renderCard();
    expect(screen.queryByRole("button")).toBeNull();
  });

  describe("arrow rail", () => {
    const arrow = { label: "Move", onClick: vi.fn(), testId: "arrow" };

    it("is absent unless an arrow is given", () => {
      renderCard({ actions: <button>Edit</button> });
      expect(screen.queryByTestId("arrow")).toBeNull();
    });

    it("calls onClick and exposes its label to assistive tech", async () => {
      const onClick = vi.fn();
      renderCard({
        arrow: { side: "right", label: "Add Aero Solver to the diagram", onClick, testId: "arrow" },
      });

      const rail = screen.getByTestId("arrow");
      expect(rail).toHaveAttribute("aria-label", "Add Aero Solver to the diagram");
      expect(rail).toHaveAttribute("title", "Add Aero Solver to the diagram");

      await userEvent.click(rail);
      expect(onClick).toHaveBeenCalledOnce();
    });

    it("trails the card body when it points right", () => {
      renderCard({ arrow: { ...arrow, side: "right" } });
      expect(arrowPosition()).toBe(screen.getByTestId("template-card").children.length - 1);
    });

    it("leads the card body when it points left", () => {
      renderCard({ arrow: { ...arrow, side: "left" } });
      expect(arrowPosition()).toBe(0);
    });
  });
});
