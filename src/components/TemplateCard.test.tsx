// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { N2Template } from "mdo-n2";
import TemplateCard from "./TemplateCard";

function makeTemplate(inputs = ["velocity"], outputs = ["drag", "lift"]): N2Template {
  const tmpl = new N2Template("aero_solver", "Aero Solver", "solver");
  tmpl.inputs = inputs;
  tmpl.outputs = outputs;
  return tmpl;
}

function renderCard(props: Partial<React.ComponentProps<typeof TemplateCard>> = {}) {
  const merged = { template: makeTemplate(), onOpen: vi.fn(), ...props };
  const view = render(<TemplateCard {...merged} />);
  return { ...view, ...merged };
}

/** Index of the arrow rail among the card's direct children. */
function arrowPosition() {
  const card = screen.getByTestId("template-card");
  return [...card.children].indexOf(screen.getByTestId("arrow"));
}

describe("TemplateCard", () => {
  it("shows the name, type, and ports at a glance", () => {
    renderCard();

    expect(screen.getByTestId("template-card-name")).toHaveTextContent("Aero Solver");
    expect(screen.getByTestId("template-card-type")).toHaveTextContent("Solver");
    expect(screen.getByText("velocity")).toBeInTheDocument();
    expect(screen.getByText("drag")).toBeInTheDocument();
    expect(screen.getByText("lift")).toBeInTheDocument();
  });

  it("opens the detail modal when the body is clicked", async () => {
    const { onOpen } = renderCard();

    const body = screen.getByTestId("template-card-open");
    expect(body).toHaveAttribute("aria-label", "Show details for Aero Solver");
    await userEvent.click(body);
    expect(onOpen).toHaveBeenCalledOnce();
  });

  it("carries no secondary actions — those live in the modal", () => {
    renderCard();
    // Only the card body itself is interactive when there is no arrow.
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });

  describe("port lines", () => {
    it("collapses the ports past the third into a +N chip", () => {
      renderCard({ template: makeTemplate(["a", "b", "c", "d", "e"], ["f"]) });

      expect(screen.getByText("a")).toBeInTheDocument();
      expect(screen.getByText("c")).toBeInTheDocument();
      expect(screen.queryByText("d")).toBeNull();

      const more = screen.getByTestId("template-card-more-in");
      expect(more).toHaveTextContent("+2");
      // The hidden names are still reachable without opening the modal.
      expect(more).toHaveAttribute("title", "d, e");
    });

    it("shows no +N chip when everything fits", () => {
      renderCard({ template: makeTemplate(["a", "b", "c"], ["d"]) });
      expect(screen.queryByTestId("template-card-more-in")).toBeNull();
      expect(screen.queryByTestId("template-card-more-out")).toBeNull();
    });

    it("counts inputs and outputs independently", () => {
      renderCard({ template: makeTemplate(["a"], ["b", "c", "d", "e"]) });
      expect(screen.queryByTestId("template-card-more-in")).toBeNull();
      expect(screen.getByTestId("template-card-more-out")).toHaveTextContent("+1");
    });

    it("keeps both lines present when one direction has no ports, so cards stay level", () => {
      renderCard({ template: makeTemplate(["x"], []) });
      expect(screen.getAllByText("—")).toHaveLength(1);
      expect(screen.getByText("In")).toBeInTheDocument();
      expect(screen.getByText("Out")).toBeInTheDocument();
    });

    // Every built-in optimizer has no ports; two dashes said nothing.
    it("drops both lines when the type has no ports at all", () => {
      renderCard({ template: makeTemplate([], []) });
      expect(screen.queryByText("—")).toBeNull();
      expect(screen.queryByText("In")).toBeNull();
    });
  });

  it("renders the instance count only when it is above zero", () => {
    const { rerender } = renderCard({ instanceCount: 0 });
    expect(screen.queryByTestId("template-card-instances")).toBeNull();

    rerender(<TemplateCard template={makeTemplate()} onOpen={vi.fn()} instanceCount={1} />);
    expect(screen.getByTestId("template-card-instances")).toHaveAttribute("title", "Used by 1 element");

    rerender(<TemplateCard template={makeTemplate()} onOpen={vi.fn()} instanceCount={3} />);
    expect(screen.getByTestId("template-card-instances")).toHaveAttribute("title", "Used by 3 elements");
  });

  it("renders a badge when given one", () => {
    renderCard({ badge: "Read-only" });
    expect(screen.getByTestId("template-card-badge")).toHaveTextContent("Read-only");
  });

  it("marks a freshly added card so it can flash", () => {
    const { rerender } = renderCard();
    expect(screen.getByTestId("template-card")).not.toHaveAttribute("data-new");

    rerender(<TemplateCard template={makeTemplate()} onOpen={vi.fn()} isNew />);
    expect(screen.getByTestId("template-card")).toHaveAttribute("data-new", "true");
  });

  describe("arrow rail", () => {
    const arrow = { label: "Move", onClick: vi.fn(), testId: "arrow" };

    it("is absent unless an arrow is given", () => {
      renderCard();
      expect(screen.queryByTestId("arrow")).toBeNull();
    });

    it("calls onClick without opening the detail modal", async () => {
      const onClick = vi.fn();
      const { onOpen } = renderCard({
        arrow: { side: "right", label: "Add Aero Solver to the diagram", onClick, testId: "arrow" },
      });

      const rail = screen.getByTestId("arrow");
      expect(rail).toHaveAttribute("aria-label", "Add Aero Solver to the diagram");
      expect(rail).toHaveAttribute("title", "Add Aero Solver to the diagram");

      await userEvent.click(rail);
      expect(onClick).toHaveBeenCalledOnce();
      expect(onOpen).not.toHaveBeenCalled();
    });

    it("trails the card body when it points right", () => {
      renderCard({ arrow: { ...arrow, side: "right" } });
      expect(arrowPosition()).toBe(screen.getByTestId("template-card").children.length - 1);
    });

    it("leads the card body when it points left", () => {
      renderCard({ arrow: { ...arrow, side: "left" } });
      expect(arrowPosition()).toBe(0);
    });

    it("draws a trash can instead of an arrow when the action deletes", () => {
      const { rerender } = renderCard({ arrow: { ...arrow, side: "left" } });
      const polylinePoints = () =>
        [...screen.getByTestId("arrow").querySelectorAll("polyline")].map((p) =>
          p.getAttribute("points"),
        );
      expect(polylinePoints()).toEqual(["12 5 5 12 12 19"]);

      rerender(
        <TemplateCard
          template={makeTemplate()}
          onOpen={vi.fn()}
          arrow={{ ...arrow, side: "left", variant: "trash" }}
        />,
      );
      expect(polylinePoints()).toEqual(["3 6 5 6 21 6"]);
    });
  });
});
