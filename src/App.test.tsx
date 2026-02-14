import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import Home from "./Home";
import N2Diagram from "./N2Diagram";

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/diagram" element={<N2Diagram />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("App routing", () => {
  it("renders Home page at /", () => {
    renderAt("/");
    expect(screen.getByText("Catinaccio")).toBeInTheDocument();
  });

  it("renders N2Diagram at /diagram", () => {
    const { container } = renderAt("/diagram");
    expect(container.querySelector("svg")).toBeInTheDocument();
  });
});
