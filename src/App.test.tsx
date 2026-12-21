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
