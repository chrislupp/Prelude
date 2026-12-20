/*
    Prelude: An augmented N2 diagram editor for multidisciplinary design
    optimization

    SPDX-License-Identifier: Apache-2.0
    Copyright 2026 Christopher Lupp

    Licensed under the Apache License, Version 2.0 (the "License");
    you may not use this file except in compliance with the License.
    You may obtain a copy of the License at

        http://www.apache.org/licenses/LICENSE-2.0

    Unless required by applicable law or agreed to in writing, software
    distributed under the License is distributed on an "AS IS" BASIS,
    WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
    See the License for the specific language governing permissions and
    limitations under the License.

    Distribution A: This work has been cleared for public release, distribution
    unlimited, case number: AFRL-2026-2487.

    The views expressed are those of the authors and do not reflect the
    official guidance or position of the United States Government, the
    Department of Defense or of the United States Air Force.

    Statement from DoD: The Appearance of external hyperlinks does not
    constitute endorsement by the United States Department of Defense (DoD) of
    the linked websites, of the information, products, or services contained
    therein. The DoD does not exercise any editorial, security, or other
    control over the information you may find at these locations.
*/

import { describe, it, expect, vi, afterEach } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route } from "react-router";
import { ThemeProvider } from "../context/ThemeContext";
import Toolbar from "./Toolbar";

function renderToolbar() {
  return render(
    <MemoryRouter>
      <Toolbar />
    </MemoryRouter>,
  );
}

describe("Toolbar", () => {
  it("shows optional captions only on the tool column, preserving accessible names", () => {
    localStorage.setItem("prelude-toolbar-labels", "true");
    render(<MemoryRouter><ThemeProvider><Toolbar /></ThemeProvider></MemoryRouter>);
    localStorage.removeItem("prelude-toolbar-labels");
    expect(screen.getByRole("button", { name: "Edit connections" })).toHaveTextContent("Connections");
    expect(screen.getByRole("button", { name: "Home" })).toHaveTextContent(/^$/);
    expect(screen.getByRole("button", { name: "Save" })).toHaveTextContent(/^$/);
  });

  it("renders all buttons", () => {
    renderToolbar();
    expect(screen.getByRole("button", { name: "Home" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Types" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pan" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit connections" })).toBeInTheDocument();
    expect(within(screen.getByTestId("toolbar")).queryByRole("button", { name: /^(Home|Save|Undo|Redo)$/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Export" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Settings" })).toBeInTheDocument();
  });

  it("keeps document actions beside the name with a single unsaved indicator", async () => {
    const onHome = vi.fn(), onSave = vi.fn(), onUndo = vi.fn(), onRedo = vi.fn();
    const props = { documentName: "Wing", onHome, onSave, onUndo, onRedo, canUndo: true, canRedo: true };
    const { rerender } = render(<MemoryRouter><Toolbar {...props} dirty /></MemoryRouter>);
    const chip = within(screen.getByTestId("document-chip"));
    expect(chip.getByText("Wing")).toBeInTheDocument();
    expect(chip.getByRole("img", { name: "Unsaved changes" })).toBeInTheDocument();
    const buttons = chip.getAllByRole("button");
    expect(buttons.map(b => b.getAttribute("aria-label"))).toEqual(["Home", "Save", "Undo", "Redo"]);
    expect(buttons[0].compareDocumentPosition(chip.getByText("Wing")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    for (const button of buttons) {
      expect(button).toHaveAttribute("aria-keyshortcuts");
      await userEvent.click(button);
    }
    for (const action of [onHome, onSave, onUndo, onRedo]) expect(action).toHaveBeenCalledOnce();
    rerender(<MemoryRouter><Toolbar {...props} activeMode="export" /></MemoryRouter>);
    expect(chip.queryByRole("img")).toBeNull();
    expect(chip.getAllByRole("button")).toEqual(buttons);
    expect(within(screen.getByTestId("toolbar")).getByRole("button", { name: "Export" })).toHaveAttribute("aria-pressed", "true");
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
    within(screen.getByTestId("toolbar"))
      .getAllByRole("button")
      .map((b) => b.getAttribute("aria-label"));

  it("fits all eight buttons and two dividers with Export directly below Processes", () => {
    layout(8 * 44 + 2);
    render(
      <MemoryRouter>
        <Toolbar onProblems={() => {}} />
      </MemoryRouter>,
    );
    expect(screen.queryByTestId("toolbar-more")).not.toBeInTheDocument();
    expect(names()).toHaveLength(8);
    const exportButton = screen.getByRole("button", { name: "Export" });
    expect(exportButton.previousElementSibling).toBe(screen.getByRole("button", { name: "Edit processes" }));
    expect(exportButton.nextElementSibling).toHaveRole("separator");
    expect(exportButton.nextElementSibling?.nextElementSibling).toBe(screen.getByRole("button", { name: "Problems" }));
  });

  it("moves the least-used buttons into More, and never a tool", () => {
    // Eight buttons and two rules need 354px. Moving Types and Settings
    // into More leaves seven buttons and one rule.
    layout(320);
    render(
      <MemoryRouter>
        <Toolbar onProblems={() => {}} />
      </MemoryRouter>,
    );
    expect(within(screen.getByTestId("document-chip")).getByRole("button", { name: "Home" })).toBeVisible();
    expect(names()).toEqual(["Pan", "Edit", "Edit connections", "Edit processes", "Export", "Problems", "More"]);
  });

  it("opens More as a menu of the buttons that left, and runs one", async () => {
    layout(320);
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

  it("opens More from either end and returns focus without passing Escape to the editor", async () => {
    layout(320);
    render(<MemoryRouter><Toolbar onProblems={() => {}} /></MemoryRouter>);
    vi.spyOn(HTMLElement.prototype, "getClientRects").mockReturnValue([{}] as unknown as DOMRectList);
    const trigger = screen.getByRole("button", { name: "More" });
    trigger.focus();
    await userEvent.keyboard("{ArrowUp}");
    expect(screen.getByRole("menuitem", { name: "Settings" })).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}");
    expect(screen.getByRole("menuitem", { name: "Types" })).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    expect(trigger).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}");
    expect(screen.getByRole("menuitem", { name: "Types" })).toHaveFocus();
    await userEvent.tab({ shift: true });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(screen.getByRole("button", { name: "Problems" })).toHaveFocus();
  });

  it("closes the menu on Escape", async () => {
    layout(280);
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

describe("Toolbar wired to the editor service", () => {
  it("disables every button while the editor cannot take a command", () => {
    render(
      <MemoryRouter>
        <Toolbar enabled={false} canUndo canRedo onProblems={() => {}} />
      </MemoryRouter>,
    );
    for (const button of screen.getAllByRole("button")) expect(button).toBeDisabled();
  });

  it("leaves an enabled button's classes as they are", () => {
    render(
      <MemoryRouter>
        <Toolbar />
      </MemoryRouter>,
    );
    expect(screen.getByRole("button", { name: "Home" }).className).not.toContain("disabled:");
  });

  it("disables Save alone when there is nothing it can save", () => {
    render(
      <MemoryRouter>
        <Toolbar canSave={false} />
      </MemoryRouter>,
    );
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Home" })).toBeEnabled();
  });

  it("opens the Library's types itself, or through the handler it is given", async () => {
    render(
      <MemoryRouter initialEntries={["/diagram"]}>
        <Routes>
          <Route path="/library" element={<div data-testid="library-page" />} />
          <Route path="/diagram" element={<Toolbar />} />
        </Routes>
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Types" }));
    expect(screen.getByTestId("library-page")).toBeInTheDocument();
  });

  it("hands Types to the handler when there is one", async () => {
    const onTypes = vi.fn();
    render(
      <MemoryRouter>
        <Toolbar onTypes={onTypes} />
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Types" }));
    expect(onTypes).toHaveBeenCalledTimes(1);
  });
});

// The phone fallback on an iPhone Duo, whose native bars did not mount: the
// tools stand in the strip the device keeps along one edge.
describe("Toolbar in a strip", () => {
  const right = { side: "right" as const, systemTop: 124, systemBottom: 0 };
  const renderStrip = (props: Parameters<typeof Toolbar>[0] = {}) =>
    render(
      <MemoryRouter>
        <Toolbar strip={right} onProblems={() => {}} {...props} />
      </MemoryRouter>,
    );
  const names = (el: HTMLElement) => Array.from(el.querySelectorAll("button")).map((b) => b.getAttribute("aria-label"));
  /** Lays the strip's groups out in a strip `height` tall, 48pt a button. */
  const layout = (height: number) =>
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const id = this.dataset.testid;
      const size = this.querySelectorAll(":scope > button").length * 48;
      const top = id === "toolbar-strip-bottom" ? height - size : 0;
      const box = id?.startsWith("toolbar-strip") ? { top, height: size } : { top: 0, height: 0 };
      return { ...box, left: 0, width: 50, right: 50, bottom: box.top + box.height, x: 0, y: box.top, toJSON: () => ({}) } as DOMRect;
    });

  afterEach(() => vi.restoreAllMocks());

  it("puts Home, Save and More at the top and the tools at the bottom", () => {
    renderStrip();
    expect(names(screen.getByTestId("toolbar-strip-top"))).toEqual(["Home", "Save", "More"]);
    expect(names(screen.getByTestId("toolbar-strip-bottom"))).toEqual(["Pan", "Edit", "Edit connections", "Edit processes", "Problems"]);
  });

  it("draws its groups as opaque plates", () => {
    renderStrip();
    for (const id of ["toolbar-strip-top", "toolbar-strip-bottom"]) {
      const group = screen.getByTestId(id);
      expect(group.className).toContain("shadow-float");
      expect(group.className).toContain("bg-chrome-900");
      expect(group.className).not.toMatch(/backdrop-blur|bg-chrome-900\/95|shadow-2xl/);
    }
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
    const menu = screen.getByTestId("toolbar-more-menu");
    expect(within(menu).getAllByRole("menuitem").map((b) => b.textContent)).toEqual(["Undo", "Redo", "Export", "Types", "Settings"]);
    await userEvent.click(within(menu).getByRole("menuitem", { name: "Settings" }));
    expect(onSettings).toHaveBeenCalledTimes(1);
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

  it("moves tools into More, processes first, when the groups would meet", async () => {
    // 3 + 5 buttons need 384pt; 3 + 3 need 288, which a 320pt strip holds with its 16pt gap
    layout(280);
    renderStrip();
    expect(names(screen.getByTestId("toolbar-strip-top"))).toEqual(["Home", "Save", "More"]);
    expect(names(screen.getByTestId("toolbar-strip-bottom"))).toEqual(["Pan", "Edit", "Problems"]);
    await userEvent.click(screen.getByRole("button", { name: "More" }));
    expect(within(screen.getByTestId("toolbar-more-menu")).getAllByRole("menuitem").map((b) => b.textContent)).toEqual([
      "Edit connections",
      "Edit processes",
      "Undo",
      "Redo",
      "Export",
      "Types",
      "Settings",
    ]);
  });

  // Otherwise nothing in the strip would say which mode is on
  it("gives More the solid key, and lights the row inside, when the current mode is there", () => {
    renderStrip({ activeMode: "export" });
    const more = screen.getByRole("button", { name: "More" });
    expect(more.className).toContain("bg-accent-solid");
    fireEvent.click(more);
    expect(screen.getByRole("menuitem", { name: "Export" }).className).toContain("text-accent-300");
    expect(screen.getByRole("menuitem", { name: "Settings" }).className).not.toContain("text-accent-300");
  });

  it("only tints More while it is open over no current mode", () => {
    renderStrip({ activeMode: "pan" });
    const more = screen.getByRole("button", { name: "More" });
    expect(more.className).not.toContain("bg-accent-solid");
    fireEvent.click(more);
    expect(more.className).toContain("bg-accent-500/15");
  });
});
