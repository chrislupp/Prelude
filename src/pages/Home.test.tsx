import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { DiagramProvider } from "../context/DiagramContext";
import Home from "./Home";

function renderHome() {
  return render(
    <MemoryRouter initialEntries={["/"]}>
      <DiagramProvider>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/diagram" element={<div data-testid="diagram-page" />} />
        </Routes>
      </DiagramProvider>
    </MemoryRouter>,
  );
}

describe("Home", () => {
  it("renders title and subtitle", () => {
    renderHome();
    expect(screen.getByText("Catinaccio")).toBeInTheDocument();
    expect(screen.getByText("N2 Diagram Editor")).toBeInTheDocument();
  });

  it("renders New, Open, and Load from Database buttons", () => {
    renderHome();
    expect(screen.getByRole("button", { name: "New" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Load from Database" })).toBeInTheDocument();
  });

  it("Load from Database button is disabled", () => {
    renderHome();
    expect(screen.getByRole("button", { name: "Load from Database" })).toBeDisabled();
  });

  it("clicking New navigates to /diagram", async () => {
    renderHome();
    await userEvent.click(screen.getByRole("button", { name: "New" }));
    expect(screen.getByTestId("diagram-page")).toBeInTheDocument();
  });

  it("clicking Open triggers file input", async () => {
    renderHome();
    const fileInput = screen.getByTestId("file-input") as HTMLInputElement;
    const clickSpy = vi.spyOn(fileInput, "click");
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    expect(clickSpy).toHaveBeenCalled();
  });

  it("selecting a valid JSON file navigates to /diagram", async () => {
    renderHome();
    const fileInput = screen.getByTestId("file-input");

    const validJson = JSON.stringify({
      disciplines: [
        { id: "a", name: "A", type: "discipline", inputs: ["x"], outputs: ["y"] },
      ],
    });
    const file = new File([validJson], "test.json", { type: "application/json" });

    await userEvent.upload(fileInput, file);

    await waitFor(() => {
      expect(screen.getByTestId("diagram-page")).toBeInTheDocument();
    });
  });

  it("shows alert for invalid JSON file", async () => {
    const alertSpy = vi.spyOn(window, "alert").mockImplementation(() => {});
    renderHome();
    const fileInput = screen.getByTestId("file-input");

    const invalidJson = JSON.stringify({ disciplines: [] });
    const file = new File([invalidJson], "bad.json", { type: "application/json" });

    await userEvent.upload(fileInput, file);

    await waitFor(() => {
      expect(alertSpy).toHaveBeenCalledWith(expect.stringContaining("Invalid file"));
    });

    // Should still be on home page
    expect(screen.getByText("Catinaccio")).toBeInTheDocument();
    alertSpy.mockRestore();
  });

  it("shows alert for malformed JSON", async () => {
    const alertSpy = vi.spyOn(window, "alert").mockImplementation(() => {});
    renderHome();
    const fileInput = screen.getByTestId("file-input");

    const file = new File(["not json at all"], "bad.json", { type: "application/json" });

    await userEvent.upload(fileInput, file);

    await waitFor(() => {
      expect(alertSpy).toHaveBeenCalledWith(expect.stringContaining("Failed to load file"));
    });

    alertSpy.mockRestore();
  });
});
