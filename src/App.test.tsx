// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router";
import { LibraryProvider } from "./application/libraryReact";
import { EditorDraftProvider } from "./context/EditorDraftContext";
import { EditorProvider } from "./context/EditorContext";
import { DiagramProvider } from "./context/DiagramContext";
import { DiagramStyleProvider } from "./context/DiagramStyleContext";
import { ThemeProvider } from "./context/ThemeContext";
import { NavigationProvider, NavigationDocumentGuard } from "./context/NavigationContext";
import Home from "./pages/Home";
import N2Diagram from "./pages/N2Diagram";

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ThemeProvider>
        <DiagramStyleProvider>
          <DiagramProvider>
            <NavigationProvider><EditorProvider><EditorDraftProvider><NavigationDocumentGuard /><LibraryProvider><Routes>
              <Route path="/" element={<Home />} />
              <Route path="/diagram" element={<N2Diagram />} />
            </Routes></LibraryProvider></EditorDraftProvider></EditorProvider></NavigationProvider>
          </DiagramProvider>
        </DiagramStyleProvider>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

describe("App routing", () => {
  it("renders Home page at /", () => {
    renderAt("/");
    expect(screen.getByRole("button", { name: "New" })).toBeInTheDocument();
  });

  it("renders N2Diagram at /diagram", () => {
    const { container } = renderAt("/diagram");
    expect(container.querySelector("svg")).toBeInTheDocument();
  });
});
