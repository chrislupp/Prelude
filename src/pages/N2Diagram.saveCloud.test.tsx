// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { NavigationProvider, NavigationDocumentGuard } from "../context/NavigationContext";
import { MemoryRouter } from "react-router";
import { N2Data } from "mdo-n2";
import { DiagramProvider, useDiagram } from "../context/DiagramContext";
import { DiagramStyleProvider } from "../context/DiagramStyleContext";
import { ThemeProvider } from "../context/ThemeContext";
import type { DocumentSnapshot } from "../application/document";

const save = vi.hoisted(() => vi.fn<(snapshot: DocumentSnapshot, path: string | null) => Promise<string | null>>());
vi.mock("../application/documentFiles", () => ({ saveDocumentSnapshot: save }));

// Where the cloud's account stands, as Settings left it.
const cloud = vi.hoisted(() => ({ accounts: {} as Record<string, { status: "signedIn" | "signedOut" }> }));
vi.mock("../hooks/useCloudAccounts", () => ({ useCloudAccounts: () => cloud.accounts }));
vi.mock("../utils/desktop", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../utils/desktop")>()),
  cloudStore: () => ({ label: "iCloud" }),
}));

import N2Diagram from "./N2Diagram";

let diagram: ReturnType<typeof useDiagram>;
function Capture() {
  diagram = useDiagram();
  return null;
}
function setup() {
  render(<MemoryRouter><NavigationProvider><ThemeProvider><DiagramStyleProvider><DiagramProvider><NavigationDocumentGuard />
    <Capture /><N2Diagram />
  </DiagramProvider></DiagramStyleProvider></ThemeProvider></NavigationProvider></MemoryRouter>);
  act(() => {
    diagram.setN2Data(new N2Data());
    diagram.setFilePath(null);
    diagram.addElement("A", "a", "explicit");
  });
}

beforeEach(() => {
  save.mockReset();
  cloud.accounts = {};
});

// A cloud is somewhere to save only once it is connected in Settings. The
// editor never offers one that is not, and never offers to sign in.
describe("saving a new diagram beside a cloud", () => {
  it.each([
    ["signed out", { icloud: { status: "signedOut" as const } }],
    ["not answered yet", {}],
  ])("goes straight to a file while the cloud is %s", async (_state, accounts) => {
    cloud.accounts = accounts;
    setup();
    save.mockResolvedValueOnce("/d/saved.json");
    await act(async () => fireEvent.keyDown(document, { key: "s", ctrlKey: true }));
    expect(screen.queryByTestId("save-diagram-backdrop")).toBeNull();
    expect(save).toHaveBeenCalledTimes(1);
    expect(diagram.filePath).toBe("/d/saved.json");
  });

  it("never opens the cloud chooser for a practice diagram", async () => {
    cloud.accounts = { icloud: { status: "signedIn" } };
    setup();
    act(() => diagram.openTutorial(new N2Data()));
    for (const shiftKey of [false, true]) fireEvent.keyDown(document, { key: "s", metaKey: true, shiftKey });
    expect(screen.queryByTestId("save-diagram-backdrop")).toBeNull();
    expect(save).not.toHaveBeenCalled();
  });

  it("asks where to save once the cloud is connected", async () => {
    cloud.accounts = { icloud: { status: "signedIn" } };
    setup();
    await act(async () => fireEvent.keyDown(document, { key: "s", ctrlKey: true }));
    expect(screen.getByTestId("save-diagram-cloud-icloud")).toHaveTextContent("Save to iCloud");
    expect(save).not.toHaveBeenCalled();
  });
});
