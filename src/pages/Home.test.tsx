import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import Home from "./Home";

function renderHome() {
  return render(
    <MemoryRouter initialEntries={["/"]}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/diagram" element={<div data-testid="diagram-page" />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("Home", () => {
  it("renders title and subtitle", () => {
    renderHome();
    expect(screen.getByText("Catinaccio")).toBeInTheDocument();
    expect(screen.getByText("N2 Diagram Editor")).toBeInTheDocument();
  });

  it("renders New and Open buttons", () => {
    renderHome();
    expect(screen.getByRole("button", { name: "New" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open" })).toBeInTheDocument();
  });

  it("clicking New navigates to /diagram", async () => {
    renderHome();
    await userEvent.click(screen.getByRole("button", { name: "New" }));
    expect(screen.getByTestId("diagram-page")).toBeInTheDocument();
  });

  it("clicking Open navigates to /diagram", async () => {
    renderHome();
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    expect(screen.getByTestId("diagram-page")).toBeInTheDocument();
  });
});
