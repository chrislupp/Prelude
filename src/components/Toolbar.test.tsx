import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import Toolbar from "./Toolbar";

function renderToolbar(props: { zoomLevel?: number; onZoomChange?: (z: number) => void; onFitToScreen?: () => void } = {}) {
  return render(
    <MemoryRouter>
      <Toolbar {...props} />
    </MemoryRouter>,
  );
}

describe("Toolbar", () => {
  it("renders all buttons", () => {
    renderToolbar();
    expect(screen.getByRole("button", { name: "Home" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Zoom" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Fit to screen" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pan" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Select" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit connections" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Export" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Diagram settings" })).toBeInTheDocument();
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

  it("opens zoom slider when Zoom button is clicked", async () => {
    renderToolbar({ zoomLevel: 1 });
    expect(screen.queryByRole("slider", { name: "Zoom level" })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Zoom" }));
    expect(screen.getByRole("slider", { name: "Zoom level" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Zoom percentage" })).toHaveValue("100");
  });

  it("closes zoom slider when Zoom button is clicked again", async () => {
    renderToolbar({ zoomLevel: 1 });
    await userEvent.click(screen.getByRole("button", { name: "Zoom" }));
    expect(screen.getByRole("slider", { name: "Zoom level" })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Zoom" }));
    expect(screen.queryByRole("slider", { name: "Zoom level" })).not.toBeInTheDocument();
  });

  it("calls onZoomChange when zoom in/out buttons are clicked", async () => {
    const onZoomChange = vi.fn();
    renderToolbar({ zoomLevel: 1, onZoomChange });

    await userEvent.click(screen.getByRole("button", { name: "Zoom" }));
    await userEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(onZoomChange).toHaveBeenCalledWith(1.2);

    await userEvent.click(screen.getByRole("button", { name: "Zoom out" }));
    expect(onZoomChange).toHaveBeenCalledTimes(2);
  });

  it("accepts zoom percentage via text input on Enter", async () => {
    const onZoomChange = vi.fn();
    renderToolbar({ zoomLevel: 1, onZoomChange });

    await userEvent.click(screen.getByRole("button", { name: "Zoom" }));
    const input = screen.getByRole("textbox", { name: "Zoom percentage" });

    await userEvent.clear(input);
    await userEvent.type(input, "200{Enter}");
    expect(onZoomChange).toHaveBeenCalledWith(2);
  });

  it("resets invalid text input on Enter", async () => {
    const onZoomChange = vi.fn();
    renderToolbar({ zoomLevel: 1, onZoomChange });

    await userEvent.click(screen.getByRole("button", { name: "Zoom" }));
    const input = screen.getByRole("textbox", { name: "Zoom percentage" });

    await userEvent.clear(input);
    await userEvent.type(input, "abc{Enter}");
    expect(onZoomChange).not.toHaveBeenCalled();
    expect(input).toHaveValue("100");
  });

  it("resets zoom to 100% when reset button is clicked", async () => {
    const onZoomChange = vi.fn();
    renderToolbar({ zoomLevel: 2, onZoomChange });

    await userEvent.click(screen.getByRole("button", { name: "Zoom" }));
    await userEvent.click(screen.getByRole("button", { name: "Reset zoom" }));
    expect(onZoomChange).toHaveBeenCalledWith(1);
  });

  it("calls onFitToScreen when Fit to screen button is clicked", async () => {
    const onFitToScreen = vi.fn();
    renderToolbar({ onFitToScreen });
    await userEvent.click(screen.getByRole("button", { name: "Fit to screen" }));
    expect(onFitToScreen).toHaveBeenCalledOnce();
  });

  it("closes zoom panel when clicking outside", async () => {
    const { container } = renderToolbar({ zoomLevel: 1 });

    await userEvent.click(screen.getByRole("button", { name: "Zoom" }));
    expect(screen.getByRole("slider", { name: "Zoom level" })).toBeInTheDocument();

    await userEvent.click(container);
    expect(screen.queryByRole("slider", { name: "Zoom level" })).not.toBeInTheDocument();
  });
});
