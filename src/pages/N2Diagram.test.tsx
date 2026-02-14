import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { DiagramProvider } from "../context/DiagramContext";
import N2Diagram from "./N2Diagram";

function renderDiagram() {
  return render(
    <MemoryRouter>
      <DiagramProvider>
        <N2Diagram />
      </DiagramProvider>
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
});
