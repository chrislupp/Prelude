// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route } from "react-router";
import Toolbar from "./Toolbar";

function renderToolbar() {
  return render(
    <MemoryRouter>
      <Toolbar />
    </MemoryRouter>,
  );
}

describe("Toolbar", () => {
  it("splits into two columns, modes and history, when wrapped", () => {
    render(
      <MemoryRouter>
        <Toolbar wrapped />
      </MemoryRouter>,
    );
    expect(screen.getByTestId("toolbar")).toHaveClass("flex-row");
    const modes = screen.getByTestId("toolbar-modes");
    const history = screen.getByTestId("toolbar-history");
    expect(modes).toHaveClass("flex-col");
    expect(modes).toContainElement(screen.getByRole("button", { name: "Edit processes" }));
    expect(history).toHaveClass("flex-col");
    expect(history).toContainElement(screen.getByRole("button", { name: "Undo" }));
    expect(history).toContainElement(screen.getByRole("button", { name: "Settings" }));
  });

  it("keeps one column when not wrapped", () => {
    renderToolbar();
    expect(screen.getByTestId("toolbar")).toHaveClass("flex-col");
    expect(screen.getByTestId("toolbar-modes")).toHaveClass("contents");
    expect(screen.getByTestId("toolbar-history")).toHaveClass("contents");
  });

  it("renders all buttons", () => {
    renderToolbar();
    expect(screen.getByRole("button", { name: "Home" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Types" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pan" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Select" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit connections" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Export" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Settings" })).toBeInTheDocument();
  });

  it("does not host the zoom controls (they live in ViewControls)", () => {
    renderToolbar();
    expect(screen.queryByRole("button", { name: "Zoom" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Fit to screen" })).not.toBeInTheDocument();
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

describe("Toolbar problems button", () => {
  const renderWith = (props: Parameters<typeof Toolbar>[0]) =>
    render(
      <MemoryRouter>
        <Toolbar {...props} />
      </MemoryRouter>,
    );

  it("is only drawn where there is a panel to open", () => {
    renderWith({});
    expect(screen.queryByRole("button", { name: "Problems" })).toBeNull();
  });

  it("names its chord the way this keyboard writes it", () => {
    renderWith({ onProblems: () => {} });
    const button = screen.getByRole("button", { name: "Problems" });
    expect(button.getAttribute("title")).toMatch(/^Problems \((⇧⌘M|Ctrl\+Shift\+M)\)$/);
    expect(button).toHaveAttribute("aria-keyshortcuts");
  });

  it("badges errors and warnings in the color of the worst", () => {
    const { rerender } = renderWith({ onProblems: () => {}, problemCounts: { error: 0, warning: 0 } });
    expect(screen.queryByTestId("problems-badge")).toBeNull();
    rerender(
      <MemoryRouter>
        <Toolbar onProblems={() => {}} problemCounts={{ error: 0, warning: 3 }} />
      </MemoryRouter>,
    );
    expect(screen.getByTestId("problems-badge")).toHaveTextContent("3");
    expect(screen.getByTestId("problems-badge").className).toContain("bg-warning-500");
    rerender(
      <MemoryRouter>
        <Toolbar onProblems={() => {}} problemCounts={{ error: 1, warning: 3 }} />
      </MemoryRouter>,
    );
    expect(screen.getByTestId("problems-badge")).toHaveTextContent("4");
    expect(screen.getByTestId("problems-badge").className).toContain("bg-error-500");
  });

  it("shows as pressed while the panel is open", () => {
    renderWith({ onProblems: () => {}, problemsOpen: true });
    expect(screen.getByRole("button", { name: "Problems" })).toHaveAttribute("aria-pressed", "true");
  });
});
