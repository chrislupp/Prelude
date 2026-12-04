// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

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

  it("saves the diagram that survived the crash to a new file", async () => {
    renderBroken();
    act(() => diagram.setN2Data(new N2Data()));
    await userEvent.click(screen.getByRole("button", { name: "Save a Copy…" }));
    expect(save).toHaveBeenCalledWith(expect.anything(), null);
    expect(screen.getByText("Saved a copy as copy.json.")).toBeInTheDocument();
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
