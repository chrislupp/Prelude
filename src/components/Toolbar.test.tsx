import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import Toolbar from "./Toolbar";

function renderToolbar() {
  return render(
    <MemoryRouter>
      <Toolbar />
    </MemoryRouter>,
  );
}

describe("Toolbar", () => {
  it("renders all buttons", () => {
    renderToolbar();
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
          <Route path="/diagram" element={<Toolbar />} />
        </Routes>
      </MemoryRouter>,
    );

    await userEvent.click(screen.getByRole("button", { name: "Home" }));
    expect(screen.getByTestId("home-page")).toBeInTheDocument();
  });
});
