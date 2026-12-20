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

import { describe, it, expect, vi } from "vitest";
import { waitFor, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ViewControls from "./ViewControls";
import type { SavedView } from "../utils/diagramFile";

let rendererMenu = false;
vi.mock("../utils/desktop", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../utils/desktop")>()),
  hasRendererMenu: () => rendererMenu,
}));

const twoViews: SavedView[] = [
  { id: "view_1", name: "Overview", transform: { k: 1, x: 0, y: 0 }, collapsedIds: [] },
  { id: "view_2", name: "Aero detail", transform: { k: 2, x: -100, y: -50 }, collapsedIds: ["grp"] },
];

function renderControls(
  views: SavedView[] = twoViews,
  activeViewId: string | null = null,
  zoom: { zoomLevel?: number } = {},
) {
  const handlers = {
    onSave: vi.fn(),
    onLoad: vi.fn(),
    onUpdate: vi.fn(),
    onRename: vi.fn(),
    onDelete: vi.fn(),
    onZoomChange: vi.fn(),
    onResetView: vi.fn(),
    onFitToScreen: vi.fn(),
  };
  const utils = render(<ViewControls views={views} activeViewId={activeViewId} {...zoom} {...handlers} />);
  return { ...utils, handlers };
}

async function openPanel() {
  await userEvent.click(screen.getByTestId("views-pill"));
}

describe("ViewControls zoom", () => {
  it("calls onZoomChange when zoom in/out buttons are clicked", async () => {
    const { handlers } = renderControls(twoViews, null, { zoomLevel: 1 });
    await userEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(handlers.onZoomChange).toHaveBeenCalledWith(1.2);

    await userEvent.click(screen.getByRole("button", { name: "Zoom out" }));
    expect(handlers.onZoomChange).toHaveBeenCalledTimes(2);
  });

  it("accepts zoom percentage via text input on Enter", async () => {
    const { handlers } = renderControls(twoViews, null, { zoomLevel: 1 });
    const input = screen.getByRole("textbox", { name: "Zoom percentage" });
    expect(input).toHaveValue("100");

    await userEvent.clear(input);
    await userEvent.type(input, "200{Enter}");
    expect(handlers.onZoomChange).toHaveBeenCalledWith(2);
  });

  it("explains invalid zoom and allows correction", async () => {
    const { handlers } = renderControls(twoViews, null, { zoomLevel: 1 });
    const input = screen.getByRole("textbox", { name: "Zoom percentage" });

    await userEvent.clear(input);
    await userEvent.type(input, "0x50{Enter}");
    expect(handlers.onZoomChange).not.toHaveBeenCalled();
    expect(input).toBeInvalid();
    expect(input).toHaveAccessibleDescription(/30% to 500%/);
    await userEvent.keyboard("9");
    expect(input).toBeInvalid();
    await userEvent.tab();
    expect(input).toBeInvalid();
    await userEvent.click(input);
    await userEvent.keyboard("{Escape}");
    expect(input).toHaveValue("100");
    expect(input).toBeValid();
  });

  it("glides home via onResetView when the home-view button is clicked", async () => {
    const { handlers } = renderControls(twoViews, null, { zoomLevel: 2 });
    await userEvent.click(screen.getByRole("button", { name: "Actual size 1:1" }));
    expect(handlers.onResetView).toHaveBeenCalledOnce();
    expect(handlers.onZoomChange).not.toHaveBeenCalled();
  });

  it("calls onFitToScreen when fit button is clicked", async () => {
    const { handlers } = renderControls();
    await userEvent.click(screen.getByRole("button", { name: "Fit to screen" }));
    expect(handlers.onFitToScreen).toHaveBeenCalledOnce();
  });
});

describe("ViewControls views", () => {
  it("renders the pill; the panel opens on click", async () => {
    renderControls();
    expect(screen.queryByTestId("views-panel")).not.toBeInTheDocument();
    await openPanel();
    expect(screen.getByTestId("views-panel")).toBeInTheDocument();
    expect(screen.getByText("Overview")).toBeInTheDocument();
    expect(screen.getByText("Aero detail")).toBeInTheDocument();
  });

  it("moves focus inside, cancels a rename first, then returns focus on Escape", async () => {
    const { handlers } = renderControls();
    await openPanel();
    expect(screen.getByLabelText("Close")).toHaveFocus();
    await userEvent.click(screen.getByLabelText("Rename Overview"));
    await userEvent.keyboard("abc{Escape}");
    await waitFor(() => expect(screen.getByLabelText("Close")).toHaveFocus());
    expect(handlers.onRename).not.toHaveBeenCalled();
    await userEvent.keyboard("{Escape}");
    expect(screen.getByTestId("views-pill")).toHaveFocus();
    expect(screen.getByTestId("views-pill")).toHaveAttribute("aria-expanded", "false");
  });

  it("closes via the pill toggle and via the close button", async () => {
    renderControls();
    await openPanel();
    await userEvent.click(screen.getByTestId("views-pill"));
    expect(screen.queryByTestId("views-panel")).not.toBeInTheDocument();

    await openPanel();
    await userEvent.click(screen.getByLabelText("Close"));
    expect(screen.queryByTestId("views-panel")).not.toBeInTheDocument();
  });

  it("loads a view on click and stays open", async () => {
    const { handlers } = renderControls();
    await openPanel();
    await userEvent.click(screen.getByTestId("views-item-1"));
    expect(handlers.onLoad).toHaveBeenCalledWith("view_2");
    expect(screen.getByTestId("views-panel")).toBeInTheDocument();
  });

  it("highlights the active view", async () => {
    renderControls(twoViews, "view_2");
    await openPanel();
    expect(screen.getByTestId("views-item-1")).toHaveAttribute("aria-current");
    expect(screen.getByTestId("views-item-0")).not.toHaveAttribute("aria-current");
  });

  it("captures the current view immediately from the add row", async () => {
    const { handlers } = renderControls();
    await openPanel();
    await userEvent.click(screen.getByTestId("views-add-btn"));
    expect(handlers.onSave).toHaveBeenCalledOnce();
  });

  it("renames a view inline via the pencil", async () => {
    const { handlers } = renderControls();
    await openPanel();
    await userEvent.click(screen.getByLabelText("Rename Overview"));

    const input = screen.getByLabelText("View name") as HTMLInputElement;
    expect(input.value).toBe("Overview");
    await userEvent.clear(input);
    await userEvent.type(input, "Big picture{Enter}");
    expect(handlers.onRename).toHaveBeenCalledWith("view_1", "Big picture");
  });

  it("renames a view via double-click", async () => {
    renderControls();
    await openPanel();
    await userEvent.dblClick(screen.getByTestId("views-item-0"));
    expect(screen.getByLabelText("View name")).toHaveValue("Overview");
  });

  it("recaptures a view without loading it", async () => {
    const { handlers } = renderControls();
    await openPanel();
    await userEvent.click(screen.getByLabelText("Update Aero detail"));
    expect(handlers.onUpdate).toHaveBeenCalledWith("view_2");
    expect(handlers.onLoad).not.toHaveBeenCalled();
  });

  it("deletes a view without loading it", async () => {
    const { handlers } = renderControls();
    await openPanel();
    await userEvent.click(screen.getByLabelText("Delete Aero detail"));
    expect(handlers.onDelete).toHaveBeenCalledWith("view_2");
    expect(handlers.onLoad).not.toHaveBeenCalled();
  });

  it("shows digit shortcuts for the first nine views", async () => {
    renderControls();
    await openPanel();
    expect(screen.getByTestId("views-item-0")).toHaveTextContent("1");
    expect(screen.getByTestId("views-item-1")).toHaveTextContent("2");
  });

  it("offers only Add View when there are no views", async () => {
    renderControls([]);
    await openPanel();
    expect(screen.queryByText(/No views yet/)).not.toBeInTheDocument();
    expect(screen.getByTestId("views-add-btn")).toBeInTheDocument();
  });
});

// The pill's tooltips name the chord that works on the host in hand. Where the
// menu bar is drawn from the renderer's own description, that is the menu's
// chord; where the host has a View menu of its own, which zooms the whole
// window on the action key, it is Shift.
describe("camera shortcuts in the pill's tooltips", () => {
  const titles = () =>
    ["Zoom out", "Zoom in", "Actual size 1:1", "Fit to screen"].map((name) => screen.getByRole("button", { name }).getAttribute("title"));

  it("names the Shift chords where the host owns the menu bar", () => {
    Object.defineProperty(navigator, "platform", { value: "MacIntel", configurable: true });
    rendererMenu = false;
    renderControls();
    expect(titles()).toEqual(["Zoom out (⇧−)", "Zoom in (⇧+)", "Actual size (⇧0)", "Fit to screen (⇧1)"]);
    Object.defineProperty(navigator, "platform", { value: "", configurable: true });
  });

  it("names the menu's own chords where the renderer describes the menu bar", () => {
    Object.defineProperty(navigator, "platform", { value: "MacIntel", configurable: true });
    rendererMenu = true;
    renderControls();
    expect(titles()).toEqual(["Zoom out (⌘−)", "Zoom in (⌘+)", "Actual size (⌘0)", "Fit to screen (⇧1)"]);
    rendererMenu = false;
    Object.defineProperty(navigator, "platform", { value: "", configurable: true });
  });
});

// Where the toolbar stands in a strip on the left edge (iPhone Duo), the pill
// starts past it; everywhere else it keeps its corner.
describe("ViewControls beside a toolbar strip", () => {
  const handlers = () => ({
    onSave: vi.fn(),
    onLoad: vi.fn(),
    onUpdate: vi.fn(),
    onRename: vi.fn(),
    onDelete: vi.fn(),
  });

  it("keeps its corner where there is no strip", async () => {
    renderControls();
    expect(screen.getByTestId("view-controls").getAttribute("style")).toBeNull();
    await openPanel();
    expect(screen.getByTestId("views-panel").getAttribute("style")).toBeNull();
  });

  it("starts past the strip, with its flyout over the pill", async () => {
    render(<ViewControls views={twoViews} activeViewId={null} pillLeft={74} {...handlers()} />);
    const root = screen.getByTestId("view-controls");
    expect(root.style.left).toBe("74px");
    expect(root.style.marginLeft).toBe("0px");
    await openPanel();
    expect(screen.getByTestId("views-panel").style.left).toBe("0px");
  });

  it("hands its root to whoever lays chrome out around it", () => {
    const ref = { current: null as HTMLDivElement | null };
    render(<ViewControls views={twoViews} activeViewId={null} rootRef={ref} {...handlers()} />);
    expect(ref.current).toBe(screen.getByTestId("view-controls"));
  });
});
