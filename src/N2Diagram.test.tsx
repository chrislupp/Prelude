import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import N2Diagram from "./N2Diagram";

function renderDiagram() {
  return render(
    <MemoryRouter>
      <N2Diagram />
    </MemoryRouter>,
  );
}

describe("N2Diagram", () => {
  it("renders an SVG element", () => {
    const { container } = renderDiagram();
    expect(container.querySelector("svg")).toBeInTheDocument();
  });

  it("SVG contains a background rect", () => {
    const { container } = renderDiagram();
    const rect = container.querySelector("svg > rect");
    expect(rect).toBeInTheDocument();
  });

  it("SVG contains a <g id='n2'> transform group", () => {
    const { container } = renderDiagram();
    const group = container.querySelector("svg > g#n2");
    expect(group).toBeInTheDocument();
  });

  it("diagram content is rendered inside the group", () => {
    const { container } = renderDiagram();
    const group = container.querySelector("svg > g#n2");
    expect(group).not.toBeNull();
    expect(group!.children.length).toBeGreaterThan(0);
  });

  it("renders a toolbar with all buttons", () => {
    renderDiagram();
    expect(screen.getByRole("button", { name: "Home" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Zoom in" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Zoom out" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Fit to screen" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Collapse all" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Expand all" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Export" })).toBeInTheDocument();
  });

  it("navigates to / when Home button is clicked", async () => {
    render(
      <MemoryRouter initialEntries={["/diagram"]}>
        <Routes>
          <Route path="/" element={<div data-testid="home-page" />} />
          <Route path="/diagram" element={<N2Diagram />} />
        </Routes>
      </MemoryRouter>,
    );

    await userEvent.click(screen.getByRole("button", { name: "Home" }));
    expect(screen.getByTestId("home-page")).toBeInTheDocument();
  });
});
