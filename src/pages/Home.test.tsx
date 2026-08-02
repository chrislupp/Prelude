// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route } from "react-router";
import { DiagramProvider, useDiagram } from "../context/DiagramContext";
import { DiagramStyleProvider } from "../context/DiagramStyleContext";
import { ThemeProvider } from "../context/ThemeContext";
import Home from "./Home";

// Helper to capture the context value on the diagram page
function DiagramPageSpy({ onData }: { onData: (data: unknown) => void }) {
  const { n2Data } = useDiagram();
  onData(n2Data);
  return <div data-testid="diagram-page" />;
}

function renderHome(onData?: (data: unknown) => void) {
  return render(
    <MemoryRouter initialEntries={["/"]}>
      <ThemeProvider>
        <DiagramStyleProvider>
          <DiagramProvider>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/diagram" element={
                onData ? <DiagramPageSpy onData={onData} /> : <div data-testid="diagram-page" />
              } />
              <Route path="/library" element={<div data-testid="library-page" />} />
            </Routes>
          </DiagramProvider>
        </DiagramStyleProvider>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

describe("Home", () => {
  it("renders title and subtitle", () => {
    renderHome();
    expect(screen.getByText("Prelude")).toBeInTheDocument();
    expect(screen.getByText("N2 Diagram Editor")).toBeInTheDocument();
  });

  it("renders New and Open buttons", () => {
    renderHome();
    expect(screen.getByRole("button", { name: "New" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open" })).toBeInTheDocument();
  });

  it("clicking New navigates to /diagram with a non-null N2Data", async () => {
    let capturedData: unknown = "not-set";
    renderHome((data) => { capturedData = data; });
    await userEvent.click(screen.getByRole("button", { name: "New" }));
    expect(screen.getByTestId("diagram-page")).toBeInTheDocument();
    expect(capturedData).not.toBeNull();
    expect(capturedData).toHaveProperty("disciplines");
  });

  it("Cmd+, toggles the settings modal", () => {
    renderHome();
    fireEvent.keyDown(document, { key: ",", metaKey: true });
    expect(screen.getByTestId("settings-modal")).toBeInTheDocument();
    fireEvent.keyDown(document, { key: ",", ctrlKey: true });
    expect(screen.queryByTestId("settings-modal")).not.toBeInTheDocument();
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
        { id: "a", name: "A", type: "explicit", inputs: ["x"], outputs: ["y"] },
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
    expect(screen.getByText("Prelude")).toBeInTheDocument();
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

describe("Home library entry point", () => {
  it("offers a Library action alongside New and Open", () => {
    renderHome();
    expect(screen.getByRole("button", { name: "Library" })).toBeInTheDocument();
    expect(screen.getByText("Edit element types")).toBeInTheDocument();
  });

  it("opens the element library when clicked", async () => {
    renderHome();
    await userEvent.click(screen.getByRole("button", { name: "Library" }));
    expect(screen.getByTestId("library-page")).toBeInTheDocument();
  });

  it("opens the element library on L", async () => {
    renderHome();
    fireEvent.keyDown(document, { key: "l" });
    await waitFor(() => expect(screen.getByTestId("library-page")).toBeInTheDocument());
  });

  it("does not fire L while typing in a field", async () => {
    renderHome();
    const input = document.createElement("input");
    document.body.appendChild(input);
    fireEvent.keyDown(input, { key: "l" });
    expect(screen.queryByTestId("library-page")).toBeNull();
    input.remove();
  });
});
