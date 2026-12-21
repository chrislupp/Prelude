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

import { describe, it, expect, vi } from "vitest";
import { useLayoutEffect } from "react";
import { render, screen, act, fireEvent, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NavigationProvider, NavigationDocumentGuard } from "../context/NavigationContext";
import { MemoryRouter, Routes, Route, useLocation } from "react-router";
import { N2Data, N2Element, N2Template } from "mdo-n2";
import { zoomTransform } from "d3";
import { DiagramProvider, useDiagram } from "../context/DiagramContext";
import { DiagramStyleProvider } from "../context/DiagramStyleContext";
import { ThemeProvider } from "../context/ThemeContext";
import { findPalette } from "../theme/palette";
import { TUTORIALS, tutorialById } from "../tutorials";
import { requestTour } from "../utils/tour";
import * as desktop from "../utils/desktop";
import N2Diagram from "./N2Diagram";
import { runMenuCommand } from "../utils/appMenu";
import { resetInputKind } from "../utils/inputKind";
import { BUILTIN_ELEMENT_TEMPLATES } from "../utils/builtinTemplates";
import { instanceFields } from "../utils/configuredElements";
import { setTemplateMetadata } from "../utils/templateMetadata";

function renderDiagram() {
  return render(
    <MemoryRouter><NavigationProvider>
      <ThemeProvider>
        <DiagramStyleProvider>
          <DiagramProvider><NavigationDocumentGuard />
            <N2Diagram />
          </DiagramProvider>
        </DiagramStyleProvider>
      </ThemeProvider>
    </NavigationProvider></MemoryRouter>,
  );
}

function LoadDiagram({ data, tutorial = false }: { data: N2Data; tutorial?: boolean }) {
  const { setN2Data, openTutorial } = useDiagram();
  const load = tutorial ? openTutorial : setN2Data;
  useLayoutEffect(() => load(data), [data, load]);
  return null;
}

function renderDiagramWithData(data: N2Data, tutorial = false) {
  return render(
    <MemoryRouter><NavigationProvider>
      <ThemeProvider>
        <DiagramStyleProvider>
          <DiagramProvider><NavigationDocumentGuard />
            <LoadDiagram data={data} tutorial={tutorial} />
            <N2Diagram />
          </DiagramProvider>
        </DiagramStyleProvider>
      </ThemeProvider>
    </NavigationProvider></MemoryRouter>,
  );
}

describe("hands-on tutorials", () => {
  async function start(id: string, rendererMenu = false) {
    const tutorial = tutorialById(id)!;
    requestTour(id, !!tutorial.firstRun);
    const { container } = renderDiagramWithData(tutorial.diagram(), true);
    // jsdom doesn't lay out the spotlight targets.
    for (const step of tutorial.steps({ touch: false, rendererMenu })) {
      container.querySelector(step.targets[0])!.getBoundingClientRect = () => new DOMRect(40, 80, 60, 40);
    }
    fireEvent.click(await screen.findByText("Next"));
    if (rendererMenu) {
      const intro = screen.getByRole("dialog", { name: "Editing on iPad" });
      for (const input of ["Apple Pencil", "trackpad", "keyboard", "Mode menu"]) expect(intro).toHaveTextContent(input);
      fireEvent.click(screen.getByText("Next"));
    }
    fireEvent.click(screen.getByText("Try it"));
    expect(screen.queryByTestId("tour")).toBeNull();
    return container;
  }

  const guide = () => screen.getByRole("region", { name: "Tutorial" });

  it("leaves an unfinished practice edit on Home without prompting", async () => {
    const alert = vi.spyOn(window, "alert").mockImplementation(() => {});
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    try {
      render(<MemoryRouter initialEntries={["/diagram"]}><NavigationProvider>
        <ThemeProvider><DiagramStyleProvider><DiagramProvider>
          <NavigationDocumentGuard />
          <Routes>
            <Route path="/diagram" element={<>
              <LoadDiagram data={tutorialById("start")!.diagram()} tutorial />
              <N2Diagram />
            </>} />
            <Route path="/" element={<p>Back home</p>} />
          </Routes>
        </DiagramProvider></DiagramStyleProvider></ThemeProvider>
      </NavigationProvider></MemoryRouter>);
      await userEvent.keyboard("a");
      fireEvent.click(document.querySelector('.edit-click-handle[data-element-id="aero"]')!);
      fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Unfinished" } });
      fireEvent.click(screen.getByRole("button", { name: "Home" }));
      expect(await screen.findByText("Back home")).toBeInTheDocument();
      expect(alert).not.toHaveBeenCalled();
      expect(confirm).not.toHaveBeenCalled();
    } finally {
      alert.mockRestore();
      confirm.mockRestore();
    }
  });

  it("guides a custom addition, then a rename and Undo on touch", async () => {
    resetInputKind("touch", false);
    const menu = vi.spyOn(desktop, "hasRendererMenu").mockReturnValue(true);
    const container = await start("start", true).finally(() => menu.mockRestore());
    expect(guide()).toHaveTextContent("tap the +");
    expect(guide()).not.toHaveTextContent(/tab/i);
    act(() => resetInputKind("mouse", true));
    expect(guide()).toHaveTextContent("click the +");
    expect(guide()).toHaveTextContent(/tab/i);
    act(() => resetInputKind("touch", true));
    expect(guide()).toHaveTextContent("tap the +");
    expect(guide()).toHaveTextContent(/tab/i);
    expect(guide()).toHaveTextContent("Performance");
    const more = within(guide()).getByText("Other insertion points");
    expect(more.closest("details")).not.toHaveAttribute("open");
    fireEvent.click(more);
    expect(guide()).toHaveTextContent("group or partition");
    expect(screen.queryByTestId("element-inspector")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Add element" }));
    expect(guide()).toHaveTextContent("Position");
    for (const choice of ["Custom Element", "In this diagram", "Library", "Groups"]) {
      expect(guide()).toHaveTextContent(choice);
    }
    fireEvent.click(screen.getByTestId("add-custom-element"));
    for (const field of ["Type", "Name", "ID", "Inputs", "Outputs"]) {
      expect(guide()).toHaveTextContent(field);
    }
    fireEvent.change(screen.getByLabelText("Type"), { target: { value: "group" } });
    expect(guide()).toHaveTextContent("solid boundary");
    expect(guide()).not.toHaveTextContent("Inputs");
    fireEvent.change(screen.getByLabelText("Type"), { target: { value: "explicit" } });
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Efficiency" } });
    expect(screen.getByLabelText("ID")).toHaveValue("efficiency");
    fireEvent.change(screen.getByLabelText("Inputs"), { target: { value: "lift" } });
    fireEvent.click(screen.getByRole("button", { name: "Add input" }));
    fireEvent.change(screen.getByLabelText("Inputs"), { target: { value: "drag" } });
    fireEvent.change(screen.getByLabelText("Outputs"), { target: { value: "ratio" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(container.querySelector("#efficiency")).toBeInTheDocument();
    expect(guide()).toHaveTextContent("Tap Aerodynamics");
    const tapAero = () => fireEvent.click(container.querySelector('.edit-click-handle[data-element-id="aero"]')!);
    tapAero();
    expect(guide()).toHaveTextContent("Tap Aerodynamics again");
    tapAero();
    const inspector = within(screen.getByTestId("element-inspector"));
    fireEvent.change(inspector.getByLabelText("Name"), { target: { value: "Wing Aerodynamics" } });
    expect(guide()).toHaveTextContent("Rename a discipline");
    fireEvent.click(inspector.getByRole("button", { name: "Save" }));
    expect(guide()).toHaveTextContent("Undo");
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(guide()).toHaveTextContent("Undo restored Aerodynamics");
    expect(container.querySelector("#efficiency")).toBeInTheDocument();
    fireEvent.click(within(guide()).getByText("Done"));
    expect(screen.queryByRole("region", { name: "Tutorial" })).toBeNull();
    expect(screen.getByRole("button", { name: "Redo" })).toBeEnabled();
    const chip = within(screen.getByTestId("document-chip"));
    expect(chip.getByText("Practice Diagram")).toBeVisible();
    expect(chip.queryByRole("button", { name: "Save" })).toBeNull();
    expect(chip.queryByLabelText("Unsaved changes")).toBeNull();
  });

  it("waits through an invalid or cancelled add and accepts a type inserted inside a group", async () => {
    await start("start");
    const insert = () => fireEvent.click(screen.getByRole("button", { name: "Add element to Multidisciplinary Analysis" }));
    insert();
    fireEvent.click(screen.getByTestId("add-custom-element"));
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(guide()).toHaveTextContent("Define Efficiency");
    fireEvent.click(within(screen.getByTestId("element-inspector")).getByText("Cancel"));
    expect(guide()).toHaveTextContent("Performance");
    insert();
    fireEvent.click(screen.getByTitle("Configure Scirocco Kulfan"));
    expect(guide()).toHaveTextContent("Configure Scirocco Kulfan");
    expect(guide()).not.toHaveTextContent("Define Efficiency");
    fireEvent.click(within(screen.getByTestId("element-inspector")).getByText("Add"));
    expect(guide()).toHaveTextContent("Click Aerodynamics");
    fireEvent.click(within(guide()).getByText("End Tour"));
    expect(screen.queryByRole("region", { name: "Tutorial" })).toBeNull();
  });

  it("follows the connection from the cell through both ports", async () => {
    const container = await start("connect");
    fireEvent.click(container.querySelector(".connection-cell")!);
    expect(guide()).toHaveTextContent("Outputs");
    fireEvent.click(screen.getByRole("button", { name: "Output lift of Aerodynamics" }));
    expect(guide()).toHaveTextContent("Inputs");
    fireEvent.click(screen.getByRole("button", { name: "Input lift of Structures" }));
    expect(guide()).toHaveTextContent("Done");
  });

  it("recognizes the solver applied from Problems", async () => {
    await start("loop");
    fireEvent.click(screen.getByTestId("problem-row"));
    expect(guide()).toHaveTextContent("wand");
    fireEvent.click(screen.getByRole("button", { name: /Apply the fix: Add a solver/ }));
    expect(guide()).toHaveTextContent("Done");
  });

  it("checks process order and waits for Add process", async () => {
    const container = await start("process");
    const hit = (id: string) => fireEvent.click(container.querySelector(`.process-step-target[data-element-id="${id}"]`)!);
    hit("struct");
    expect(guide()).toHaveTextContent("Cancel");
    fireEvent.click(screen.getByTestId("draft-cancel-btn"));
    hit("aero");
    expect(guide()).toHaveTextContent("Structures");
    hit("struct");
    expect(guide()).toHaveTextContent("Add process");
    expect(guide()).not.toHaveTextContent("Done");
    fireEvent.click(screen.getByTestId("draft-commit-btn"));
    expect(guide()).toHaveTextContent("Done");
  });

  it("teaches how to resolve small type before finishing PDF practice", async () => {
    await start("figure");
    fireEvent.click(screen.getByText("PDF"));
    fireEvent.change(screen.getByLabelText("Figure width"), { target: { value: "4" } });
    expect(guide()).toHaveTextContent("Fit to page");
    fireEvent.click(screen.getByText("Fit to page"));
    expect(guide()).toHaveTextContent("Auto-fit on page resize");
    fireEvent.click(screen.getByLabelText("Auto-fit on page resize"));
    expect(guide()).toHaveTextContent("Increase the width to 5");
    expect(guide()).not.toHaveTextContent("Tutorial complete");
    fireEvent.change(screen.getByLabelText("Figure width"), { target: { value: "5" } });
    expect(guide()).toHaveTextContent("Done");
    expect(screen.queryByText(/Small text at/)).toBeNull();
  });
});

describe("N2Diagram", () => {
  it("starts the first element with the keyboard and retires the empty action", async () => {
    renderDiagramWithData(new N2Data());
    const first = screen.getByRole("button", { name: "Add first element" });
    first.getBoundingClientRect = () => new DOMRect(400, 328, 156, 44);
    first.focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(screen.getByTestId("template-search")).toHaveFocus());
    expect(screen.getByTestId("add-element-menu").style.top).toBe("350px");
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(screen.getByLabelText("Name")).toHaveFocus());
    await userEvent.keyboard("Geometry{Enter}");
    expect(screen.getByText("Geometry")).toBeInTheDocument();
    expect(screen.queryByText("Add first element")).not.toBeInTheDocument();
  });

  it("fits the tour wing on entry and can refit after a manual crop", async () => {
    renderDiagramWithData(TUTORIALS[0].diagram());
    await userEvent.keyboard("e");
    const slider = screen.getByLabelText("Diagram scale") as HTMLInputElement;
    const initial = Number(slider.value);
    expect(initial).toBeGreaterThan(0);
    expect(initial).toBeLessThan(100);
    fireEvent.change(slider, { target: { value: "155" } });
    expect(slider.value).toBe("155");
    await userEvent.click(screen.getByText("Fit to page"));
    expect(Number(slider.value)).toBe(initial);
  });

  it("warns about a crop, auto-fits only by choice, and flags small print without blocking export", async () => {
    renderDiagramWithData(TUTORIALS[0].diagram());
    await userEvent.keyboard("e");
    const auto = screen.getByLabelText("Auto-fit on page resize");
    expect(auto).not.toBeChecked();
    const width = screen.getByLabelText("Figure width");
    fireEvent.change(width, { target: { value: "3.5" } });
    expect(screen.getByText(/will be cropped/)).toBeVisible();
    await userEvent.click(auto);
    expect(screen.queryByText(/will be cropped/)).toBeNull();
    expect(screen.getByText(/Check readability/)).toBeVisible();
    fireEvent.change(width, { target: { value: "2" } });
    expect(screen.getByText(/Very small text/)).toBeVisible();
    expect(screen.queryByText(/will be cropped/)).toBeNull();
    expect(screen.getByTestId("export-btn")).toBeEnabled();
    fireEvent.change(screen.getByLabelText("Diagram scale"), { target: { value: "120" } });
    expect(auto).not.toBeChecked();
    expect(screen.getByText(/will be cropped/)).toBeVisible();
    expect(screen.queryByText(/Check readability/)).toBeNull();
  });

  it("fits the export sheet below the document actions in a short window", async () => {
    const { container } = renderDiagramWithData(TUTORIALS[0].diagram());
    const svg = container.querySelector("svg") as SVGSVGElement & { __zoom: { k: number; y: number } };
    Object.defineProperties(svg, { clientWidth: { value: 1000 }, clientHeight: { value: 360 } });
    svg.getBoundingClientRect = () => new DOMRect(0, 0, 1000, 360);
    screen.getByTestId("document-chip").getBoundingClientRect = () => new DOMRect(16, 16, 320, 44);
    await userEvent.keyboard("e");
    const panel = screen.getByRole("region", { name: "Export settings" });
    panel.getBoundingClientRect = () => new DOMRect(700, 24, 276, 312);
    fireEvent(window, new Event("resize"));
    const page = svg.querySelector('rect.export-frame[fill="white"]')!;
    const top = Number(page.getAttribute("y")) * svg.__zoom.k + svg.__zoom.y;
    expect(top).toBeGreaterThan(60);
    expect(top + Number(page.getAttribute("height")) * svg.__zoom.k).toBeLessThan(360);
  });

  it("renders an SVG element", () => {
    const { container } = renderDiagram();
    expect(container.querySelector("svg")).toBeInTheDocument();
  });

  it("SVG contains a background rect", () => {
    const { container } = renderDiagram();
    const rect = container.querySelector("svg > rect");
    expect(rect).toBeInTheDocument();
  });

  // The backdrop is app chrome, not part of the diagram, so it follows the
  // theme rather than the diagram style. Exports carry their own white
  // background, so no artifact changes with it.
  it("paints the backdrop with the active theme's page color", () => {
    localStorage.setItem("prelude-palette", "ocean");
    const { container } = renderDiagram();
    const page = findPalette("ocean").modes.dark.chrome[950];
    expect(container.querySelector("svg > rect")).toHaveAttribute("fill", page);
    expect((container.querySelector("svg") as SVGSVGElement).style.background).toBe(page);
  });

  it("SVG contains a <g id='n2'> transform group", () => {
    const { container } = renderDiagram();
    const group = container.querySelector("svg > g#n2");
    expect(group).toBeInTheDocument();
  });

  it("zooms toward the pointer with an unmodified mouse wheel", () => {
    const { container } = renderDiagram();
    const svg = container.querySelector("svg") as SVGSVGElement & {
      __zoom: { k: number; x: number; y: number };
    };
    const initialScale = svg.__zoom.k;

    fireEvent.wheel(svg, { deltaY: -100, clientX: 200, clientY: 150 });

    expect(svg.__zoom.k).toBeGreaterThan(initialScale);
  });

  // The iPadOS menu bar replays each command as its key press, so a command
  // working here is the page's own handler working.
  it("runs menu commands through its keyboard handling", async () => {
    const { container } = renderDiagram();
    const svg = container.querySelector("svg") as SVGSVGElement & {
      __zoom: { k: number; x: number; y: number };
    };
    const initialScale = svg.__zoom.k;
    act(() => {
      runMenuCommand("zoom-in");
    });
    expect(svg.__zoom.k).toBeCloseTo(initialScale * 1.2);
    act(() => {
      runMenuCommand("mode-select");
    });
    // Edit mode draws the "+"; nothing else marks it on the canvas.
    expect(container.querySelector(".add-element-btn")).toBeInTheDocument();
    act(() => {
      runMenuCommand("problems");
    });
    expect(await screen.findByTestId("problems-panel")).toBeInTheDocument();
  });

  // #39: these chords were dropped by the guard that keeps ⌘C and the like
  // from triggering single-key tool shortcuts.
  it.each(["ctrlKey", "metaKey"] as const)("zooms in, out, and back to 100%% with %s and +, −, 0", async (modifier) => {
    const { container } = renderDiagram();
    const svg = container.querySelector("svg") as SVGSVGElement & {
      __zoom: { k: number; x: number; y: number };
    };
    const initialScale = svg.__zoom.k;

    fireEvent.keyDown(document, { key: "=", [modifier]: true });
    expect(svg.__zoom.k).toBeCloseTo(initialScale * 1.2);
    fireEvent.keyDown(document, { key: "-", [modifier]: true });
    fireEvent.keyDown(document, { key: "-", [modifier]: true });
    expect(svg.__zoom.k).toBeCloseTo(initialScale / 1.2);
    // The same reset as the pill's 1:1: it glides there rather than jumping.
    fireEvent.keyDown(document, { key: "0", [modifier]: true });
    await waitFor(() => expect(svg.__zoom.k).toBeCloseTo(1), { timeout: 2000 });
  });

  it("still zooms with Shift and +", () => {
    const { container } = renderDiagram();
    const svg = container.querySelector("svg") as SVGSVGElement & {
      __zoom: { k: number; x: number; y: number };
    };
    const initialScale = svg.__zoom.k;
    fireEvent.keyDown(document, { key: "+", shiftKey: true });
    expect(svg.__zoom.k).toBeCloseTo(initialScale * 1.2);
  });

  it.each(["ctrlKey", "metaKey"] as const)(
    "keeps pinch-style zoom active for wheel input with %s",
    (modifier) => {
      const { container } = renderDiagram();
      const svg = container.querySelector("svg") as SVGSVGElement & {
        __zoom: { k: number; x: number; y: number };
      };
      const initialScale = svg.__zoom.k;

      fireEvent.wheel(svg, { deltaY: -4, [modifier]: true });

      expect(svg.__zoom.k).toBeGreaterThan(initialScale);
    },
  );

  it.each([
    { direction: "vertically", deltaX: 0, deltaY: 6 },
    { direction: "in both axes", deltaX: 8, deltaY: 6 },
  ])("pans $direction with touchpad-style wheel input", ({ deltaX, deltaY }) => {
    const { container } = renderDiagram();
    const svg = container.querySelector("svg") as SVGSVGElement & {
      __zoom: { k: number; x: number; y: number };
    };
    const initialTransform = { ...svg.__zoom };

    fireEvent.wheel(svg, { deltaX, deltaY });

    expect(svg.__zoom.k).toBe(initialTransform.k);
    expect(svg.__zoom.x).toBe(initialTransform.x - deltaX);
    expect(svg.__zoom.y).toBe(initialTransform.y - deltaY);
  });

  // Deferring the write to requestAnimationFrame measured about one frame of
  // extra lag in Electron, and the browser already paints once per frame.
  it.each([
    { kind: "pan", init: { deltaX: 3, deltaY: 2 } },
    { kind: "zoom", init: { ctrlKey: true, deltaY: -40 } },
  ])("draws the $kind from a wheel event before the event returns", ({ init }) => {
    const { container } = renderDiagram();
    const svg = container.querySelector("svg") as SVGSVGElement & {
      __zoom: { toString(): string };
    };
    const before = svg.__zoom.toString();

    fireEvent.wheel(svg, init);

    expect(svg.__zoom.toString()).not.toBe(before);
    expect(svg.querySelector("#n2")).toHaveAttribute("transform", svg.__zoom.toString());
  });

  it("updates the zoom readout once per frame, after the diagram has moved", () => {
    const { container, unmount } = renderDiagram();
    const svg = container.querySelector("svg") as SVGSVGElement & {
      __zoom: { k: number; toString(): string };
    };
    const readout = screen.getByLabelText("Zoom percentage");
    const before = (readout as HTMLInputElement).value;
    let frame: FrameRequestCallback | undefined;
    const raf = vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
      frame = callback;
      return 1;
    });
    try {
      for (let i = 0; i < 5; i++) fireEvent.wheel(svg, { ctrlKey: true, deltaY: -10 });

      expect(svg.querySelector("#n2")).toHaveAttribute("transform", svg.__zoom.toString());
      expect(raf).toHaveBeenCalledTimes(1);
      expect(readout).toHaveValue(before);

      act(() => frame!(0));
      expect(readout).toHaveValue(String(Math.round(svg.__zoom.k * 100)));
    } finally {
      unmount();
      raf.mockRestore();
    }
  });

  it("Cmd+, goes to the settings page, saying to come back here", () => {
    let landedOn: { from?: string } | null = null;
    function SettingsSpy() {
      landedOn = useLocation().state as { from?: string } | null;
      return <div data-testid="settings-page" />;
    }
    render(
      <MemoryRouter initialEntries={["/diagram"]}><NavigationProvider>
        <ThemeProvider>
          <DiagramStyleProvider>
            <DiagramProvider><NavigationDocumentGuard />
              <Routes>
                <Route path="/diagram" element={<N2Diagram />} />
                <Route path="/settings" element={<SettingsSpy />} />
              </Routes>
            </DiagramProvider>
          </DiagramStyleProvider>
        </ThemeProvider>
      </NavigationProvider></MemoryRouter>,
    );
    fireEvent.keyDown(document, { key: ",", metaKey: true });
    expect(screen.getByTestId("settings-page")).toBeInTheDocument();
    // The origin rides on the navigation so settings can offer the way back to
    // the diagram rather than dumping an unsaved one at the home screen.
    expect(landedOn).toEqual({ from: "/diagram" });
  });

  it("applies the stored diagram style template to element strokes", () => {
    localStorage.setItem("prelude-theme", "light");
    localStorage.setItem(
      "prelude-diagram-style",
      JSON.stringify({
        baseId: "classic",
        custom: true,
        style: { elements: { explicit: { strokeColor: "#123456" } } },
        boundary: { groupStroke: "#a9c7e8", groupDash: "10 10" },
      }),
    );
    try {
      const data = new N2Data();
      data.disciplines.push(new N2Element("Aero", "aero", "explicit"));
      const { container } = renderDiagramWithData(data);
      const strokes = Array.from(container.querySelectorAll("#n2 rect")).map(
        (r) => (r as SVGRectElement).style.stroke,
      );
      expect(strokes.some((s) => s === "#123456" || s === "rgb(18, 52, 86)")).toBe(true);
    } finally {
      localStorage.clear();
      document.documentElement.classList.remove("light");
    }
  });

  it("'+' button appears in select mode", async () => {
    const { container } = renderDiagram();
    // Switch to select mode
    await act(async () => {
      await userEvent.keyboard("a");
    });
    const addBtn = container.querySelector(".add-element-btn");
    expect(addBtn).toBeInTheDocument();
  });

  it("uses the themed insertion controls and highlights the destination in the active accent", async () => {
    localStorage.setItem("prelude-palette", "ember");
    const data = new N2Data();
    data.disciplines.push(new N2Element("Wing", "wing", "explicit"));
    const { container } = renderDiagramWithData(data);
    await act(async () => {
      await userEvent.keyboard("a");
    });
    const ember = findPalette("ember").modes.dark;
    expect(container.querySelector(".add-element-btn")).toHaveClass("diagram-add");
    expect(container.querySelector(".add-target-outline")).toHaveAttribute("stroke", ember.accent[500]);
    for (const name of ["Insert before Wing", "Add element"]) {
      const button = screen.getByRole("button", { name });
      const backing = button.querySelector("circle");
      expect(backing).toHaveAttribute("fill", ember.chrome[900]);
      expect(backing).toHaveAttribute("stroke", ember.chrome[900]);
      expect(backing).toHaveAttribute("pointer-events", "none");
    }
  });

  it("'+' button does not appear in pan mode", () => {
    const { container } = renderDiagram();
    // Default mode is pan
    const addBtn = container.querySelector(".add-element-btn");
    expect(addBtn).not.toBeInTheDocument();
  });

  it("clicking '+' button opens the add element menu", async () => {
    const { container } = renderDiagram();
    // Switch to select mode
    await act(async () => {
      await userEvent.keyboard("a");
    });
    const addBtn = container.querySelector(".add-element-btn") as SVGGElement;
    expect(addBtn).toBeInTheDocument();

    // Click the button
    await act(async () => {
      addBtn.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 100, clientY: 100 }));
    });

    expect(screen.getByTestId("add-element-menu")).toBeInTheDocument();
    expect(screen.getByText("Custom Element")).toBeInTheDocument();
  });

  // The library is offered straight from the canvas: a type does not have to be
  // added to the diagram on the Element Types screen before it can be placed.
  describe("adding an element from the library", () => {
    // The diagram's own types and templates[] are only observable through the
    // context, so a probe renders what the real provider ends up holding.
    function Probe() {
      const { n2Data } = useDiagram();
      const first = n2Data?.disciplines[0];
      return (
        <>
          <p data-testid="probe">
            {(n2Data?.templates ?? []).map((t) => `${t.id}/${t.name}/${t.type}`).join(",")}|
            {(n2Data?.disciplines ?? []).map((d) => `${d.name}#${d.id}:${d.templateId ?? "-"}`).join(",")}
          </p>
          <p data-testid="probe-ports">
            {(first?.inputs ?? []).join(",")}|{(first?.outputs ?? []).join(",")}
          </p>
          <p data-testid="probe-config">{first && JSON.stringify(instanceFields(first))}</p>
        </>
      );
    }

    async function openMenu(data = new N2Data()) {
      const { container } = render(
        <MemoryRouter><NavigationProvider>
          <ThemeProvider>
            <DiagramStyleProvider>
              <DiagramProvider><NavigationDocumentGuard />
                <LoadDiagram data={data} />
                <N2Diagram />
                <Probe />
              </DiagramProvider>
            </DiagramStyleProvider>
          </ThemeProvider>
        </NavigationProvider></MemoryRouter>,
      );
      await act(async () => {
        await userEvent.keyboard("a");
      });
      expect(container.querySelector(".add-element-btn")).toBeNull();
      await userEvent.click(screen.getByRole("button", { name: "Add first element" }));
      return container;
    }

    const probe = () => screen.getByTestId("probe").textContent!;
    // A placed element renders its name on the canvas as well, so a pick has to
    // be scoped to the menu or it matches the label it just created.
    const menu = () => within(screen.getByTestId("add-element-menu"));

    it("offers the shipped types even though the diagram defines none", async () => {
      await openMenu();

      // No diagram types yet, so the catalog is the only group.
      expect(screen.getByTestId("menu-group-heading")).toHaveTextContent("Library");
      const rows = screen.getAllByTestId("add-from-template");
      expect(rows.length).toBe(BUILTIN_ELEMENT_TEMPLATES.length);
      expect(screen.getByText(BUILTIN_ELEMENT_TEMPLATES[0]!.name)).toBeInTheDocument();
    });

    // The library id is namespaced (builtin_*); the diagram slugs its own.
    const slugOf = (name: string) =>
      name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

    it("places the element outright, named after the type, without a form", async () => {
      const builtin = BUILTIN_ELEMENT_TEMPLATES.find(t => t.type === "driver")!;
      await openMenu();
      expect(probe()).toBe("|");

      await act(async () => {
        await userEvent.click(menu().getByText(builtin.name));
      });

      // No modal: the type already answered everything the form would ask.
      expect(screen.queryByTestId("element-inspector")).toBeNull();
      expect(screen.queryByTestId("add-element-menu")).toBeNull();

      const slug = slugOf(builtin.name);
      const [templates, elements] = probe().split("|");
      expect(templates).toBe(`${slug}/${builtin.name}/${builtin.type}`);
      // Named after the type, with a numbered id derived from that name.
      expect(elements).toBe(`${builtin.name}#${slug}_1:${slug}`);
    });

    it("places Kulfan immediately with resolved dimensions and no overrides", async () => {
      await openMenu();
      await userEvent.click(menu().getByText("Scirocco Kulfan"));
      expect(screen.queryByTestId("element-inspector")).toBeNull();
      expect(screen.queryByTestId("add-element-menu")).toBeNull();
      expect(probe()).toContain("Scirocco Kulfan#scirocco_kulfan_1:scirocco_kulfan");
      expect(JSON.parse(screen.getByTestId("probe-config").textContent!)).toMatchObject({
        optionOverrides: {}, options: { npanel: 200, n_cst_upper: 6, te_lower: 0 },
        shapes: { x: [402], cst_upper: [6] },
      });
    });

    it("places Zephyr Mesh with defaults from keyboard search", async () => {
      await openMenu();
      await userEvent.type(menu().getByTestId("template-search"), "Zephyr Mesh{Enter}");
      expect(screen.queryByTestId("element-inspector")).toBeNull();
      expect(JSON.parse(screen.getByTestId("probe-config").textContent!)).toMatchObject({
        optionOverrides: {}, options: { nx: 1, ny: 1, y_duplicated: false }, shapes: { mesh: [12] },
      });
    });

    it("opens setup for a required value and accepts only that value", async () => {
      const data = new N2Data();
      const template = new N2Template("aero", "Aero", "explicit");
      setTemplateMetadata(template, { configuration: {
        options: [{ name: "stations", type: "int", required: true }, { name: "file", type: "string" }],
        variables: [{ name: "lift", side: "output", shape: "stations" }],
        exclusions: [],
      } });
      data.templates.push(template);
      await openMenu(data);
      await userEvent.click(menu().getByText("Aero"));
      const setup = within(screen.getByRole("dialog", { name: "Add Aero" }));
      expect(setup.getByRole("alert")).toHaveTextContent("Enter a value for stations");
      await userEvent.type(setup.getByLabelText("stations"), "5");
      expect(setup.getByText("lift [5]")).toBeVisible();
      await userEvent.click(setup.getByRole("button", { name: "Add" }));
      expect(JSON.parse(screen.getByTestId("probe-config").textContent!).options).toEqual({ stations: 5 });
    });

    it("uses the selected version for direct placement, required setup and the version picker", async () => {
      const data = new N2Data();
      const template = new N2Template("flow", "Flow", "explicit");
      setTemplateMetadata(template, {
        versions: ["1", "2", "3"], defaultVersion: "1",
        versionDefinitions: {
          "1": { inputs: ["angle"], outputs: ["lift"] },
          "2": { inputs: [], outputs: ["moment"], configuration: {
            options: [{ name: "n", type: "int", required: true }],
            variables: [{ name: "mesh", side: "input", shape: "n" }], exclusions: [],
          } },
          "3": { inputs: ["shape"], outputs: ["loads"], configuration: {
            options: [{ name: "sweep", type: "bool", default: "true" }], variables: [], exclusions: [],
          } },
        },
      });
      data.templates.push(template);
      await openMenu(data);
      await userEvent.click(menu().getByLabelText("Versions of Flow"));
      expect(menu().getByRole("button", { name: "Configure Flow at version 3" })).toBeVisible();
      await userEvent.click(menu().getByTitle("Configure Flow at version 2"));
      const setup = within(screen.getByRole("dialog", { name: "Add Flow" }));
      expect(setup.getByRole("alert")).toHaveTextContent("Enter a value for n");
      await userEvent.type(setup.getByLabelText("n"), "3");
      expect(setup.getByText("mesh [3]")).toBeVisible();
      await userEvent.selectOptions(setup.getByLabelText("Version"), "1");
      expect(setup.queryByLabelText("n")).toBeNull();
      expect(setup.getByText("lift")).toBeVisible();
      await userEvent.selectOptions(setup.getByLabelText("Version"), "3");
      expect(setup.getByLabelText("sweep")).toHaveValue("true");
      expect(setup.getByText("loads")).toBeVisible();
      await userEvent.click(setup.getByRole("button", { name: "Add" }));
      expect(screen.getByTestId("probe-ports").textContent).toBe("shape|loads");
    });

    it("places Scirocco without requesting optional geometry or writing placeholder options", async () => {
      await openMenu();
      await userEvent.click(menu().getByText("Scirocco"));
      expect(screen.queryByTestId("element-inspector")).toBeNull();
      expect(screen.getByTestId("probe-ports").textContent).toBe("x,alpha,Re,Ma|cl,cd,cm");
      const config = JSON.parse(screen.getByTestId("probe-config").textContent!);
      expect(config.options).toEqual({ npanel: 199, warm_start: false });
      expect(config.optionOverrides).toEqual({});
      expect(config.shapes.x).toEqual([400]);
    });

    it("lets Scirocco geometry be cleared while setting an independent option", async () => {
      await openMenu();
      await userEvent.click(menu().getByRole("button", { name: "Configure Scirocco" }));
      const setup = within(screen.getByRole("dialog", { name: "Add Scirocco" }));
      expect(setup.getByLabelText("naca")).toHaveValue("");
      expect(setup.getByLabelText("warm_start")).toHaveValue("false");
      expect(setup.getByLabelText("npanel")).toHaveValue("199");
      expect(probe()).toBe("|");
      await userEvent.type(setup.getByLabelText("naca"), "0012");
      await userEvent.clear(setup.getByLabelText("naca"));
      fireEvent.change(setup.getByLabelText("npanel"), { target: { value: "200" } });
      expect(setup.getByText("x [402]")).toBeVisible();
      await userEvent.click(setup.getByRole("button", { name: "Add" }));
      expect(JSON.parse(screen.getByTestId("probe-config").textContent!).optionOverrides).toEqual({ npanel: "200" });
    });

    it("opens Kulfan setup on touch with a live preview and no custom element controls", async () => {
      await openMenu();
      resetInputKind("touch");
      const choice = menu().getByTitle("Configure Scirocco Kulfan");
      expect(choice).toHaveAttribute("aria-haspopup", "dialog");
      fireEvent.click(choice);
      const setup = within(screen.getByRole("dialog", { name: "Add Scirocco Kulfan" }));
      await new Promise(resolve => requestAnimationFrame(resolve));
      expect(setup.getByLabelText("n_cst_upper")).not.toHaveFocus();
      expect(setup.getByLabelText("n_cst_upper")).toHaveValue("6");
      expect(setup.getByLabelText("te_lower")).toHaveValue("0");
      expect(setup.getByRole("combobox", { name: "Version" })).toHaveDisplayValue("Type default (v0.4.0)");
      for (const field of ["Type", "Name", "ID", "Inputs", "Outputs"]) {
        expect(setup.queryByRole("textbox", { name: field })).toBeNull();
        expect(setup.queryByRole("combobox", { name: field })).toBeNull();
      }
      expect(setup.queryByRole("button", { name: /Unlink|Add input|Add output|Remove/ })).toBeNull();
      const preview = within(setup.getByRole("region", { name: "Variable preview" }));
      expect(preview.getByRole("list", { name: "Inputs" })).toHaveTextContent("cst_upper [6]");
      expect(preview.getByRole("list", { name: "Outputs" })).toHaveTextContent("x [402]");
      fireEvent.change(setup.getByLabelText("n_cst_upper"), { target: { value: "8" } });
      expect(preview.getByText("cst_upper [8]")).toBeVisible();
      expect(preview.getByText("smoothness_upper [6]")).toBeVisible();
      fireEvent.change(setup.getByLabelText("npanel"), { target: { value: "199" } });
      expect(preview.getByRole("alert")).toHaveTextContent("even npanel");
      expect(preview.queryByRole("list")).toBeNull();
      fireEvent.click(setup.getByRole("button", { name: "Add" }));
      expect(probe()).toBe("|");
      fireEvent.change(setup.getByLabelText("npanel"), { target: { value: "100" } });
      expect(preview.getByText("x [202]")).toBeVisible();
      fireEvent.click(setup.getByRole("button", { name: "Cancel" }));
      expect(probe()).toBe("|");
      expect(screen.queryByRole("dialog", { name: "Add Scirocco Kulfan" })).toBeNull();
    });

    it("switches Zephyr Mesh releases in setup and places the previewed interface", async () => {
      await openMenu();
      await userEvent.click(menu().getByTitle("Configure Zephyr Mesh"));
      const setup = within(screen.getByRole("dialog", { name: "Add Zephyr Mesh" }));
      fireEvent.change(setup.getByLabelText("ny"), { target: { value: "4" } });
      expect(setup.getByText("eta [5]")).toBeVisible();
      await userEvent.selectOptions(setup.getByLabelText("Version"), "v0.1.0");
      expect(setup.queryByLabelText("y_duplicated")).toBeNull();
      expect(setup.getByLabelText("cosine_spanwise_spacing")).toHaveValue("false");
      expect(setup.queryByText("eta [5]")).toBeNull();
      expect(setup.getByText("yle [5]")).toBeVisible();
      await userEvent.click(setup.getByRole("button", { name: "Add" }));
      expect(screen.getByTestId("probe-ports").textContent).toBe("chord,twist,xle,yle,zle|mesh");
    });

    it("places a configured Philote discipline with its chosen ports", async () => {
      await openMenu();
      await userEvent.click(menu().getByRole("button", { name: "Configure Bora" }));
      const preview = within(screen.getByRole("region", { name: "Variable preview" }));
      expect(preview.queryByText("mach [1]")).toBeNull();
      expect(preview.queryByText("mach_dd [1]")).toBeNull();
      await userEvent.selectOptions(screen.getByLabelText("include_corrections"), "true");
      expect(preview.getByRole("list", { name: "Inputs" })).toHaveTextContent("mach [1]");
      expect(preview.getByRole("list", { name: "Outputs" })).toHaveTextContent("mach_dd [1]");
      await userEvent.type(screen.getByLabelText("control_surface_hinge_points"), "0.7,0.8");
      expect(screen.getByText("control_surface_deflections [2]")).toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Add" }));
      expect(screen.getByTestId("probe-ports").textContent).toBe(
        "upper_weights,lower_weights,leading_edge_weight,TE_thickness,alpha,Re,n_crit,xtr_upper,xtr_lower,mach,control_surface_deflections|" +
        "CL,CD,CM,Top_Xtr,Bot_Xtr,analysis_confidence,Cpmin,Cpmin_0,mach_crit,mach_dd",
      );
    });

    it("deconflicts only the id when that type is placed again", async () => {
      const builtin = BUILTIN_ELEMENT_TEMPLATES.find(t => t.type === "driver")!;
      await openMenu();

      await act(async () => {
        await userEvent.click(menu().getByText(builtin.name));
      });
      // Reopen the menu for a second element of the same type.
      await act(async () => {
        await userEvent.keyboard("a");
      });
      const addBtn = document.querySelector(".add-element-btn") as SVGGElement;
      await act(async () => {
        addBtn.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 100, clientY: 100 }));
      });
      await act(async () => {
        await userEvent.click(menu().getByText(builtin.name));
      });

      const slug = slugOf(builtin.name);
      const [templates, elements] = probe().split("|");
      expect(templates).toBe(`${slug}/${builtin.name}/${builtin.type}`);
      // Both keep the type's name; only the id, which has to be unique, differs.
      // Sorted because the second click landed on the leading gap.
      expect(elements!.split(",").sort()).toEqual([
        `${builtin.name}#${slug}_1:${slug}`,
        `${builtin.name}#${slug}_2:${slug}`,
      ]);
    });

    it("still opens the form for a custom element", async () => {
      await openMenu();

      await act(async () => {
        await userEvent.click(screen.getByTestId("add-custom-element"));
      });

      expect(screen.getByTestId("element-inspector")).toBeInTheDocument();
      expect(probe()).toBe("|");
    });
  });

  // WebKit reports a pinch through GestureEvent rather than the Ctrl-modified
  // wheel Chromium uses, so on iPadOS an unhandled pinch reads as a pan.
  describe("pinch zoom via WebKit gesture events", () => {
    function gesture(type: string, scale: number, x = 100, y = 100) {
      const event = new UIEvent(type, { bubbles: true, cancelable: true });
      Object.defineProperties(event, {
        scale: { value: scale },
        clientX: { value: x },
        clientY: { value: y },
      });
      return event;
    }

    function scaleOf(svg: SVGSVGElement) {
      const transform = svg.querySelector("#n2")?.getAttribute("transform") ?? "";
      return Number(/scale\(([\d.]+)\)/.exec(transform)?.[1] ?? 1);
    }

    // In pan and export mode d3.zoom's own filter admits touchstart, so it
    // already handles a screen pinch there and this path defers to it. Select
    // mode is where the GestureEvent path actually owns the gesture.
    async function renderInSelectMode() {
      const { container } = renderDiagram();
      await act(async () => {
        await userEvent.keyboard("a");
      });
      return container;
    }

    it("zooms in on a spreading pinch", async () => {
      const container = await renderInSelectMode();
      const svg = container.querySelector("svg") as SVGSVGElement;
      await act(async () => {
        svg.dispatchEvent(gesture("gesturestart", 1));
        svg.dispatchEvent(gesture("gesturechange", 2));
        svg.dispatchEvent(gesture("gestureend", 2));
      });
      expect(scaleOf(svg)).toBeGreaterThan(1);
    });

    it("treats scale as cumulative rather than compounding it per event", async () => {
      const container = await renderInSelectMode();
      const svg = container.querySelector("svg") as SVGSVGElement;
      await act(async () => {
        svg.dispatchEvent(gesture("gesturestart", 1));
        // Three reports of the same cumulative scale must settle at 2x, not 8x.
        svg.dispatchEvent(gesture("gesturechange", 2));
        svg.dispatchEvent(gesture("gesturechange", 2));
        svg.dispatchEvent(gesture("gesturechange", 2));
        svg.dispatchEvent(gesture("gestureend", 2));
      });
      expect(scaleOf(svg)).toBeCloseTo(2, 1);
    });

    it("ignores the wheel stream while a pinch is running", async () => {
      const container = await renderInSelectMode();
      const svg = container.querySelector("svg") as SVGSVGElement;
      await act(async () => {
        svg.dispatchEvent(gesture("gesturestart", 1));
        svg.dispatchEvent(gesture("gesturechange", 2));
      });
      const during = scaleOf(svg);
      await act(async () => {
        // WebKit also emits wheel events through a pinch; acting on both would
        // pan the diagram out from under the gesture.
        svg.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaX: 40, deltaY: 40 }));
      });
      expect(scaleOf(svg)).toBe(during);
    });

    // iPadOS never tells web content about a trackpad pinch, so
    // PreludeViewController observes it natively and calls in through here.
    describe("trackpad pinch forwarded from the native layer", () => {
      type NativePinch = (phase: string, scale: number, x: number, y: number) => void;
      const bridge = () => (window as unknown as { __preludePinch?: NativePinch }).__preludePinch;

      it("exposes the hook the native recognizer calls", async () => {
        await renderInSelectMode();
        expect(bridge()).toBeInstanceOf(Function);
      });

      it("zooms the diagram rather than the interface", async () => {
        const container = await renderInSelectMode();
        const svg = container.querySelector("svg") as SVGSVGElement;
        // jsdom has no layout, so stand in for the hit test the guard performs.
        const spy = vi.spyOn(document, "elementFromPoint").mockReturnValue(svg);
        await act(async () => {
          bridge()?.("start", 1, 100, 100);
          bridge()?.("change", 2, 100, 100);
          bridge()?.("end", 2, 100, 100);
        });
        expect(scaleOf(svg)).toBeCloseTo(2, 1);
        spy.mockRestore();
      });

      // A real trackpad gesture was seen ending with a touch still down. If an
      // end is ever dropped the renderer keeps believing a pinch is running,
      // and handleWheel returns early forever — panning dies silently.
      it("hands the wheel back after the pinch ends", async () => {
        const container = await renderInSelectMode();
        const svg = container.querySelector("svg") as SVGSVGElement;
        const spy = vi.spyOn(document, "elementFromPoint").mockReturnValue(svg);
        await act(async () => {
          bridge()?.("start", 1, 100, 100);
          bridge()?.("change", 2, 100, 100);
          bridge()?.("end", 2, 100, 100);
        });
        spy.mockRestore();

        const before = scaleOf(svg);
        await act(async () => {
          svg.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, ctrlKey: true, deltaY: -100 }));
        });
        expect(scaleOf(svg)).not.toBe(before);
      });

      it("ignores a pinch that did not start over the canvas", async () => {
        const container = await renderInSelectMode();
        const svg = container.querySelector("svg") as SVGSVGElement;
        // The native recognizer spans the whole web view, so a pinch begun on
        // the toolbar must not zoom the diagram behind it.
        const spy = vi.spyOn(document, "elementFromPoint").mockReturnValue(document.body);
        await act(async () => {
          bridge()?.("start", 1, 10, 10);
          bridge()?.("change", 3, 10, 10);
        });
        expect(scaleOf(svg)).toBe(1);
        spy.mockRestore();
      });
    });

    it("hands the wheel back once the pinch ends", async () => {
      const container = await renderInSelectMode();
      const svg = container.querySelector("svg") as SVGSVGElement;
      await act(async () => {
        svg.dispatchEvent(gesture("gesturestart", 1));
        svg.dispatchEvent(gesture("gesturechange", 2));
        svg.dispatchEvent(gesture("gestureend", 2));
      });
      const after = scaleOf(svg);
      await act(async () => {
        svg.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, ctrlKey: true, deltaY: -100 }));
      });
      expect(scaleOf(svg)).not.toBe(after);
    });
  });

  // Cmd+click builds a multi-selection, which a bare tablet has no way to
  // express; a long press stands in for it.
  describe("long press as touch multi-select", () => {
    // Real timers on purpose. Installing fake ones corrupts d3-timer's cached
    // clock for the rest of the file, and the transition tests fail after it.
    const wait = (ms: number) => act(async () => {
      await new Promise((resolve) => setTimeout(resolve, ms));
    });

    function pointer(type: string, pointerType: string) {
      const event = new MouseEvent(type, { bubbles: true, clientX: 50, clientY: 50 });
      Object.defineProperty(event, "pointerType", { value: pointerType });
      return event;
    }

    async function renderTwoElements() {
      const data = new N2Data();
      data.disciplines.push(new N2Element("A", "a", "explicit"), new N2Element("B", "b", "explicit"));
      const { container } = renderDiagramWithData(data);
      await act(async () => {
        await userEvent.keyboard("a");
      });
      return container;
    }

    const firstHandle = (container: HTMLElement) =>
      container.querySelector(".edit-click-handle") as SVGRectElement;
    const selected = (container: HTMLElement) => container.querySelectorAll(".select-highlight").length;

    async function longPress(container: HTMLElement, pointerType = "touch") {
      const handle = firstHandle(container);
      await act(async () => {
        handle.dispatchEvent(pointer("pointerdown", pointerType));
      });
      await wait(650);
      await act(async () => {
        handle.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      });
    }

    it("selects on a long press instead of opening the editor", async () => {
      const container = await renderTwoElements();
      await longPress(container);
      expect(selected(container)).toBe(1);
    });

    // A finger has no hover to say which element it is about to act on, so
    // its first tap only says which; the selection bar carries the actions.
    async function tap(handle: Element, pointerType = "touch") {
      await act(async () => {
        handle.dispatchEvent(pointer("pointerdown", pointerType));
        handle.dispatchEvent(pointer("pointerup", pointerType));
        handle.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      });
    }
    const handles = (container: HTMLElement) => Array.from(container.querySelectorAll(".edit-click-handle"));

    it("a brief tap selects, and puts the actions on the selection bar", async () => {
      const container = await renderTwoElements();
      await tap(firstHandle(container));
      expect(selected(container)).toBe(1);
      expect(screen.queryByTestId("element-name-input")).not.toBeInTheDocument();
      expect(screen.getByTestId("selection-edit-btn")).toBeInTheDocument();
      expect(screen.getByTestId("selection-delete-btn")).toBeInTheDocument();
    });

    it("a tap on an element's edge, pressed on the canvas beside it, still only selects", async () => {
      const container = await renderTwoElements();
      const svg = container.querySelector("svg")!;
      await act(async () => {
        svg.dispatchEvent(pointer("pointerdown", "touch"));
        svg.dispatchEvent(pointer("pointerup", "touch"));
        firstHandle(container).dispatchEvent(new MouseEvent("click", { bubbles: true }));
      });
      expect(selected(container)).toBe(1);
      expect(screen.queryByTestId("element-name-input")).not.toBeInTheDocument();
    });

    it("a tap on the selected element opens it", async () => {
      const container = await renderTwoElements();
      await tap(firstHandle(container));
      await tap(firstHandle(container));
      expect(screen.getByTestId("element-name-input")).toHaveValue("A");
    });

    it("a tap on another element moves the selection to it", async () => {
      const container = await renderTwoElements();
      await tap(handles(container)[0]);
      await tap(handles(container)[1]);
      expect(selected(container)).toBe(1);
      expect(screen.getByTestId("selection-chip-b")).toBeInTheDocument();
      expect(screen.queryByTestId("selection-chip-a")).not.toBeInTheDocument();
    });

    it("once several are selected, a tap adds or removes one", async () => {
      const container = await renderTwoElements();
      await tap(handles(container)[1]);
      await longPress(container);
      expect(selected(container)).toBe(2);
      await tap(handles(container)[1]);
      expect(selected(container)).toBe(1);
      expect(screen.getByTestId("selection-chip-a")).toBeInTheDocument();
    });

    it("a tap on bare canvas lets the selection go", async () => {
      const container = await renderTwoElements();
      await tap(firstHandle(container));
      const svg = container.querySelector("svg") as SVGSVGElement;
      await act(async () => {
        svg.dispatchEvent(pointer("pointerdown", "touch"));
        svg.dispatchEvent(pointer("pointerup", "touch"));
      });
      expect(selected(container)).toBe(0);
    });

    it("a mouse click still opens the editor at once", async () => {
      const container = await renderTwoElements();
      await tap(firstHandle(container), "mouse");
      expect(selected(container)).toBe(0);
      expect(screen.getByTestId("element-name-input")).toHaveValue("A");
    });

    it("the bar's Edit opens the selected element, and Delete removes it", async () => {
      const container = await renderTwoElements();
      await tap(firstHandle(container));
      await userEvent.click(screen.getByTestId("selection-edit-btn"));
      expect(screen.getByTestId("element-name-input")).toHaveValue("A");
      await userEvent.keyboard("{Escape}");
      await userEvent.click(screen.getByTestId("selection-delete-btn"));
      expect(handles(container)).toHaveLength(1);
      expect(screen.queryByTestId("selection-bar")).not.toBeInTheDocument();
    });

    // A slow mouse click must still edit; the trackpad already has Cmd+click,
    // and starting a timer for it would turn a slow click into a selection.
    it("ignores a slow mouse press", async () => {
      const container = await renderTwoElements();
      await longPress(container, "mouse");
      expect(selected(container)).toBe(0);
    });

    it("a second long press deselects", async () => {
      const container = await renderTwoElements();
      await longPress(container);
      expect(selected(container)).toBe(1);
      await longPress(container);
      expect(selected(container)).toBe(0);
    });

    it("lifting a finger early cancels the press", async () => {
      const container = await renderTwoElements();
      const handle = firstHandle(container);
      await act(async () => {
        handle.dispatchEvent(pointer("pointerdown", "touch"));
        handle.dispatchEvent(pointer("pointerup", "touch"));
      });
      await wait(650);
      expect(selected(container)).toBe(0);
    });
  });

  describe("persistent insertion points", () => {
    function pointerEvent(type: string, x: number, y: number, pointerType: string) {
      // jsdom does not implement PointerEvent; the handler only reads
      // pointerType and the client coords, which a MouseEvent carries.
      const event = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y });
      Object.defineProperty(event, "pointerType", { value: pointerType });
      return event;
    }

    async function renderTwoElementDiagram() {
      const data = new N2Data();
      data.disciplines.push(new N2Element("A", "a", "explicit"), new N2Element("B", "b", "explicit"));
      const { container } = renderDiagramWithData(data);
      await act(async () => {
        await userEvent.keyboard("a"); // select mode
      });
      return {
        svg: container.querySelector("svg") as SVGSVGElement,
        addBtn: container.querySelector(".add-element-btn") as SVGGElement,
      };
    }

    it("shows each gap once, with the last button centered on the final corner at every zoom", async () => {
      const { svg, addBtn } = await renderTwoElementDiagram();
      const append = screen.getByRole("button", { name: "Add element" });
      expect(append).toBeVisible();
      expect(append).toHaveTextContent(/^$/);
      expect(svg.querySelectorAll(".add-element-btn")).toHaveLength(2);
      expect(screen.getByRole("button", { name: "Insert before A" })).toBeVisible();
      expect(screen.getByRole("button", { name: "Insert before B" })).toBeVisible();
      const last = svg.querySelectorAll(".edit-click-handle")[1];
      const x = Number(last.getAttribute("x")) + Number(last.getAttribute("width"));
      const y = Number(last.getAttribute("y")) + Number(last.getAttribute("height"));
      const expectAtCorner = () => {
        const camera = zoomTransform(svg);
        expect(append.style.transform).toBe(`translate(${camera.applyX(x)}px, ${camera.applyY(y)}px) translate(-50%, -50%) scale(${camera.k})`);
      };
      expectAtCorner();
      expect(append.querySelector("circle")?.getAttribute("r")).toBe(addBtn.querySelector("circle")?.getAttribute("r"));
      fireEvent.mouseMove(svg, { clientX: x, clientY: y });
      expect(svg.querySelectorAll(".add-element-btn")).toHaveLength(2);
      const before = append.style.transform;
      fireEvent.keyDown(document, { key: "-", code: "Minus", shiftKey: true });
      expect(append.style.transform).not.toBe(before);
      expectAtCorner();
      await userEvent.keyboard("v");
      expect(append).not.toBeInTheDocument();
      expect(svg.querySelector(".diagram-add, .add-target-outline")).toBeNull();
    });

    it("keeps the final add button on the corner as the diagram slides back after a rename", async () => {
      const { container } = renderDiagramWithData(tutorialById("start")!.diagram(), true);
      await userEvent.keyboard("a");
      const svg = container.querySelector("svg")!;
      const before = zoomTransform(svg);
      // Performance would sit 100px inside the inspector's clearance.
      svg.querySelector<SVGRectElement>("g.element-group > rect#perf")!.getBoundingClientRect =
        () => new DOMRect(window.innerWidth - 340, 100, 80, 44);
      const handle = () => svg.querySelector('.edit-click-handle[data-element-id="perf"]')!;
      fireEvent.click(handle());
      await waitFor(() => expect(zoomTransform(svg).x).toBe(before.x - 100), { timeout: 2000 });
      fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Wing Performance" } });
      fireEvent.click(within(screen.getByTestId("element-inspector")).getByRole("button", { name: "Save" }));
      await waitFor(() => expect(zoomTransform(svg).x).toBe(before.x), { timeout: 2000 });

      expect(svg.querySelector("#n2")).toHaveAttribute("transform", before.toString());
      const last = handle();
      const x = Number(last.getAttribute("x")) + Number(last.getAttribute("width"));
      const y = Number(last.getAttribute("y")) + Number(last.getAttribute("height"));
      expect(screen.getByRole("button", { name: "Add element" }).style.transform)
        .toBe(`translate(${before.applyX(x)}px, ${before.applyY(y)}px) translate(-50%, -50%) scale(${before.k})`);
    });

    it.each(["mouse", "touch", "pen"])("leaves a discipline added by %s without a keyboard outline", async pointerType => {
      const { svg } = await renderTwoElementDiagram();
      act(() => svg.focus());
      await userEvent.keyboard("{End}");
      expect(svg.querySelector(".keyboard-target")).toBeInTheDocument();
      const add = screen.getByRole("button", { name: "Add element" });
      fireEvent(add, pointerEvent("pointerdown", 100, 100, pointerType));
      fireEvent.click(add);
      const search = screen.getByTestId("template-search");
      act(() => search.focus());
      const type = BUILTIN_ELEMENT_TEMPLATES.find(t => t.type === "driver")!;
      await userEvent.keyboard(type.name);
      const result = screen.getAllByTestId("add-from-template")[0];
      fireEvent(result, pointerEvent("pointerdown", 100, 150, pointerType));
      fireEvent.click(result);
      expect(svg.querySelectorAll(".edit-click-handle")).toHaveLength(3);
      expect(svg.querySelector(".keyboard-target")).toBeNull();
      expect(screen.getByRole("application")).not.toHaveAccessibleDescription(/Enter to edit/);
      act(() => svg.focus());
      await userEvent.keyboard("{ArrowLeft}");
      expect(svg.querySelector(".keyboard-target rect")).toBeInTheDocument();
      expect(svg).toHaveAccessibleDescription(/B\. Enter to edit/);
    });

    it("stops showing keyboard hints when the pointer takes over in the custom form", async () => {
      const { svg } = await renderTwoElementDiagram();
      act(() => svg.focus());
      await userEvent.tab();
      await userEvent.keyboard("{Enter}");
      await waitFor(() => expect(screen.getByTestId("template-search")).toHaveFocus());
      await userEvent.keyboard("{Enter}");
      await waitFor(() => expect(screen.getByTestId("element-name-input")).toHaveFocus());
      await userEvent.keyboard("Wing");
      await userEvent.click(screen.getByRole("button", { name: "Add" }));
      expect(svg).toHaveTextContent("Wing");
      expect(svg.querySelector(".keyboard-target")).toBeNull();
      expect(svg).not.toHaveAccessibleDescription(/Enter to edit/);
    });

    it("keeps the new discipline as the visible target after keyboard insertion", async () => {
      const { svg } = await renderTwoElementDiagram();
      act(() => svg.focus());
      await userEvent.tab();
      await userEvent.keyboard("{Enter}");
      await waitFor(() => expect(screen.getByTestId("template-search")).toHaveFocus());
      await userEvent.keyboard("DOE{ArrowDown}{Enter}");
      expect(svg).toHaveFocus();
      expect(svg.querySelector(".keyboard-target rect")).toBeInTheDocument();
      expect(svg).toHaveAccessibleDescription(expect.stringContaining("DOE"));
    });

    it.each(["Insert before B", "Add element"])("anchors search at the centre of %s for an off-centre tap", async name => {
      await renderTwoElementDiagram();
      resetInputKind("touch");
      const button = screen.getByRole("button", { name });
      button.getBoundingClientRect = () => new DOMRect(300, 428, 44, 44);
      fireEvent.click(button, { clientX: 322, clientY: 431 });
      // jsdom gives the field itself zero height and no offset in the header.
      expect(screen.getByTestId("add-element-menu").style.top).toBe("450px");
    });

    it("appends directly from the persistent + on touch and moves it after insertion", async () => {
      const { svg, addBtn } = await renderTwoElementDiagram();
      const append = screen.getByRole("button", { name: "Add element" });
      const before = append.style.transform;
      resetInputKind("touch");
      fireEvent.click(append);
      expect(screen.getByLabelText("Position")).toHaveValue("2");
      expect(addBtn).toBeVisible();
      fireEvent.click(screen.getByTitle("Add a new element of type DOE"));
      expect(svg.querySelectorAll(".edit-click-handle")).toHaveLength(3);
      expect(screen.getByRole("button", { name: "Add element" }).style.transform).not.toBe(before);
    });

    it("opens an earlier gap with one tap and keeps every choice in the same picker", async () => {
      await renderTwoElementDiagram();
      resetInputKind("touch");
      const gap = screen.getByRole("button", { name: "Insert before B" });
      expect(gap.querySelector(".add-element-hit")).toHaveAttribute("r", "22");
      fireEvent.click(gap);
      expect(screen.getByLabelText("Position")).toHaveValue("1");
      fireEvent.click(screen.getByTestId("add-custom-element"));
      await userEvent.type(screen.getByTestId("element-name-input"), "Middle{Enter}");
      expect(Array.from(document.querySelectorAll("g.element-group text"), t => t.textContent)).toEqual(["A", "Middle", "B"]);
    });

    it("does not move or open a button when a finger pans or taps bare canvas", async () => {
      const { svg, addBtn } = await renderTwoElementDiagram();
      const start = addBtn.getAttribute("transform");
      for (const end of [50, 200]) {
        fireEvent(svg, pointerEvent("pointerdown", 50, 50, "touch"));
        fireEvent(svg, pointerEvent("pointerup", end, end, "touch"));
        fireEvent.mouseMove(svg, { clientX: end, clientY: end });
        expect(addBtn).toHaveAttribute("transform", start);
        expect(screen.queryByTestId("add-element-menu")).toBeNull();
      }
    });

    it("never arms a corner button under a finger", async () => {
      const { svg } = await renderTwoElementDiagram();
      const del = svg.querySelector(".delete-element-btn") as SVGGElement;
      await act(async () => {
        svg.dispatchEvent(pointerEvent("pointerdown", 50, 50, "touch"));
        svg.dispatchEvent(pointerEvent("pointerup", 50, 50, "touch"));
      });
      expect(del.style.pointerEvents).toBe("none");
      expect(del.style.opacity).toBe("0");
    });

    it("keeps all insertion points after a bare tap clears the selection", async () => {
      const { svg } = await renderTwoElementDiagram();
      const handle = svg.querySelector(".edit-click-handle") as SVGRectElement;
      await act(async () => {
        handle.dispatchEvent(pointerEvent("pointerdown", 50, 50, "touch"));
        handle.dispatchEvent(pointerEvent("pointerup", 50, 50, "touch"));
        handle.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      });
      expect(svg.querySelectorAll(".select-highlight")).toHaveLength(1);
      await act(async () => {
        svg.dispatchEvent(pointerEvent("pointerdown", 50, 50, "touch"));
        svg.dispatchEvent(pointerEvent("pointerup", 50, 50, "touch"));
      });
      expect(svg.querySelectorAll(".select-highlight")).toHaveLength(0);
      expect(svg.querySelectorAll(".add-element-btn")).toHaveLength(2);
      expect(svg.querySelectorAll(".add-target-outline")).toHaveLength(1);
    });
  });

  // What the selection bar offers, for the hands that are on a keyboard and a
  // trackpad: a secondary click, Enter, and the delete key.
  describe("selection from a keyboard and a secondary click", () => {
    async function renderTwoElements() {
      const data = new N2Data();
      data.disciplines.push(new N2Element("A", "a", "explicit"), new N2Element("B", "b", "explicit"));
      const { container } = renderDiagramWithData(data);
      await act(async () => {
        await userEvent.keyboard("a");
      });
      return container;
    }
    const handles = (container: HTMLElement) => Array.from(container.querySelectorAll(".edit-click-handle"));
    const cmdClick = (handle: Element) =>
      act(async () => {
        handle.dispatchEvent(new MouseEvent("click", { bubbles: true, metaKey: true }));
      });

    it("a secondary click selects the element and opens its menu", async () => {
      const container = await renderTwoElements();
      await act(async () => {
        handles(container)[1].dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 80, clientY: 80 }));
      });
      expect(screen.getByTestId("selection-chip-b")).toBeInTheDocument();
      const menu = screen.getByTestId("element-context-menu");
      expect(within(menu).getAllByRole("menuitem").map((i) => i.textContent)).toEqual([
        expect.stringContaining("Edit"),
        expect.stringContaining("Group"),
        expect.stringContaining("Partition"),
        expect.stringContaining("Delete"),
      ]);
      await userEvent.click(screen.getByTestId("element-menu-edit"));
      expect(screen.queryByTestId("element-context-menu")).not.toBeInTheDocument();
      expect(screen.getByTestId("element-name-input")).toHaveValue("B");
    });

    it("a finger's long press is not also a secondary click", async () => {
      const container = await renderTwoElements();
      resetInputKind("touch");
      await act(async () => {
        handles(container)[1].dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
      });
      expect(screen.queryByTestId("element-context-menu")).not.toBeInTheDocument();
    });

    it("Enter opens the one selected element", async () => {
      const container = await renderTwoElements();
      await cmdClick(handles(container)[0]);
      await act(async () => {
        fireEvent.keyDown(document.body, { key: "Enter" });
      });
      expect(screen.getByTestId("element-name-input")).toHaveValue("A");
    });

    it("the delete key removes everything selected as one undo step", async () => {
      const container = await renderTwoElements();
      await cmdClick(handles(container)[0]);
      await cmdClick(handles(container)[1]);
      await act(async () => {
        fireEvent.keyDown(document.body, { key: "Backspace" });
      });
      expect(handles(container)).toHaveLength(0);
      await act(async () => {
        fireEvent.keyDown(document.body, { key: "z", metaKey: true });
      });
      expect(handles(container)).toHaveLength(2);
    });

    it("asks what to do with a group's contents before deleting it", async () => {
      const data = new N2Data();
      const group = new N2Element("MDA", "mda", "group");
      group.children.push(new N2Element("Aero", "aero", "explicit"));
      data.disciplines.push(group);
      const { container } = renderDiagramWithData(data);
      await act(async () => {
        await userEvent.keyboard("a");
      });
      await cmdClick(handles(container)[0]);
      await userEvent.click(screen.getByTestId("selection-delete-btn"));
      expect(screen.getByTestId("delete-choice-popover")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
      await userEvent.keyboard("{Escape}");
      expect(screen.queryByTestId("delete-choice-popover")).toBeNull();
      expect(handles(container)).toHaveLength(2);
    });
  });

  it("keeps nodes above existing process paths so they can start another process", async () => {
    const data = new N2Data();
    data.disciplines.push(
      new N2Element("A", "a", "explicit"),
      new N2Element("B", "b", "explicit"),
    );
    data.addProcess(["a", "b"], true);

    const { container } = renderDiagramWithData(data);
    await act(async () => {
      await userEvent.keyboard("x");
    });

    const processHitArea = container.querySelector(".process-hit-area");
    const nodeTargets = container.querySelectorAll(".process-step-target");
    expect(processHitArea).toBeInTheDocument();
    expect(nodeTargets).toHaveLength(2);

    // Later SVG siblings receive pointer events first where shapes overlap.
    expect(processHitArea!.compareDocumentPosition(nodeTargets[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    await act(async () => {
      nodeTargets[0].dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(screen.getByTestId("draft-step-0")).toHaveTextContent("A");
    expect(screen.queryByTestId("process-modal-backdrop")).not.toBeInTheDocument();
  });

  it("adds every element in a group when the group itself is clicked, never the group", async () => {
    const data = new N2Data();
    const opt = new N2Element("Opt", "opt", "driver");
    const group = new N2Element("MDA", "mda", "group");
    group.children.push(new N2Element("Aero", "aero", "explicit"), new N2Element("Struct", "struct", "explicit"));
    data.disciplines.push(opt, group);

    const { container } = renderDiagramWithData(data);
    await act(async () => {
      await userEvent.keyboard("x");
    });
    const target = (id: string) => container.querySelector(`.process-step-target[data-element-id="${id}"]`)!;
    expect(target("mda").querySelector("title")).toHaveTextContent("Adds every element in MDA, in order");

    await act(async () => {
      target("opt").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await act(async () => {
      target("mda").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(screen.getAllByTestId(/^draft-step-\d+$/).map((s) => s.textContent)).toEqual([
      expect.stringContaining("Opt"),
      expect.stringContaining("Aero"),
      expect.stringContaining("Struct"),
    ]);
  });
});

describe("keyboard diagram editing", () => {
  function twoElements() {
    const data = new N2Data();
    const source = new N2Element("Aerodynamics", "aero", "explicit");
    const target = new N2Element("Structures", "struct", "explicit");
    source.outputs = ["lift"];
    target.inputs = ["lift"];
    data.disciplines.push(source, target);
    return renderDiagramWithData(data);
  }

  it("opens actions for the keyboard target and dismisses back to the same element", async () => {
    twoElements();
    await userEvent.keyboard("a");
    const canvas = screen.getByRole("application", { name: "Diagram canvas" });
    act(() => canvas.focus());
    await userEvent.keyboard("{ArrowRight}{Shift>}{F10}{/Shift}");
    expect(screen.getByTestId("element-menu-edit")).toHaveFocus();
    await userEvent.keyboard("{End}");
    expect(screen.getByTestId("element-menu-delete")).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(canvas).toHaveFocus();
    expect(canvas).toHaveAccessibleDescription(/Structures/);
    expect(screen.getByTestId("selection-delete-btn")).toBeInTheDocument();
  });

  it("edits the next element and offers placement when adding another", async () => {
    twoElements();
    await userEvent.keyboard("a");
    expect(screen.getByRole("button", { name: "Edit", pressed: true })).toBeInTheDocument();
    const canvas = screen.getByRole("application", { name: "Diagram canvas" });
    act(() => canvas.focus());
    await userEvent.keyboard("{ArrowRight}{Enter}");
    expect(screen.getByTestId("element-name-input")).toHaveValue("Structures");
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    act(() => canvas.focus());
    await userEvent.tab();
    expect(screen.getByRole("button", { name: "Add element" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    const position = screen.getByRole("combobox", { name: "Position" });
    expect(position).toHaveValue("2");
    await userEvent.selectOptions(position, "0");
    await userEvent.click(screen.getByTestId("add-custom-element"));
    await userEvent.type(screen.getByTestId("element-name-input"), "First{Enter}");
    expect(document.querySelector("g.element-group")?.textContent).toContain("First");
  });

  it("opens a coupling, names the ports and returns to the same cell", async () => {
    twoElements();
    await userEvent.keyboard("c");
    const canvas = screen.getByRole("application");
    act(() => canvas.focus());
    await userEvent.keyboard("{Enter}");
    expect(screen.getByRole("button", { name: "Output lift of Aerodynamics" })).toHaveFocus();
    await userEvent.keyboard("{Enter}{Tab}");
    expect(screen.getByRole("button", { name: "Input lift of Structures" })).toHaveFocus();
    await userEvent.keyboard("{Enter}{Escape}{Escape}");
    expect(document.querySelector(".connection-hint")).toBeNull();
    expect(canvas).toHaveFocus();
    expect(canvas).toHaveAccessibleDescription(/Aerodynamics to Structures/);
  });

  it("respects Enter on Cancel and commits with Enter on the canvas", async () => {
    const { container } = twoElements();
    await userEvent.keyboard("x");
    const canvas = screen.getByRole("application");
    act(() => canvas.focus());
    await userEvent.keyboard(" {ArrowRight} ");
    act(() => screen.getByTestId("draft-cancel-btn").focus());
    await userEvent.keyboard("{Enter}");
    expect(container.querySelector("#processes path")).toBeNull();
    expect(screen.queryByTestId("draft-step-0")).toBeNull();
    act(() => canvas.focus());
    await userEvent.keyboard("{Home} {ArrowRight} {Enter}");
    expect(container.querySelector("#processes path")).not.toBeNull();
  });
});

describe("connection cells", () => {
  function makePairCase(connected: boolean) {
    const data = new N2Data();
    const aero = new N2Element("Aero", "aero", "explicit");
    aero.addOutput("loads");
    const struct = new N2Element("Structures", "struct", "explicit");
    struct.addInput("loads");
    if (connected) aero.addConnection("struct", "loads", "loads");
    data.disciplines.push(aero, struct);
    return data;
  }

  async function hoverFirstCell(container: HTMLElement) {
    const cell = container.querySelector(".connection-cell") as SVGRectElement;
    await act(async () => {
      cell.dispatchEvent(new MouseEvent("mouseenter", { bubbles: false }));
    });
    return cell;
  }

  it("inspects a coupling after leaving Export for Pan", async () => {
    const { container } = renderDiagramWithData(makePairCase(true));
    await userEvent.keyboard("e");
    expect(container.querySelector(".export-overlay")).toBeInTheDocument();
    await userEvent.keyboard("v");

    fireEvent.mouseEnter(container.querySelector(".connection-inspect-target")!);
    expect(screen.getByTestId("connection-inspect-tooltip")).toHaveTextContent("loads");
  });

  it("marks only unwired, usable pairs and focuses connections with a ring", async () => {
    const data = makePairCase(false);
    data.disciplines[1].inputs = ["force"];
    const { container } = renderDiagramWithData(data);
    expect(container.querySelector(".connection-hint")).toBeNull();
    await userEvent.keyboard("c");
    expect(container.querySelectorAll(".connection-hint")).toHaveLength(1);
    act(() => screen.getByRole("application").focus());
    await userEvent.keyboard("{Home}");
    expect(container.querySelector(".keyboard-target circle")).toBeInTheDocument();
    await userEvent.keyboard("v");
    expect(container.querySelector(".connection-hint")).toBeNull();
  });

  it("previews the connection path as a solid route on empty cells", async () => {
    const { container } = renderDiagramWithData(makePairCase(false));
    await act(async () => {
      await userEvent.keyboard("c");
    });
    expect(container.querySelector(".connection-preview")).not.toBeInTheDocument();

    const cell = await hoverFirstCell(container);
    const path = container.querySelector(".connection-preview path");
    expect(path).toBeInTheDocument();
    expect(path).not.toHaveAttribute("stroke-dasharray");
    expect(container.querySelector(".connection-preview circle")).toBeInTheDocument();
    // The hovered cell itself stays unstyled — no rectangle highlight
    expect(cell.getAttribute("stroke")).toBeNull();

    await act(async () => {
      cell.dispatchEvent(new MouseEvent("mouseleave", { bubbles: false }));
    });
    expect(container.querySelector(".connection-preview")).not.toBeInTheDocument();
  });

  it("highlights the path identically on already-coupled cells", async () => {
    const { container } = renderDiagramWithData(makePairCase(true));
    await act(async () => {
      await userEvent.keyboard("c");
    });
    expect(container.querySelector(".connection-hint")).toBeNull();
    await hoverFirstCell(container);
    const path = container.querySelector(".connection-preview path");
    expect(path).toBeInTheDocument();
    expect(path).not.toHaveAttribute("stroke-dasharray");
  });

  // Even one output against one input goes through the popover: wiring is
  // always something you see and confirm, never a side effect of the click
  it("opens the popover on an unambiguous pair instead of wiring it behind the click", async () => {
    const { container } = renderDiagramWithData(makePairCase(false));
    await act(async () => {
      await userEvent.keyboard("c");
    });
    const cell = container.querySelector(".connection-cell") as SVGRectElement;
    await act(async () => {
      cell.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 40, clientY: 40 }));
    });

    expect(screen.getByTestId("connection-popover")).toBeInTheDocument();
    expect(container.querySelector('circle[data-source="aero"][data-target="struct"]')).not.toBeInTheDocument();

    await act(async () => {
      await userEvent.click(screen.getByTestId("output-item-loads"));
      await userEvent.click(screen.getByTestId("input-item-loads"));
    });
    expect(container.querySelector('circle[data-source="aero"][data-target="struct"]')).toBeInTheDocument();
  });
});

describe("driver connections", () => {
  function makeOptimizerCase() {
    const data = new N2Data();
    const opt = new N2Element("Optimizer", "opt", "driver");
    const struct = new N2Element("Structures", "struct", "explicit");
    struct.addInput("thickness");
    struct.addInput("sweep");
    struct.addOutput("mass");
    struct.addOutput("stress");
    data.disciplines.push(opt, struct);
    return data;
  }

  /** Cells are built row-major: 0 is opt → struct, 1 is struct → opt. */
  async function clickCell(container: HTMLElement, index: number) {
    const cell = container.querySelectorAll(".connection-cell")[index] as SVGRectElement;
    await act(async () => {
      cell.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 50, clientY: 50 }));
    });
  }

  it("keeps driver pairs in the cell matrix like any other pair", async () => {
    const { container } = renderDiagramWithData(makeOptimizerCase());
    await act(async () => {
      await userEvent.keyboard("c");
    });
    expect(container.querySelectorAll(".connection-cell")).toHaveLength(2);
    expect(container.querySelectorAll(".connection-hint")).toHaveLength(2);
  });

  it("lists only the element's inputs when the driver drives it", async () => {
    const { container } = renderDiagramWithData(makeOptimizerCase());
    await act(async () => {
      await userEvent.keyboard("c");
    });
    await clickCell(container, 0);

    expect(screen.getByTestId("connection-popover-title")).toHaveTextContent("Optimizer");
    expect(screen.getByTestId("driver-port")).toHaveTextContent("Optimizer");
    const inputs = screen.getByTestId("input-list");
    expect(inputs).toHaveTextContent("thickness");
    expect(inputs).toHaveTextContent("sweep");
    // The driver contributes no variables of its own
    expect(screen.getByTestId("output-list")).not.toHaveTextContent("mass");
  });

  it("clicking a variable couples it to the driver under the same name", async () => {
    const { container } = renderDiagramWithData(makeOptimizerCase());
    await act(async () => {
      await userEvent.keyboard("c");
    });
    await clickCell(container, 0);
    await act(async () => {
      await userEvent.click(screen.getByTestId("input-item-thickness"));
    });

    const coupling = container.querySelector('circle[data-source="opt"][data-target="struct"]');
    expect(coupling).toBeInTheDocument();
    expect(coupling).toHaveAttribute("data-output", "thickness");
    expect(coupling).toHaveAttribute("data-input", "thickness");
  });

  it("lists only the element's outputs when it feeds back into the driver", async () => {
    const { container } = renderDiagramWithData(makeOptimizerCase());
    await act(async () => {
      await userEvent.keyboard("c");
    });
    await clickCell(container, 1);

    const outputs = screen.getByTestId("output-list");
    expect(outputs).toHaveTextContent("mass");
    expect(outputs).toHaveTextContent("stress");
    expect(screen.getByTestId("input-list")).not.toHaveTextContent("thickness");

    await act(async () => {
      await userEvent.click(screen.getByTestId("output-item-mass"));
    });
    const coupling = container.querySelector('circle[data-source="struct"][data-target="opt"]');
    expect(coupling).toBeInTheDocument();
    expect(coupling).toHaveAttribute("data-output", "mass");
    expect(coupling).toHaveAttribute("data-input", "mass");
  });

  it("clicking a coupled variable removes the connection", async () => {
    const data = makeOptimizerCase();
    const opt = data.disciplines[0];
    opt.addOutput("thickness");
    opt.addConnection("struct", "thickness", "thickness");

    const { container } = renderDiagramWithData(data);
    await act(async () => {
      await userEvent.keyboard("c");
    });
    await clickCell(container, 0);
    await act(async () => {
      await userEvent.click(screen.getByTestId("input-item-thickness"));
    });

    expect(container.querySelector('circle[data-source="opt"][data-target="struct"]')).not.toBeInTheDocument();
  });

  it("still opens the popover when the element offers a single candidate", async () => {
    const data = new N2Data();
    const opt = new N2Element("Optimizer", "opt", "driver");
    const struct = new N2Element("Structures", "struct", "explicit");
    struct.addInput("thickness");
    data.disciplines.push(opt, struct);

    const { container } = renderDiagramWithData(data);
    await act(async () => {
      await userEvent.keyboard("c");
    });
    await clickCell(container, 0);

    expect(screen.getByTestId("connection-popover")).toBeInTheDocument();
    expect(container.querySelector('circle[data-source="opt"][data-target="struct"]')).not.toBeInTheDocument();

    await act(async () => {
      await userEvent.click(screen.getByTestId("input-item-thickness"));
    });
    expect(container.querySelector('circle[data-source="opt"][data-target="struct"]')).toHaveAttribute("data-output", "thickness");
  });
});

describe("collapse/expand", () => {
  function makeGrouped() {
    const data = new N2Data();
    const grp = new N2Element("Group", "grp", "group");
    grp.children.push(new N2Element("A", "a", "explicit"), new N2Element("B", "b", "explicit"));
    data.disciplines.push(grp, new N2Element("C", "c", "explicit"));
    return data;
  }

  it("shows a collapse toggle only for containers in pan (view) mode", () => {
    // Pan is the default mode — the toggle is a view control, not an edit one
    const { container } = renderDiagramWithData(makeGrouped());
    expect(container.querySelectorAll(".collapse-toggle-btn")).toHaveLength(1);
  });

  it("renders group boundaries with a dashed stroke", () => {
    const { container } = renderDiagramWithData(makeGrouped());
    const group = container.querySelector("rect#grp") as SVGRectElement;
    expect(group.style.stroke).toBe("#a9c7e8");
    expect(group.style.strokeDasharray).toBe("10 10");
  });

  it("does not show the collapse toggle in select mode", async () => {
    const { container } = renderDiagramWithData(makeGrouped());
    await act(async () => {
      await userEvent.keyboard("a");
    });
    expect(container.querySelectorAll(".collapse-toggle-btn")).toHaveLength(0);
  });

  it("clicking the toggle collapses the group and hides its children", async () => {
    const { container } = renderDiagramWithData(makeGrouped());
    expect(container.querySelector("rect#a")).toBeInTheDocument();

    const tgl = container.querySelector(".collapse-toggle-btn") as SVGGElement;
    await act(async () => {
      tgl.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });

    // hidden children are not rendered; the group renders as a collapsed cell
    expect(container.querySelector("rect#a")).not.toBeInTheDocument();
    expect(container.querySelector("rect#grp")).toBeInTheDocument();

    // clicking again expands
    const tgl2 = container.querySelector(".collapse-toggle-btn") as SVGGElement;
    await act(async () => {
      tgl2.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(container.querySelector("rect#a")).toBeInTheDocument();
  });

  it("omits connection cells for elements hidden by a collapsed group", async () => {
    const data = makeGrouped();
    data.disciplines[0].collapsed = true;
    const { container } = renderDiagramWithData(data);
    await act(async () => {
      await userEvent.keyboard("c");
    });
    // The only visible leaf is "c" — no off-diagonal cells exist
    expect(container.querySelectorAll(".connection-cell")).toHaveLength(0);
  });
});

describe("moving elements in Edit", () => {
  function setup(pointerType = "mouse") {
    const data = new N2Data();
    const a = new N2Element("A", "a", "explicit");
    const b = new N2Element("B", "b", "explicit");
    const group = new N2Element("Group", "g", "group");
    const c = new N2Element("C", "c", "explicit");
    group.children.push(c);
    a.addOutput("lift");
    b.addInput("lift");
    a.addConnection("b", "lift", "lift");
    data.disciplines.push(a, b, group);
    data.addProcess(["a", "b"]);
    const { container } = renderDiagramWithData(data);
    fireEvent.keyDown(document, { key: "a" });
    const svg = container.querySelector("svg")!;
    const handle = (id: string) => svg.querySelector(`.edit-click-handle[data-element-id="${id}"]`)!;
    const point = (id: string) => {
      const el = handle(id);
      return zoomTransform(svg).apply([
        Number(el.getAttribute("x")) + Number(el.getAttribute("width")) / 2,
        Number(el.getAttribute("y")) + Number(el.getAttribute("height")) / 2,
      ]);
    };
    const send = (type: string, target: EventTarget, [clientX, clientY]: number[]) => {
      const event = new MouseEvent(type, { bubbles: true, clientX, clientY });
      Object.defineProperties(event, { pointerType: { value: pointerType }, pointerId: { value: 1 } });
      act(() => { target.dispatchEvent(event); });
    };
    const start = (id: string) => send("pointerdown", handle(id), point(id));
    const move = (xy: number[]) => send("pointermove", window, xy);
    const drop = (xy: number[]) => send("pointerup", window, xy);
    const order = () => Array.from(svg.querySelectorAll(".edit-click-handle"), el => el.getAttribute("data-element-id"));
    const undo = () => screen.getByRole("button", { name: "Undo" });
    return { data, svg, handle, point, start, move, drop, order, undo, send };
  }

  it("reflows the preview, including wires and process paths, and commits only the final slot", async () => {
    const { svg, data, start, move, point, drop, order, undo } = setup();
    const original = data.findElement("b")!.x;
    start("a");
    move(point("c"));
    move(point("b"));
    const preview = svg.querySelector(".move-preview")!;
    expect(preview.querySelector(".move-slot")).toBeInTheDocument();
    expect(preview.querySelector("polyline")).toBeInTheDocument();
    expect(preview.querySelector("path[marker-end]")).toBeInTheDocument();
    expect(preview.querySelector("[id]")).toBeNull();
    expect(data.findElement("b")!.x).toBe(original);
    expect(order()).toEqual(["a", "b", "g", "c"]);
    expect(undo()).toBeDisabled();
    await waitFor(() => expect(preview.querySelector('[data-element-id="b"] rect')).toHaveAttribute("x", "0"));
    drop(point("b"));
    expect(order()).toEqual(["b", "a", "g", "c"]);
    expect(svg.querySelector(".element-drag")).toBeNull();
    fireEvent.click(undo());
    expect(order()).toEqual(["a", "b", "g", "c"]);
    expect(undo()).toBeDisabled();
  });

  it.each(["touch", "pen", "mouse"])("moves into and back out of a group by %s at a changed zoom", pointer => {
    const { svg, data, start, move, point, drop, order } = setup(pointer);
    fireEvent.wheel(svg, { deltaY: -100, clientX: 0, clientY: 0 });
    start("a");
    move(point("c"));
    drop(point("c"));
    expect(data.findElement("g")!.children.map(el => el.id)).toEqual(["c", "a"]);
    start("a");
    move(point("b"));
    drop(point("b"));
    expect(order()).toEqual(["a", "b", "g", "c"]);
    expect(data.findElement("g")!.children.map(el => el.id)).toEqual(["c"]);
    expect(screen.queryByTestId("element-inspector")).toBeNull();
  });

  it("springs back from an invalid drop without committing the last valid preview", async () => {
    const { svg, start, move, point, drop, order, undo, handle } = setup();
    start("a");
    move(point("b"));
    move([800, 10]);
    expect(svg.querySelector(".move-slot")).toBeNull();
    drop([800, 10]);
    expect(svg.querySelector(".moving-element.returning")).toBeInTheDocument();
    fireEvent.click(handle("a"));
    expect(screen.queryByTestId("element-inspector")).toBeNull();
    await waitFor(() => expect(svg.querySelector(".element-drag")).toBeNull());
    expect(order()).toEqual(["a", "b", "g", "c"]);
    expect(undo()).toBeDisabled();
    expect(svg.querySelector("#n2")).not.toHaveAttribute("opacity");
  });

  it("cancels a valid preview on Escape or pointer cancellation", () => {
    const { svg, start, move, point, drop, undo, send } = setup();
    start("b");
    move(point("a"));
    fireEvent.keyDown(document, { key: "Escape" });
    drop(point("a"));
    expect(svg.querySelector(".move-slot")).toBeNull();
    expect(undo()).toBeDisabled();
    start("a");
    move(point("c"));
    send("pointercancel", svg, point("c"));
    expect(svg.querySelector(".element-drag")).toBeNull();
    expect(undo()).toBeDisabled();
  });

  it("moves a whole group with its contents and never into itself", () => {
    const { svg, start, move, point, drop, order, undo } = setup();
    start("g");
    move(point("a"));
    expect(svg.querySelectorAll(".moving-element .element-group")).toHaveLength(2);
    move(point("c"));
    expect(svg.querySelector(".move-slot")).toBeNull();
    move(point("a"));
    drop(point("a"));
    expect(order()).toEqual(["g", "c", "a", "b"]);
    fireEvent.click(undo());
    expect(order()).toEqual(["a", "b", "g", "c"]);
  });

  it("leaves a small movement as a click and cancels a drag on a second contact", () => {
    const { svg, start, move, handle, point, drop, undo, send } = setup();
    start("a");
    const [x, y] = point("a");
    move([x + 2, y + 1]);
    drop([x + 2, y + 1]);
    fireEvent.click(handle("a"));
    expect(screen.getByLabelText("Name")).toHaveValue("A");
    fireEvent.click(screen.getByText("Cancel"));
    start("a");
    move(point("b"));
    expect(svg.querySelector(".move-slot")).toBeInTheDocument();
    send("pointerdown", svg, point("c"));
    drop(point("b"));
    expect(svg.querySelector(".element-drag")).toBeNull();
    expect(undo()).toBeDisabled();
  });
});

describe("group name tabs", () => {
  function makeGrouped() {
    const data = new N2Data();
    const grp = new N2Element("Group", "grp", "group");
    grp.children.push(new N2Element("A", "a", "explicit"), new N2Element("B", "b", "explicit"));
    data.disciplines.push(grp, new N2Element("C", "c", "explicit"));
    return data;
  }

  function makePartitioned() {
    const data = new N2Data();
    const part = new N2Element("Partition", "part", "partition");
    part.children.push(new N2Element("A", "a", "explicit"), new N2Element("B", "b", "explicit"));
    data.disciplines.push(part, new N2Element("C", "c", "explicit"));
    return data;
  }

  it.each(["Group", "Partition"])("appends from inside %s and inserts outside at its corner", async name => {
    const { container } = renderDiagramWithData(name === "Group" ? makeGrouped() : makePartitioned());
    await userEvent.keyboard("a");
    const add = screen.getByRole("button", { name: `Add element to ${name}` });
    const boundary = container.querySelector("g.element-group rect[id='grp'], g.element-group rect[id='part']")!;
    const right = Number(boundary.getAttribute("x")) + Number(boundary.getAttribute("width"));
    const top = Number(boundary.getAttribute("y"));
    expect(add).toHaveAttribute("transform", `translate(${right - 22}, ${top + 22})`);
    expect(container.querySelectorAll(".diagram-add")).toHaveLength(5);
    fireEvent.click(add);
    expect(screen.getByLabelText("Position")).toHaveDisplayValue(`At end of ${name}`);
    fireEvent.click(screen.getByTitle("Add a new element of type DOE"));
    fireEvent.click(screen.getByRole("button", { name: `Add element to ${name}` }));
    expect(screen.getByLabelText("Position")).toHaveValue("3");
    await waitFor(() => expect(screen.getByTestId("template-search")).toHaveFocus());
    expect(screen.getAllByRole("option").slice(0, 2).map(o => o.textContent)).toEqual(["Before A", "Before B"]);
    await userEvent.keyboard("{Escape}");
    fireEvent.click(screen.getByRole("button", { name: "Insert before C" }));
    expect(screen.getByLabelText("Position")).toHaveValue("1");
    expect(screen.getAllByRole("option").map(o => o.textContent)).toEqual([`Before ${name}`, "Before C", "At the end"]);
  });

  it("keeps insertion points above corner controls and keyboard outlines", async () => {
    const { container } = renderDiagramWithData(makeGrouped());
    await userEvent.keyboard("a");
    const canvas = screen.getByRole("application");
    act(() => canvas.focus());
    await userEvent.keyboard("{ArrowRight}");
    const diagram = container.querySelector("#n2")!;
    expect(diagram.querySelector(".keyboard-target")).toBeInTheDocument();
    expect(diagram.querySelector(".delete-element-btn")).toBeInTheDocument();
    expect(diagram.lastElementChild).toHaveClass("add-controls");
    expect(diagram.lastElementChild).toContainElement(screen.getByRole("button", { name: "Add element to Group" }));
    expect(diagram.lastElementChild).toContainElement(screen.getByRole("button", { name: "Insert before C" }));
    expect(canvas).toAppearBefore(screen.getByRole("button", { name: "Add element" }));
  });

  it("targets nested containers independently and hides their controls when collapsed", async () => {
    const data = makeGrouped();
    const part = makePartitioned().disciplines[0];
    part.children = [];
    data.disciplines[0].children.unshift(part);
    const { container } = renderDiagramWithData(data);
    await userEvent.keyboard("a");
    const outer = screen.getByRole("button", { name: "Add element to Group" });
    expect(outer.getAttribute("transform")).not.toBe(screen.getByRole("button", { name: "Add element to Partition" }).getAttribute("transform"));
    fireEvent.click(screen.getByRole("button", { name: "Add element to Partition" }));
    fireEvent.click(screen.getByTestId("add-custom-element"));
    expect(screen.queryByLabelText("Place inside")).toBeNull();
    await userEvent.type(screen.getByTestId("element-name-input"), "Nested{Enter}");
    fireEvent.click(screen.getByRole("button", { name: "Add element to Partition" }));
    expect(screen.getByLabelText("Position")).toHaveValue("1");
    await waitFor(() => expect(screen.getByTestId("template-search")).toHaveFocus());
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("button", { name: "Pan" }));
    expect(container.querySelector(".diagram-add")).toBeNull();
    fireEvent.click(container.querySelector(".collapse-toggle-btn")!);
    await userEvent.keyboard("a");
    expect(screen.queryByRole("button", { name: /^Add element to / })).toBeNull();
  });

  it("scales edit and collapse controls with the diagram while the zoom bar stays outside it", async () => {
    const { container } = renderDiagramWithData(makeGrouped());
    const diagram = container.querySelector("#n2")!;
    const zoom = screen.getByRole("button", { name: "Zoom in" });
    expect(zoom.closest("#n2")).toBeNull();
    await userEvent.click(zoom);
    expect(diagram).toHaveAttribute("transform", expect.stringContaining("scale(1.2)"));
    expect(diagram.querySelector(".collapse-toggle-btn circle")).toHaveAttribute("r", "9");
    expect(diagram.querySelector(".zoom-fixed")).toBeNull();
    await userEvent.keyboard("a");
    expect(diagram.querySelector(".delete-element-btn circle")).toHaveAttribute("r", "9");
    expect(diagram.querySelector(".add-element-btn circle")).toHaveAttribute("r", "10");
    expect(diagram.querySelector(".zoom-fixed")).toBeNull();
    expect(screen.getByRole("button", { name: "Add element" }).style.transform).toContain("scale(1.2)");
  });

  it("shows an italic name label on expanded groups, in the group-line color", () => {
    const { container } = renderDiagramWithData(makeGrouped());
    const tab = container.querySelector('.group-name-tab[data-group-id="grp"]');
    expect(tab).toBeInTheDocument();
    const text = tab!.querySelector("text") as SVGTextElement;
    expect(text).toHaveTextContent("Group");
    expect(text.style.fontStyle).toBe("italic");
    expect(text.style.fill).toBe("#a9c7e8");
  });

  it("shows the same label on expanded partitions, matching the partition line", () => {
    const { container } = renderDiagramWithData(makePartitioned());
    const tab = container.querySelector('.group-name-tab[data-group-id="part"]');
    expect(tab).toBeInTheDocument();
    const text = tab!.querySelector("text") as SVGTextElement;
    expect(text).toHaveTextContent("Partition");
    expect(text.style.fontStyle).toBe("italic");
    // The label inherits the partition boundary's own stroke color
    const boundary = container.querySelector("rect#part") as SVGRectElement;
    expect(text.style.fill).toBe(boundary.style.stroke);
  });

  it("lets a partition tab dock at a persisted anchor slot", () => {
    const data = makePartitioned();
    (data.disciplines[0] as N2Element & { tabAnchor?: string }).tabAnchor = "right";
    const { container } = renderDiagramWithData(data);
    expect(container.querySelector('.group-name-tab[data-group-id="part"]')).toHaveAttribute("data-anchor", "right");
  });

  it("docks the tab at a persisted anchor slot", () => {
    const data = makeGrouped();
    (data.disciplines[0] as N2Element & { tabAnchor?: string }).tabAnchor = "bottom-right";
    const { container } = renderDiagramWithData(data);
    const tab = container.querySelector('.group-name-tab[data-group-id="grp"]');
    expect(tab).toHaveAttribute("data-anchor", "bottom-right");
  });

  it("defaults the tab to the top-left slot", () => {
    const { container } = renderDiagramWithData(makeGrouped());
    expect(container.querySelector('.group-name-tab[data-group-id="grp"]')).toHaveAttribute("data-anchor", "top-left");
  });

  // The export preview shows the sheet: under a dark theme it must not show
  // dark plates and lifted tints the exported file will never contain.
  it("previews an export in the sheet's colors under the dark theme, and restores them after", async () => {
    const { container } = renderDiagramWithData(makeGrouped());
    const tab = () => container.querySelector('.group-name-tab[data-group-id="grp"] text') as SVGTextElement;
    const darkLabel = tab().style.fill;
    await act(async () => {
      await userEvent.keyboard("e");
    });
    // On the sheet the pale boundary's label is deepened to read on white.
    expect(tab().style.fill).not.toBe(darkLabel);
    const overlay = container.querySelector(".export-overlay");
    expect(overlay).toBeInTheDocument();
    // The veil sits over the diagram so out-of-frame content is dimmed too.
    expect(overlay?.nextElementSibling === null || overlay?.nextElementSibling?.classList.contains("export-frame")).toBe(true);
    await act(async () => {
      await userEvent.keyboard("{Escape}");
    });
    expect(tab().style.fill).toBe(darkLabel);
  });

  it("opens a group member after leaving Export for Edit", async () => {
    const { container } = renderDiagramWithData(makeGrouped());
    await userEvent.keyboard("e");
    expect(container.querySelector(".export-overlay")).toBeInTheDocument();
    await userEvent.keyboard("a");

    fireEvent.click(container.querySelector('.edit-click-handle[data-element-id="a"]')!);
    expect(screen.getByTestId("element-name-input")).toHaveValue("A");
  });

  it("collapses a group after leaving Export for Pan", async () => {
    const { container } = renderDiagramWithData(makeGrouped());
    await userEvent.keyboard("e");
    expect(container.querySelector(".export-overlay")).toBeInTheDocument();
    await userEvent.keyboard("v");

    expect(container.querySelector("rect#a")).toBeInTheDocument();
    fireEvent.click(container.querySelector(".collapse-toggle-btn")!);
    expect(container.querySelector("rect#a")).not.toBeInTheDocument();
  });

  it("keeps the dashed group styling and tab after an export round-trip", async () => {
    const { container } = renderDiagramWithData(makeGrouped());
    // Enter export mode (redraws internally) then leave it
    await act(async () => {
      await userEvent.keyboard("e");
    });
    await act(async () => {
      await userEvent.keyboard("{Escape}");
    });
    const group = container.querySelector("rect#grp") as SVGRectElement;
    expect(group.style.stroke).toBe("#a9c7e8");
    expect(group.style.strokeDasharray).toBe("10 10");
    expect(container.querySelector('.group-name-tab[data-group-id="grp"]')).toBeInTheDocument();
  });

  it("renders no tab for collapsed groups", () => {
    const data = makeGrouped();
    data.disciplines[0].collapsed = true;
    const { container } = renderDiagramWithData(data);
    expect(container.querySelector(".group-name-tab")).not.toBeInTheDocument();
  });

  it("replaces the tab with a fading ghost while collapsing, and restores it on expand", async () => {
    const { container } = renderDiagramWithData(makeGrouped());
    expect(container.querySelector(".group-name-tab")).toBeInTheDocument();

    const tgl = container.querySelector(".collapse-toggle-btn") as SVGGElement;
    await act(async () => {
      tgl.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(container.querySelector(".group-name-tab")).not.toBeInTheDocument();
    expect(container.querySelector('.group-tab-ghost[data-group-id="grp"]')).toBeInTheDocument();

    const tgl2 = container.querySelector(".collapse-toggle-btn") as SVGGElement;
    await act(async () => {
      tgl2.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(container.querySelector('.group-name-tab[data-group-id="grp"]')).toBeInTheDocument();
  });
});

describe("views panel", () => {
  function makeViewData() {
    const data = new N2Data();
    const grp = new N2Element("Group", "grp", "group");
    grp.children.push(new N2Element("A", "a", "explicit"));
    data.disciplines.push(grp, new N2Element("B", "b", "explicit"));
    (data as N2Data & { views?: unknown }).views = [
      { id: "view_1", name: "Collapsed", transform: { k: 1, x: 0, y: 0 }, collapsedIds: ["grp"] },
    ];
    return data;
  }

  it("opens the views flyout from the bottom-left pill", async () => {
    renderDiagramWithData(makeViewData());
    expect(screen.queryByTestId("views-panel")).not.toBeInTheDocument();
    await act(async () => {
      await userEvent.click(screen.getByTestId("views-pill"));
    });
    expect(screen.getByTestId("views-panel")).toBeInTheDocument();
    expect(screen.getByText("Collapsed")).toBeInTheDocument();
  });

  it("keeps the flyout open after loading a view and highlights it", async () => {
    const { container } = renderDiagramWithData(makeViewData());
    await act(async () => {
      await userEvent.click(screen.getByTestId("views-pill"));
    });
    await act(async () => {
      await userEvent.click(screen.getByTestId("views-item-0"));
    });
    expect(screen.getByTestId("views-panel")).toBeInTheDocument();
    expect(screen.getByTestId("views-item-0")).toHaveAttribute("aria-current");
    // The view's collapse state was applied
    expect(container.querySelector("rect#a")).not.toBeInTheDocument();
  });

  it("adds a view instantly from the add row", async () => {
    renderDiagramWithData(makeViewData());
    await act(async () => {
      await userEvent.click(screen.getByTestId("views-pill"));
    });
    await act(async () => {
      await userEvent.click(screen.getByTestId("views-add-btn"));
    });
    expect(screen.getByText("View 2")).toBeInTheDocument();
    expect(screen.getByTestId("views-item-1")).toHaveAttribute("aria-current");
  });

  it("a view captures the collapse state it was saved in, expanded or collapsed", async () => {
    const data = makeViewData();
    (data as N2Data & { views?: unknown }).views = [];
    const { container } = renderDiagramWithData(data);
    const toggle = async () => {
      await act(async () => {
        container.querySelector(".collapse-toggle-btn")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      });
    };
    await act(async () => {
      await userEvent.click(screen.getByTestId("views-pill"));
    });

    // View 1 expanded, View 2 with the group collapsed
    await act(async () => {
      await userEvent.click(screen.getByTestId("views-add-btn"));
    });
    await toggle();
    await act(async () => {
      await userEvent.click(screen.getByTestId("views-add-btn"));
    });

    await act(async () => {
      await userEvent.click(screen.getByTestId("views-item-0"));
    });
    expect(container.querySelector("rect#a")).toBeInTheDocument();

    await act(async () => {
      await userEvent.click(screen.getByTestId("views-item-1"));
    });
    expect(container.querySelector("rect#a")).not.toBeInTheDocument();
  });

  it("pressing a digit applies the saved view's collapse state", async () => {
    const { container } = renderDiagramWithData(makeViewData());
    expect(container.querySelector("rect#a")).toBeInTheDocument();

    await act(async () => {
      await userEvent.keyboard("1");
    });

    expect(container.querySelector("rect#a")).not.toBeInTheDocument();
    expect(container.querySelector("rect#grp")).toBeInTheDocument();
  });
});

describe("home view", () => {
  type ZoomedSvg = SVGSVGElement & { __zoom: { k: number; x: number; y: number } };

  function makeGrouped() {
    const data = new N2Data();
    const grp = new N2Element("Group", "grp", "group");
    grp.children.push(new N2Element("A", "a", "explicit"), new N2Element("B", "b", "explicit"));
    data.disciplines.push(grp, new N2Element("C", "c", "explicit"));
    return data;
  }

  // The app loads a diagram before opening the page, so the first render
  // centers on it; renderDiagramWithData would center on an empty canvas.
  function OnceLoaded() {
    const { n2Data } = useDiagram();
    return n2Data ? <N2Diagram /> : null;
  }

  function renderOpened(data: N2Data) {
    return render(
      <MemoryRouter><NavigationProvider>
        <ThemeProvider>
          <DiagramStyleProvider>
            <DiagramProvider><NavigationDocumentGuard />
              <LoadDiagram data={data} />
              <OnceLoaded />
            </DiagramProvider>
          </DiagramStyleProvider>
        </ThemeProvider>
      </NavigationProvider></MemoryRouter>,
    );
  }

  // jsdom lays nothing out, so the canvas is given a size to center within
  function withCanvasSize() {
    const width = vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(800);
    const height = vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(600);
    return () => {
      width.mockRestore();
      height.mockRestore();
    };
  }

  it("expands collapsed containers and returns to the camera the diagram opened with", async () => {
    const restore = withCanvasSize();
    try {
      const { container } = renderOpened(makeGrouped());
      const svg = container.querySelector("svg") as ZoomedSvg;
      const opened = { ...svg.__zoom };
      expect(opened.k).toBe(1);
      expect(opened.x).not.toBe(0);

      await act(async () => {
        container.querySelector(".collapse-toggle-btn")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      });
      fireEvent.wheel(svg, { deltaY: -100, clientX: 200, clientY: 150 });
      expect(container.querySelector("rect#a")).not.toBeInTheDocument();
      expect(svg.__zoom.k).not.toBe(1);

      await act(async () => {
        await userEvent.click(screen.getByRole("button", { name: "Actual size 1:1" }));
      });
      expect(container.querySelector("rect#a")).toBeInTheDocument();

      // The glide waits out the expansion, then runs its 700ms
      await act(async () => {
        await new Promise((r) => setTimeout(r, 1500));
      });
      expect(svg.__zoom.k).toBeCloseTo(opened.k);
      expect(svg.__zoom.x).toBeCloseTo(opened.x);
      expect(svg.__zoom.y).toBeCloseTo(opened.y);
    } finally {
      restore();
    }
  });

  it("opens a desktop or iPad diagram at 100%, centered on the canvas", async () => {
    const restore = withCanvasSize();
    try {
      const { container } = renderOpened(makeGrouped());
      const svg = container.querySelector("svg") as ZoomedSvg;
      const box = ["grp", "c"].map((id) => {
        const r = container.querySelector(`rect#${id}`)!;
        const n = (a: string) => Number(r.getAttribute(a));
        return { x: n("x"), y: n("y"), right: n("x") + n("width"), bottom: n("y") + n("height") };
      });
      const minX = Math.min(...box.map((b) => b.x)), maxX = Math.max(...box.map((b) => b.right));
      const minY = Math.min(...box.map((b) => b.y)), maxY = Math.max(...box.map((b) => b.bottom));
      expect(maxX - minX).toBeGreaterThan(0);
      expect(svg.__zoom.k).toBe(1);
      expect(svg.__zoom.x).toBeCloseTo((800 - (maxX - minX)) / 2 - minX);
      expect(svg.__zoom.y).toBeCloseTo((600 - (maxY - minY)) / 2 - minY);
    } finally {
      restore();
    }
  });

  it("returns to 100% with Shift+0, as the Actual Size button does", async () => {
    const restore = withCanvasSize();
    try {
      const { container } = renderOpened(makeGrouped());
      const svg = container.querySelector("svg") as ZoomedSvg;
      const opened = { ...svg.__zoom };
      fireEvent.wheel(svg, { deltaY: -100, clientX: 200, clientY: 150 });
      expect(svg.__zoom.k).not.toBe(1);
      fireEvent.keyDown(document, { key: ")", code: "Digit0", shiftKey: true });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 1200));
      });
      expect(svg.__zoom.k).toBeCloseTo(opened.k);
    } finally {
      restore();
    }
  });

  it("recenters at 100% when nothing is collapsed", async () => {
    const restore = withCanvasSize();
    try {
      const { container } = renderOpened(makeGrouped());
      const svg = container.querySelector("svg") as ZoomedSvg;
      const opened = { ...svg.__zoom };

      fireEvent.wheel(svg, { deltaX: 40, deltaY: 30 });
      fireEvent.wheel(svg, { deltaY: -100, clientX: 200, clientY: 150 });

      await act(async () => {
        await userEvent.click(screen.getByRole("button", { name: "Actual size 1:1" }));
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 1200));
      });
      expect(svg.__zoom.k).toBeCloseTo(opened.k);
      expect(svg.__zoom.x).toBeCloseTo(opened.x);
      expect(svg.__zoom.y).toBeCloseTo(opened.y);
      expect(container.querySelector("rect#a")).toBeInTheDocument();
    } finally {
      restore();
    }
  });
});

describe("layout morph", () => {
  function makeGrouped() {
    const data = new N2Data();
    const grp = new N2Element("Group", "grp", "group");
    grp.children.push(new N2Element("A", "a", "explicit"), new N2Element("B", "b", "explicit"));
    data.disciplines.push(grp, new N2Element("C", "c", "explicit"));
    return data;
  }

  it("leaves ghost rects morphing into the collapsed cell after a toggle", async () => {
    const { container } = renderDiagramWithData(makeGrouped());
    const tgl = container.querySelector(".collapse-toggle-btn") as SVGGElement;
    await act(async () => {
      tgl.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    // Two hidden children -> two exiting ghosts animating into the group cell
    expect(container.querySelectorAll(".morph-ghost")).toHaveLength(2);
  });

  it("does not morph on redraws that were not collapse/view changes", async () => {
    const { container } = renderDiagramWithData(makeGrouped());
    const tgl = container.querySelector(".collapse-toggle-btn") as SVGGElement;
    await act(async () => {
      tgl.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    // Undo redraws the expanded diagram without a morph request
    await act(async () => {
      await userEvent.keyboard("{Meta>}z{/Meta}");
    });
    expect(container.querySelectorAll(".morph-ghost")).toHaveLength(0);
    expect(container.querySelector("rect#a")).toBeInTheDocument();
  });
});

describe("morph end state", () => {
  it("entering children reach their final diagonal layout after expanding", async () => {
    const data = new N2Data();
    const grp = new N2Element("Group", "grp", "group");
    grp.children.push(new N2Element("A", "a", "explicit"), new N2Element("B", "b", "explicit"));
    grp.collapsed = true;
    data.disciplines.push(grp);

    const { container } = renderDiagramWithData(data);
    const tgl = container.querySelector(".collapse-toggle-btn") as SVGGElement;
    await act(async () => {
      tgl.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });

    // Let the 400ms morph (plus enter stagger) run to completion, with
    // generous margin — d3 timers drift when the suite runs under load
    await act(async () => {
      await new Promise((r) => setTimeout(r, 1500));
    });

    const a = container.querySelector("rect#a")!;
    const b = container.querySelector("rect#b")!;
    // Diagonal layout: b sits below-right of a, not stacked on the same box
    expect(Number(b.getAttribute("x"))).toBe(Number(a.getAttribute("x")) + Number(a.getAttribute("width")));
    expect(Number(b.getAttribute("y"))).toBe(Number(a.getAttribute("y")) + Number(a.getAttribute("height")));
  });
});

describe("N2Diagram leaving for Home", () => {
  function renderRouted() {
    return render(
      <MemoryRouter initialEntries={["/diagram"]}><NavigationProvider>
        <ThemeProvider>
          <DiagramStyleProvider>
            <DiagramProvider><NavigationDocumentGuard />
              <Routes>
                <Route path="/diagram" element={<N2Diagram />} />
                <Route path="/" element={<div data-testid="home-page" />} />
              </Routes>
            </DiagramProvider>
          </DiagramStyleProvider>
        </ThemeProvider>
      </NavigationProvider></MemoryRouter>,
    );
  }

  it("goes back on the action chord with Shift", () => {
    renderRouted();
    fireEvent.keyDown(document, { key: "h", metaKey: true, shiftKey: true });
    expect(screen.getByTestId("home-page")).toBeInTheDocument();
  });

  it("takes Ctrl for the same chord", () => {
    renderRouted();
    fireEvent.keyDown(document, { key: "h", ctrlKey: true, shiftKey: true });
    expect(screen.getByTestId("home-page")).toBeInTheDocument();
  });

  // Plain Cmd+H is Hide on macOS, which the app menu takes before the page is
  // told about it. Binding it here would work on one platform and look broken
  // on another, so the bare chord is deliberately left alone.
  it("leaves the bare chord to the system", () => {
    renderRouted();
    fireEvent.keyDown(document, { key: "h", metaKey: true });
    expect(screen.queryByTestId("home-page")).toBeNull();
  });

  it("asks before abandoning unsaved changes, like the Home button does", async () => {
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(false);
    const { container } = renderRouted();

    // Placing an element is the shortest route to a diagram with edits to lose.
    await act(async () => {
      await userEvent.keyboard("a");
    });
    const addBtn = container.querySelector(".add-element-btn") as SVGGElement;
    await act(async () => {
      addBtn.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 100, clientY: 100 }));
    });
    await act(async () => {
      await userEvent.click(screen.getByTitle("Add a new element of type DOE"));
    });

    fireEvent.keyDown(document, { key: "h", metaKey: true, shiftKey: true });
    expect(confirmSpy).toHaveBeenCalled();
    expect(screen.queryByTestId("home-page")).toBeNull();
    confirmSpy.mockRestore();
  });
});

// The gesture takes either modifier, so it is the same gesture on every
// keyboard: ⌘ on a Mac, Ctrl on a PC.
describe("modifier click as multi-select", () => {
  async function renderTwoElements() {
    const data = new N2Data();
    data.disciplines.push(new N2Element("A", "a", "explicit"), new N2Element("B", "b", "explicit"));
    const { container } = renderDiagramWithData(data);
    await act(async () => {
      await userEvent.keyboard("a");
    });
    return container;
  }

  async function clickHandle(container: HTMLElement, init: MouseEventInit) {
    const handle = container.querySelector(".edit-click-handle") as SVGRectElement;
    await act(async () => {
      handle.dispatchEvent(new MouseEvent("click", { bubbles: true, ...init }));
    });
  }

  const selected = (container: HTMLElement) => container.querySelectorAll(".select-highlight").length;

  // The inspector is docked beside the canvas and blocks nothing, so another
  // element can be clicked mid-edit. It moves there freely when nothing is
  // unsaved, and asks first when something is.
  it("moves the inspector to another element, asking first when there are unsaved edits", async () => {
    const container = await renderTwoElements();
    const handles = () => container.querySelectorAll<SVGRectElement>(".edit-click-handle");
    const click = async (i: number) => {
      await act(async () => {
        handles()[i].dispatchEvent(new MouseEvent("click", { bubbles: true }));
      });
    };
    const inspector = () => screen.getByTestId("element-inspector");

    await click(0);
    expect(within(inspector()).getByDisplayValue("A")).toBeInTheDocument();
    await click(1);
    expect(within(inspector()).getByDisplayValue("B")).toBeInTheDocument();
    expect(screen.queryByTestId("discard-element-edits-backdrop")).toBeNull();

    await userEvent.type(within(inspector()).getByDisplayValue("B"), "2");
    await click(0);
    expect(screen.getByTestId("discard-element-edits-backdrop")).toBeInTheDocument();
    expect(within(inspector()).getByDisplayValue("B2")).toBeInTheDocument();
    await userEvent.click(screen.getByTestId("confirm-discard-element-edits-btn"));
    expect(within(inspector()).getByDisplayValue("A")).toBeInTheDocument();
  });

  it("selects on Cmd+click", async () => {
    const container = await renderTwoElements();
    await clickHandle(container, { metaKey: true });
    expect(selected(container)).toBe(1);
  });

  it("selects on Ctrl+click, which is the modifier a PC has", async () => {
    const container = await renderTwoElements();
    await clickHandle(container, { ctrlKey: true });
    expect(selected(container)).toBe(1);
  });

  it("opens the editor on a plain click instead", async () => {
    const container = await renderTwoElements();
    await clickHandle(container, {});
    expect(selected(container)).toBe(0);
    expect(screen.getByTestId("element-inspector")).toBeInTheDocument();
    // The dialog dims the canvas rather than hiding it, and the element it is
    // editing keeps a ring so it can be found under it.
    expect(container.querySelectorAll(".edit-highlight")).toHaveLength(1);
  });
});

describe("the element editor", () => {
  it("keeps the element's connections when it is saved from the canvas (#34)", async () => {
    const data = new N2Data();
    const a = new N2Element("A", "a", "explicit");
    a.addOutput("x");
    const b = new N2Element("B", "b", "explicit");
    b.addInput("x");
    a.addConnection("b", "x", "x");
    data.disciplines.push(a, b);
    function Probe() {
      const { n2Data } = useDiagram();
      return <output data-testid="conns">{n2Data?.findElement("a")?.conn.length ?? -1}</output>;
    }
    const { container } = render(
      <MemoryRouter><NavigationProvider>
        <ThemeProvider>
          <DiagramStyleProvider>
            <DiagramProvider><NavigationDocumentGuard />
              <LoadDiagram data={data} />
              <Probe />
              <N2Diagram />
            </DiagramProvider>
          </DiagramStyleProvider>
        </ThemeProvider>
      </NavigationProvider></MemoryRouter>,
    );
    await act(async () => {
      await userEvent.keyboard("a");
    });
    // Handles are drawn in diagonal order, so the first is A's
    const handle = container.querySelector(".edit-click-handle")!;
    await act(async () => {
      handle.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(screen.getByText("Edit Element")).toBeInTheDocument();
    // Save the element in the inspector
    await userEvent.click(within(screen.getByTestId("element-inspector")).getByRole("button", { name: "Save" }));
    expect(screen.queryByText("Edit Element")).toBeNull();
    expect(screen.getByTestId("conns")).toHaveTextContent("1");
  });
});

describe("shared editor process dispatcher", () => {
  it("makes document bar Undo trim a draft just like keyboard Undo, and commits on Enter", () => {
    const data = new N2Data();
    data.disciplines.push(new N2Element("A", "a", "explicit"), new N2Element("B", "b", "explicit"));
    const { container } = renderDiagramWithData(data);
    fireEvent.keyDown(document, { key: "x" });
    const hit = (id: string) => container.querySelector(`.process-step-target[data-element-id="${id}"]`)!;
    fireEvent.click(hit("a")); fireEvent.click(hit("b")); fireEvent.click(hit("a"));
    expect(screen.getAllByTestId(/^draft-step-\d+$/)).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(screen.getAllByTestId(/^draft-step-\d+$/)).toHaveLength(2);
    fireEvent.keyDown(document, { key: "z", ctrlKey: true });
    expect(screen.getAllByTestId(/^draft-step-\d+$/)).toHaveLength(1);
    fireEvent.click(hit("b"));
    fireEvent.keyDown(document, { key: "Enter" });
    expect(screen.queryByTestId("draft-step-0")).not.toBeInTheDocument();
    expect(container.querySelector(".process-hit-area")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(container.querySelector(".process-hit-area")).not.toBeInTheDocument();
  });
});
