// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, render, screen, fireEvent } from "@testing-library/react";
import { N2Data } from "mdo-n2";
import { DiagramProvider, useDiagram } from "../context/DiagramContext";
import { MemoryRouter } from "react-router";
import { setMenuChecked } from "../utils/appMenu";

const host = vi.hoisted(() => ({
  setAppMenu: vi.fn(),
  setAppMenuState: vi.fn(),
  listener: null as null | ((id: string) => void),
}));

vi.mock("../utils/desktop", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../utils/desktop")>()),
  setAppMenu: host.setAppMenu,
  setAppMenuState: host.setAppMenuState,
  onAppMenuCommand: (listener: (id: string) => void) => {
    host.listener = listener;
    return () => {
      host.listener = null;
    };
  },
}));

import AppMenuBridge from "./AppMenuBridge";

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <DiagramProvider><AppMenuBridge /></DiagramProvider>
    </MemoryRouter>,
  );
}

const lastState = () => host.setAppMenuState.mock.calls[host.setAppMenuState.mock.calls.length - 1][0];

beforeEach(() => {
  vi.clearAllMocks();
  setMenuChecked([]);
});

describe("AppMenuBridge", () => {
  it("hands the host the menu once, and the commands for the page", () => {
    renderAt("/");
    expect(host.setAppMenu).toHaveBeenCalledTimes(1);
    expect(lastState()).toEqual({ enabled: ["settings", "new", "open", "library"], checked: [], editingText: false });
  });

  it("keeps Close Diagram available without Save or Save As for a practice copy", () => {
    let diagram!: ReturnType<typeof useDiagram>;
    function Probe() { diagram = useDiagram(); return null; }
    render(<MemoryRouter initialEntries={["/diagram"]}>
      <DiagramProvider><Probe /><AppMenuBridge /></DiagramProvider>
    </MemoryRouter>);
    act(() => diagram.openTutorial(new N2Data()));
    expect(lastState().enabled).toContain("home");
    expect(lastState().enabled).not.toContain("save");
    expect(lastState().enabled).not.toContain("save-as");
    act(() => diagram.setN2Data(new N2Data()));
    expect(lastState().enabled).toEqual(expect.arrayContaining(["home", "save", "save-as"]));
  });

  it("shows the editor's checkmarks only in the editor", () => {
    renderAt("/diagram");
    act(() => setMenuChecked(["mode-select"]));
    expect(lastState().checked).toEqual(["mode-select"]);
  });

  it("stands single-key commands aside while a text field has focus", () => {
    renderAt("/diagram");
    const input = document.createElement("input");
    document.body.appendChild(input);
    act(() => input.focus());
    expect(lastState().editingText).toBe(true);
    expect(lastState().enabled).toContain("save");
    expect(lastState().enabled).not.toContain("mode-pan");
    act(() => input.blur());
    expect(lastState().enabled).toContain("mode-pan");
    input.remove();
  });

  it("shows local shortcuts and release notes without sending editor commands through Help", async () => {
    const proto = HTMLDialogElement.prototype;
    // jsdom does not implement the native dialog methods.
    const { showModal, close } = proto;
    proto.showModal = function () { this.open = true; };
    proto.close = function () { this.open = false; };
    try {
      renderAt("/diagram");
      act(() => host.listener!("shortcuts"));
      expect(await screen.findByText("Save As…")).toBeInTheDocument();
      const seen = vi.fn();
      document.addEventListener("keydown", seen);
      act(() => host.listener!("save"));
      document.removeEventListener("keydown", seen);
      expect(seen).not.toHaveBeenCalled();
      act(() => host.listener!("release-notes"));
      expect(screen.getByText("Release Notes")).toBeInTheDocument();
      fireEvent.click(screen.getByText("Done"));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    } finally {
      if (showModal) proto.showModal = showModal; else Reflect.deleteProperty(proto, "showModal");
      if (close) proto.close = close; else Reflect.deleteProperty(proto, "close");
    }
  });

  it("runs a command the host sends back", () => {
    renderAt("/");
    const seen = vi.fn();
    document.addEventListener("keydown", seen);
    act(() => host.listener!("open"));
    document.removeEventListener("keydown", seen);
    expect(seen.mock.calls[0][0]).toMatchObject({ key: "o", metaKey: true });
  });
});
