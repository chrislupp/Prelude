import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ViewsPanel from "./ViewsPanel";
import type { SavedView } from "../utils/diagramFile";

const twoViews: SavedView[] = [
  { id: "view_1", name: "Overview", transform: { k: 1, x: 0, y: 0 }, collapsedIds: [] },
  { id: "view_2", name: "Aero detail", transform: { k: 2, x: -100, y: -50 }, collapsedIds: ["grp"] },
];

function renderPanel(views: SavedView[] = twoViews) {
  const handlers = {
    onSave: vi.fn(),
    onLoad: vi.fn(),
    onRename: vi.fn(),
    onDelete: vi.fn(),
  };
  const utils = render(<ViewsPanel views={views} {...handlers} />);
  return { ...utils, handlers };
}

describe("ViewsPanel", () => {
  it("renders the pill; the panel opens on click", async () => {
    renderPanel();
    expect(screen.queryByTestId("views-panel")).not.toBeInTheDocument();
    await userEvent.click(screen.getByTestId("views-pill"));
    expect(screen.getByTestId("views-panel")).toBeInTheDocument();
    expect(screen.getByText("Overview")).toBeInTheDocument();
    expect(screen.getByText("Aero detail")).toBeInTheDocument();
  });

  it("loads a view on click and closes when unpinned", async () => {
    const { handlers } = renderPanel();
    await userEvent.click(screen.getByTestId("views-pill"));
    await userEvent.click(screen.getByTestId("views-item-1"));
    expect(handlers.onLoad).toHaveBeenCalledWith("view_2");
    expect(screen.queryByTestId("views-panel")).not.toBeInTheDocument();
  });

  it("stays open across loads when pinned", async () => {
    const { handlers } = renderPanel();
    await userEvent.click(screen.getByTestId("views-pill"));
    await userEvent.click(screen.getByTestId("views-pin-btn"));
    await userEvent.click(screen.getByTestId("views-item-0"));
    expect(handlers.onLoad).toHaveBeenCalledWith("view_1");
    expect(screen.getByTestId("views-panel")).toBeInTheDocument();
  });

  it("saves the current view with a typed name", async () => {
    const { handlers } = renderPanel();
    await userEvent.click(screen.getByTestId("views-pill"));
    await userEvent.click(screen.getByTestId("views-add-btn"));

    const input = screen.getByLabelText("View name") as HTMLInputElement;
    expect(input.value).toBe("View 3");
    await userEvent.clear(input);
    await userEvent.type(input, "Struct focus{Enter}");
    expect(handlers.onSave).toHaveBeenCalledWith("Struct focus");
  });

  it("renames a view inline", async () => {
    const { handlers } = renderPanel();
    await userEvent.click(screen.getByTestId("views-pill"));
    await userEvent.click(screen.getByLabelText("Rename Overview"));

    const input = screen.getByLabelText("View name") as HTMLInputElement;
    expect(input.value).toBe("Overview");
    await userEvent.clear(input);
    await userEvent.type(input, "Big picture{Enter}");
    expect(handlers.onRename).toHaveBeenCalledWith("view_1", "Big picture");
  });

  it("deletes a view without loading it", async () => {
    const { handlers } = renderPanel();
    await userEvent.click(screen.getByTestId("views-pill"));
    await userEvent.click(screen.getByLabelText("Delete Aero detail"));
    expect(handlers.onDelete).toHaveBeenCalledWith("view_2");
    expect(handlers.onLoad).not.toHaveBeenCalled();
  });

  it("shows digit shortcuts for the first nine views", async () => {
    renderPanel();
    await userEvent.click(screen.getByTestId("views-pill"));
    expect(screen.getByTestId("views-item-0")).toHaveTextContent("1");
    expect(screen.getByTestId("views-item-1")).toHaveTextContent("2");
  });

  it("shows an empty hint when there are no views", async () => {
    renderPanel([]);
    await userEvent.click(screen.getByTestId("views-pill"));
    expect(screen.getByText(/No saved views yet/)).toBeInTheDocument();
  });
});
