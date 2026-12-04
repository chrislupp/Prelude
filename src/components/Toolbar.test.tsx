// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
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
  it("renders all buttons", () => {
    renderToolbar();
    expect(screen.getByRole("button", { name: "Home" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Types" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pan" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit" })).toBeInTheDocument();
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
    expect(screen.getByTestId("problems-badge").className).toContain("bg-error-solid");
  });

  it("shows as pressed while the panel is open", () => {
    renderWith({ onProblems: () => {}, problemsOpen: true });
    expect(screen.getByRole("button", { name: "Problems" })).toHaveAttribute("aria-pressed", "true");
  });
});

// A window too short for the whole strip: an 11-inch iPad on its side, or a
// small desktop window. jsdom lays nothing out, so the band and the buttons
// are given heights.
describe("Toolbar overflow", () => {
  function layout(bandHeight: number, buttonSize = 44) {
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(function (this: HTMLElement) {
      return this.className.includes("bottom-[5.75rem]") ? bandHeight : 0;
    });
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
      if (this.tagName === "BUTTON") return buttonSize;
      return this.tagName === "HR" ? 1 : 0;
    });
  }
  afterEach(() => vi.restoreAllMocks());

  const names = () =>
    screen
      .getAllByRole("button")
      .map((b) => b.getAttribute("aria-label"));

  it("shows every button where they fit", () => {
    layout(900);
    render(
      <MemoryRouter>
        <Toolbar onProblems={() => {}} />
      </MemoryRouter>,
    );
    expect(screen.queryByTestId("toolbar-more")).not.toBeInTheDocument();
    expect(names()).toHaveLength(12);
  });

  it("moves the least-used buttons into More, and never a tool", () => {
    // Twelve 44px buttons and three rules need 531px. With Settings and
    // Types gone and More in their place it is 487px, which this band holds.
    layout(490);
    render(
      <MemoryRouter>
        <Toolbar onProblems={() => {}} />
      </MemoryRouter>,
    );
    expect(names()).toEqual(["Home", "Pan", "Edit", "Edit connections", "Edit processes", "Undo", "Redo", "Save", "Export", "Problems", "More"]);
  });

  it("opens More as a menu of the buttons that left, and runs one", async () => {
    layout(490);
    const onSettings = vi.fn();
    render(
      <MemoryRouter>
        <Toolbar onProblems={() => {}} onSettings={onSettings} />
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByTestId("toolbar-more"));
    const menu = screen.getByTestId("toolbar-more-menu");
    expect(within(menu).getAllByRole("menuitem").map((i) => i.textContent)).toEqual(["Types", "Settings"]);
    await userEvent.click(within(menu).getByRole("menuitem", { name: "Settings" }));
    expect(onSettings).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("toolbar-more-menu")).not.toBeInTheDocument();
  });

  it("closes the menu on Escape", async () => {
    layout(480);
    render(
      <MemoryRouter>
        <Toolbar />
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByTestId("toolbar-more"));
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByTestId("toolbar-more-menu")).not.toBeInTheDocument();
  });

  it("keeps the current tool on the strip however short the window", () => {
    layout(120);
    render(
      <MemoryRouter>
        <Toolbar activeMode="export" />
      </MemoryRouter>,
    );
    for (const tool of ["Pan", "Edit", "Edit connections", "Edit processes", "Export"]) {
      expect(screen.getByRole("button", { name: tool })).toBeInTheDocument();
    }
  });
});
