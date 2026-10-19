// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { afterEach, describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ViewControls from "./ViewControls";
import { resetPointerKind } from "../hooks/usePointerKind";
import type { SavedView } from "../utils/diagramFile";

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

  it("resets invalid text input on Enter", async () => {
    const { handlers } = renderControls(twoViews, null, { zoomLevel: 1 });
    const input = screen.getByRole("textbox", { name: "Zoom percentage" });

    await userEvent.clear(input);
    await userEvent.type(input, "abc{Enter}");
    expect(handlers.onZoomChange).not.toHaveBeenCalled();
    expect(input).toHaveValue("100");
  });

  it("glides home via onResetView when the home-view button is clicked", async () => {
    const { handlers } = renderControls(twoViews, null, { zoomLevel: 2 });
    await userEvent.click(screen.getByRole("button", { name: "Reset zoom" }));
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
  afterEach(() => resetPointerKind());

  it("hides a view's actions until hovered with a mouse", async () => {
    renderControls();
    await openPanel();
    expect(screen.getByLabelText("Rename Overview").parentElement).toHaveClass("opacity-0");
  });

  // A finger has no hover to reveal them with
  it("keeps a view's actions shown on touch", () => {
    renderControls();
    fireEvent.pointerDown(window, { pointerType: "touch" });
    fireEvent.click(screen.getByTestId("views-pill"));
    expect(screen.getByLabelText("Rename Overview").parentElement).not.toHaveClass("opacity-0");
  });

  it("renders the pill; the panel opens on click", async () => {
    renderControls();
    expect(screen.queryByTestId("views-panel")).not.toBeInTheDocument();
    await openPanel();
    expect(screen.getByTestId("views-panel")).toBeInTheDocument();
    expect(screen.getByText("Overview")).toBeInTheDocument();
    expect(screen.getByText("Aero detail")).toBeInTheDocument();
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

  it("shows an empty hint when there are no views", async () => {
    renderControls([]);
    await openPanel();
    expect(screen.getByText(/No views yet/)).toBeInTheDocument();
  });
});
