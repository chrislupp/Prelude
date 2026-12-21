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
      act(() => host.listener!("openmdao"));
      expect(screen.getByRole("dialog", { name: "OpenMDAO Export" })).toBeInTheDocument();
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
