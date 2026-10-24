// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { afterEach, describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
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

describe("Toolbar in a strip", () => {
  const right = { side: "right" as const, systemTop: 124, systemBottom: 0 };
  const renderStrip = (props: Parameters<typeof Toolbar>[0] = {}) =>
    render(
      <MemoryRouter>
        <Toolbar strip={right} onProblems={() => {}} {...props} />
      </MemoryRouter>,
    );
  const names = (el: HTMLElement) => Array.from(el.querySelectorAll("button")).map((b) => b.getAttribute("aria-label"));

  afterEach(() => vi.restoreAllMocks());

  it("puts navigation and actions at the top and the tools at the bottom", () => {
    renderStrip();
    expect(names(screen.getByTestId("toolbar-strip-top"))).toEqual(["Home", "Undo", "Redo", "Save", "More"]);
    expect(names(screen.getByTestId("toolbar-strip-bottom"))).toEqual(["Pan", "Select", "Edit connections", "Edit processes", "Problems"]);
    expect(screen.queryByTestId("toolbar")).toBeNull();
  });

  // Centered on the status items' axis, 6pt inward of the strip's midpoint
  it("stands in the system's strip, beneath its status items", () => {
    renderStrip();
    const top = screen.getByTestId("toolbar-strip-top").parentElement!;
    expect(top.style.right).toBe("12px");
    expect(top.style.width).toBe("calc(var(--safe-right) - 12px)");
    expect(top.style.top).toBe("132px");
    expect(top).toHaveAttribute("data-tooltip-side", "left");
  });

  it("stands clear of items at the foot of the strip", () => {
    renderStrip({ strip: { side: "right", systemTop: 0, systemBottom: 82 } });
    expect(screen.getByTestId("toolbar-strip-top").parentElement!.style.top).toBe("8px");
    expect(screen.getByTestId("toolbar-strip-bottom").parentElement!.style.bottom).toBe("94px");
  });

  it("keeps to the same edge where the app draws the strip", () => {
    renderStrip({ strip: { side: "left", systemTop: null, systemBottom: null } });
    const bottom = screen.getByTestId("toolbar-strip-bottom").parentElement!;
    expect(bottom.style.left).toContain("--safe-left");
    expect(bottom).toHaveAttribute("data-tooltip-side", "right");
  });

  it("holds the rest in More, as named rows that close it once chosen", async () => {
    const onSettings = vi.fn();
    renderStrip({ onSettings });
    expect(screen.queryByTestId("toolbar-more-menu")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "More" }));
    const menu = screen.getByRole("menu");
    expect(Array.from(menu.querySelectorAll('[role="menuitem"]')).map((b) => b.textContent)).toEqual(["Export", "Element Types", "Settings"]);
    await userEvent.click(screen.getByRole("menuitem", { name: "Settings" }));
    expect(onSettings).toHaveBeenCalled();
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("closes More on Escape and on a tap elsewhere", async () => {
    renderStrip();
    await userEvent.click(screen.getByRole("button", { name: "More" }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "More" }));
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  // A strip with room for Undo but not Redo still moves both: one without the other reads as missing
  it("moves Undo and Redo into More together", () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const id = this.dataset.testid;
      const height = this.querySelectorAll(":scope > button").length * 48;
      const top = id === "toolbar-strip-bottom" ? 470 - height : 0;
      const box = id?.startsWith("toolbar-strip") ? { top, height } : { top: 0, height: 0 };
      return { ...box, left: 0, width: 50, right: 50, bottom: box.top + box.height, x: 0, y: box.top, toJSON: () => ({}) } as DOMRect;
    });
    renderStrip();
    // 5 + 5 buttons need 480 pt; 4 + 5 would fit, but Undo leaves with Redo
    expect(names(screen.getByTestId("toolbar-strip-top"))).toEqual(["Home", "Save", "More"]);
    expect(names(screen.getByTestId("toolbar-strip-bottom"))).toEqual(["Pan", "Select", "Edit connections", "Edit processes", "Problems"]);
  });

  it("moves tools into More, Undo and Redo first, when the groups would meet", async () => {
    // A strip 300 pt tall: the groups touch until two tools have moved out
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const id = this.dataset.testid;
      const count = this.querySelectorAll(":scope > button").length;
      const height = count * 48;
      const top = id === "toolbar-strip-top" ? 0 : id === "toolbar-strip-bottom" ? 300 - height : 0;
      const box = id?.startsWith("toolbar-strip") ? { top, height } : { top: 0, height: 0 };
      return { ...box, left: 0, width: 50, right: 50, bottom: box.top + box.height, x: 0, y: box.top, toJSON: () => ({}) } as DOMRect;
    });
    renderStrip();
    // 5 + 5 buttons need 480 pt; Redo and Undo leave, then 3 + 5 need 384, then 3 + 4 = 336, then 3 + 3 = 288 still meets the 16 pt gap
    expect(names(screen.getByTestId("toolbar-strip-top"))).toEqual(["Home", "Save", "More"]);
    expect(names(screen.getByTestId("toolbar-strip-bottom"))).toEqual(["Pan", "Select", "Problems"]);
    await userEvent.click(screen.getByRole("button", { name: "More" }));
    expect(Array.from(screen.getByRole("menu").querySelectorAll('[role="menuitem"]')).map((b) => b.textContent)).toEqual([
      "Undo",
      "Redo",
      "Edit Connections",
      "Edit Processes",
      "Export",
      "Element Types",
      "Settings",
    ]);
  });

  // Otherwise nothing in the strip would say which mode is on
  it("lights More, and the row inside, when the current mode has moved there", () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const id = this.dataset.testid;
      const height = this.querySelectorAll(":scope > button").length * 48;
      const top = id === "toolbar-strip-bottom" ? 300 - height : 0;
      const box = id?.startsWith("toolbar-strip") ? { top, height } : { top: 0, height: 0 };
      return { ...box, left: 0, width: 50, right: 50, bottom: box.top + box.height, x: 0, y: box.top, toJSON: () => ({}) } as DOMRect;
    });
    renderStrip({ activeMode: "processes" });
    const more = screen.getByRole("button", { name: "More" });
    expect(more.className).toContain("text-accent");
    fireEvent.click(more);
    expect(screen.getByRole("menuitem", { name: "Edit processes" }).className).toContain("text-accent-300");
    expect(screen.getByRole("menuitem", { name: "Export" }).className).not.toContain("text-accent-300");
  });
});
