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

import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route } from "react-router";
import { N2Data } from "mdo-n2";
import { DiagramProvider, useDiagram } from "../context/DiagramContext";

const save = vi.hoisted(() => vi.fn(async () => "/d/copy.json"));
vi.mock("../utils/diagramFile", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../utils/diagramFile")>()),
  saveDiagramFile: save,
}));

import ErrorBoundary from "./ErrorBoundary";

let diagram: ReturnType<typeof useDiagram>;
function Capture() {
  diagram = useDiagram();
  return null;
}

function Broken(): never {
  throw new Error("layout exploded");
}

function renderBroken() {
  render(
    <MemoryRouter initialEntries={["/diagram"]}>
      <DiagramProvider>
        <Capture />
        <ErrorBoundary>
          <Routes>
            <Route path="/" element={<div data-testid="home" />} />
            <Route path="/diagram" element={<Broken />} />
          </Routes>
        </ErrorBoundary>
      </DiagramProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  save.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("ErrorBoundary", () => {
  it("replaces a page that threw with the error, instead of a blank window", () => {
    renderBroken();
    expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong");
    expect(screen.getByText("layout exploded")).toBeInTheDocument();
  });

  it("saves the diagram that survived the crash to a new file, leaving the original as it was", async () => {
    renderBroken();
    act(() => { diagram.setN2Data(new N2Data()); diagram.setFilePath("/original.json"); diagram.markUnsaved(); });
    const state = diagram.getDocumentState();
    await userEvent.click(screen.getByRole("button", { name: "Save a Copy…" }));
    expect(save).toHaveBeenCalledWith(expect.anything(), null);
    expect(screen.getByText("Saved a copy as copy.json.")).toBeInTheDocument();
    expect(diagram.getDocumentState()).toEqual(state);
  });

  it("offers no copy when there is no diagram", () => {
    renderBroken();
    expect(screen.queryByRole("button", { name: "Save a Copy…" })).toBeNull();
  });

  it("goes home and draws it again", async () => {
    renderBroken();
    await userEvent.click(screen.getByRole("button", { name: "Home" }));
    expect(screen.getByTestId("home")).toBeInTheDocument();
  });
});
