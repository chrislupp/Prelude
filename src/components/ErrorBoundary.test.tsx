// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route } from "react-router";
import { N2Data } from "mdo-n2";
import { DiagramProvider, useDiagram } from "../context/DiagramContext";

const native = vi.hoisted(() => vi.fn());
vi.mock("../hooks/useNativeHomeShelf", () => ({ useNativeHomeShelf: native }));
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
  native.mockReset().mockReturnValue({ active: false });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("ErrorBoundary", () => {
  it("mounts native crash actions outside the failed page and preserves the original document", async () => {
    native.mockReturnValue({ active: true });
    renderBroken();
    act(() => { diagram.setN2Data(new N2Data()); diagram.setFilePath("/original.json"); diagram.markUnsaved(); });
    expect(screen.queryByRole("alert")).toBeNull();
    const state = diagram.getDocumentState();
    const props = () => native.mock.calls.slice(-1)[0]!;
    expect(props()[1].crash).toMatchObject({ message: "layout exploded", canSave: true });
    await act(async () => { await props()[2]({ action: { kind: "saveCopy" } }); });
    expect(save).toHaveBeenCalledWith(expect.anything(), null);
    expect(diagram.getDocumentState()).toEqual(state);
    expect(props()[1].crash.saved).toBe("/d/copy.json");
    await act(async () => { await props()[2]({ action: { kind: "home" } }); });
    expect(screen.getByTestId("home")).toBeInTheDocument();
  });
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
