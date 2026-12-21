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
import { useLayoutEffect } from "react";
import { render, screen, act, fireEvent, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NavigationProvider, NavigationDocumentGuard } from "../context/NavigationContext";
import { MemoryRouter } from "react-router";
import { convert, N2Data, N2Element } from "mdo-n2";
import type { N2Input } from "mdo-n2";
import { DiagramProvider, useDiagram } from "../context/DiagramContext";
import { DiagramStyleProvider } from "../context/DiagramStyleContext";
import { ThemeProvider } from "../context/ThemeContext";
import { applyExtraFields } from "../utils/diagramFile";
import N2Diagram from "./N2Diagram";

// Real timers throughout: fake ones corrupt d3-timer's cached clock (see
// N2Diagram.test.tsx and AGENTS.md).

/**
 * Aero and Struct feed each other inside a collapsed group with no solver,
 * Optimizer drives Aero, Aero also sends to an element that no longer
 * exists, and Report is wired to nothing.
 */
function diagram({ collapsed = true, dangling = true, solver = false } = {}): N2Data {
  const input: N2Input = {
    disciplines: [
      { id: "opt", name: "Optimizer", type: "driver" },
      {
        id: "mda",
        name: "MDA",
        type: "group",
        collapsed,
        disciplines: [
          ...(solver ? [{ id: "newton", name: "Newton", type: "solver" as const }] : []),
          { id: "aero", name: "Aero", type: "explicit", inputs: ["x", "disp"], outputs: ["loads"] },
          { id: "struct", name: "Struct", type: "explicit", inputs: ["loads"], outputs: ["disp"] },
        ],
      },
      { id: "report", name: "Report", type: "explicit" },
    ],
    connections: [
      { source: "opt.x", sink: "aero.x" },
      { source: "aero.loads", sink: "struct.loads" },
      // With a solver, the feedback runs through it, the way Add a solver wires one
      ...(solver
        ? [
            { source: "newton.disp", sink: "aero.disp" },
            { source: "struct.disp", sink: "newton.disp" },
          ]
        : [{ source: "struct.disp", sink: "aero.disp" }]),
    ],
  };
  const { data } = convert(input);
  applyExtraFields(data, input);
  if (dangling) data.findElement("aero")!.addConnection("wing", "loads", "cl");
  return data;
}

function LoadDiagram({ data, warnings }: { data: N2Data; warnings?: string[] }) {
  const { setN2Data } = useDiagram();
  useLayoutEffect(() => setN2Data(data, warnings), [data, warnings, setN2Data]);
  return null;
}

/** The provider's diagram, as the tests need to see it. */
function Probe() {
  const { n2Data } = useDiagram();
  const collapsed = n2Data?.findElement("mda")?.collapsed ?? false;
  const aeroConns = n2Data?.findElement("aero")?.conn.map((c) => c.targetElementId) ?? [];
  const structConns = n2Data?.findElement("struct")?.conn.map((c) => c.targetElementId) ?? [];
  const steps = n2Data?.processes[0]?.steps ?? [];
  const mdaTypes = n2Data?.findElement("mda")?.children.map((c) => c.type) ?? [];
  const copyEl = n2Data?.disciplines.find((d) => d.name === "Struct copy");
  const copy = copyEl ? { id: copyEl.id, conns: copyEl.conn.map((c) => `${c.sourceElementId}→${c.targetElementId}`) } : null;
  return <output data-testid="probe">{JSON.stringify({ collapsed, aeroConns, structConns, steps, mdaTypes, copy })}</output>;
}

const probe = () => JSON.parse(screen.getByTestId("probe").textContent ?? "{}");

function renderEditor(data: N2Data, warnings?: string[]) {
  return render(
    <MemoryRouter><NavigationProvider>
      <ThemeProvider>
        <DiagramStyleProvider>
          <DiagramProvider><NavigationDocumentGuard />
            <LoadDiagram data={data} warnings={warnings} />
            <Probe />
            <N2Diagram />
          </DiagramProvider>
        </DiagramStyleProvider>
      </ThemeProvider>
    </NavigationProvider></MemoryRouter>,
  );
}

const pressProblemsChord = () => act(() => void fireEvent.keyDown(document, { key: "M", metaKey: true, shiftKey: true }));
const rows = () => screen.queryAllByTestId("problem-row");
const rowFor = (rule: string) => rows().find((r) => r.dataset.problemRule === rule)!;

describe("N2Diagram problems panel", () => {
  it("toggles with ⇧⌘M and with the toolbar button", async () => {
    renderEditor(diagram());
    expect(screen.queryByTestId("problems-panel")).toBeNull();
    pressProblemsChord();
    expect(screen.getByTestId("problems-panel")).toBeInTheDocument();
    pressProblemsChord();
    expect(screen.queryByTestId("problems-panel")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Problems" }));
    expect(screen.getByTestId("problems-panel")).toBeInTheDocument();
  });

  it("badges the toolbar button with errors and warnings, never notes", () => {
    renderEditor(diagram());
    // One dangling connection and one unsolved loop; Report's note isn't counted
    expect(screen.getByTestId("problems-badge")).toHaveTextContent("2");
  });

  it("shows no badge when only notes are left", () => {
    renderEditor(diagram({ dangling: false, solver: true }));
    expect(screen.queryByTestId("problems-badge")).toBeNull();
    pressProblemsChord();
    expect(screen.getByText("No errors or warnings.")).toBeInTheDocument();
  });

  it("outlines the chosen problem on the canvas", async () => {
    const { container } = renderEditor(diagram({ collapsed: false }));
    await userEvent.keyboard("a");
    pressProblemsChord();
    expect(container.querySelector(".problem-highlight")).toBeNull();
    await userEvent.click(rowFor("unsolved-loop"));
    const highlight = container.querySelector(".problem-highlight");
    expect(highlight).not.toBeNull();
    // Both members of the loop
    expect(highlight!.querySelectorAll(".problem-outline")).toHaveLength(2);
    expect(highlight).toAppearBefore(container.querySelector<SVGGElement>(".add-controls")!);
  });

  it("clears the outline when the panel closes", async () => {
    const { container } = renderEditor(diagram({ collapsed: false }));
    pressProblemsChord();
    await userEvent.click(rowFor("unsolved-loop"));
    await userEvent.click(within(screen.getByTestId("problems-panel")).getByRole("button", { name: "Close" }));
    expect(container.querySelector(".problem-highlight")).toBeNull();
  });

  it("arrows onto a hidden problem without expanding anything, and a click expands it", async () => {
    const { container } = renderEditor(diagram());
    pressProblemsChord();
    const panel = screen.getByTestId("problems-panel");
    // Errors first: the dangling connection, then the loop inside MDA
    act(() => void fireEvent.keyDown(panel, { key: "ArrowDown" }));
    act(() => void fireEvent.keyDown(panel, { key: "ArrowDown" }));
    expect(rowFor("unsolved-loop")).toHaveAttribute("aria-current", "true");
    expect(probe().collapsed).toBe(true);
    // The collapsed group stands in for the members it hides
    expect(container.querySelectorAll(".problem-highlight .problem-outline")).toHaveLength(1);

    await userEvent.click(rowFor("unsolved-loop"));
    expect(probe().collapsed).toBe(false);
  });

  it("removes a dangling connection and its row", async () => {
    renderEditor(diagram({ collapsed: false }));
    pressProblemsChord();
    expect(probe().aeroConns).toContain("wing");
    const row = rowFor("dangling-target").closest("li")!;
    await userEvent.click(within(row).getByTestId("problem-fix"));
    expect(probe().aeroConns).not.toContain("wing");
    expect(rows().some((r) => r.dataset.problemRule === "dangling-target")).toBe(false);
  });

  it("expands a process step that goes to a group into the elements inside it", async () => {
    const data = diagram({ collapsed: false, dangling: false });
    data.addProcess(["opt", "mda", "report"], true);
    renderEditor(data);
    pressProblemsChord();
    const row = rowFor("container-process-step").closest("li")!;
    const expand = within(row).getByTestId("problem-fix");
    expect(expand).toHaveAccessibleName("Apply the fix: Replace the step with Aero and Struct, in order");
    await userEvent.click(expand);
    expect(rows().some((r) => r.dataset.problemRule === "container-process-step")).toBe(false);
    expect(JSON.parse(screen.getByTestId("probe").textContent ?? "{}").steps).toEqual(["opt", "aero", "struct", "report"]);
  });

  it("opens the process a broken step is in, and gives the keyboard back when it closes", async () => {
    const data = diagram({ collapsed: false, dangling: false, solver: true });
    data.addProcess(["opt", "aero", "ghost", "struct"], true);
    renderEditor(data);
    pressProblemsChord();
    const row = rowFor("missing-process-step").closest("li")!;
    await userEvent.click(within(row).getByTestId("problem-open"));
    expect(screen.getByText("Edit Process")).toBeInTheDocument();
    expect(screen.getByTestId("step-missing-2")).toHaveTextContent("No element has the id ghost");

    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByText("Edit Process")).toBeNull();
    expect(screen.getByTestId("problems-panel")).toHaveFocus();
  });

  it("adds a solver where the loop needs one", async () => {
    renderEditor(diagram({ collapsed: false, dangling: false }));
    pressProblemsChord();
    const row = rowFor("unsolved-loop").closest("li")!;
    const add = within(row).getByTestId("problem-fix");
    expect(add).toHaveAccessibleName("Apply the fix: Add a solver to MDA, route disp back through it");
    await userEvent.click(add);
    expect(probe().mdaTypes).toEqual(["solver", "explicit", "explicit"]);
    expect(rows().some((r) => r.dataset.problemRule === "unsolved-loop")).toBe(false);
    // Added wired, so it doesn't turn straight into an unconnected-solver warning
    expect(rows().some((r) => r.dataset.problemRule === "unconnected-solver")).toBe(false);
    expect(probe().structConns).toEqual(["solver_1"]);
  });

  it("opens a collapsed group when its process-step row is chosen, to show the elements the step should go to", async () => {
    const data = diagram({ dangling: false });
    data.addProcess(["opt", "mda", "report"], true);
    const { container } = renderEditor(data);
    pressProblemsChord();
    expect(probe().collapsed).toBe(true);
    await userEvent.click(rowFor("container-process-step"));
    expect(probe().collapsed).toBe(false);
    // Aero and Struct, outlined
    expect(container.querySelectorAll(".problem-highlight .problem-outline")).toHaveLength(2);
    // And the arrows into and out of the group step: Optimizer → MDA → Report
    expect(container.querySelectorAll(".problem-highlight .problem-process-segment")).toHaveLength(2);
  });

  it("keeps the process whole when the solver is added after the process was fixed", async () => {
    const data = diagram({ collapsed: false, dangling: false });
    data.addProcess(["opt", "mda", "report"], true);
    renderEditor(data);
    pressProblemsChord();
    // First the process: the group step becomes its elements
    await userEvent.click(within(rowFor("container-process-step").closest("li")!).getByTestId("problem-fix"));
    expect(probe().steps).toEqual(["opt", "aero", "struct", "report"]);
    // Then the loop: the solver goes into the group and into the process
    const loopFix = within(rowFor("unsolved-loop").closest("li")!).getByTestId("problem-fix-text");
    expect(loopFix).toHaveTextContent("Add a solver to MDA, route disp back through it and loop process 1 through it");
    await userEvent.click(within(rowFor("unsolved-loop").closest("li")!).getByTestId("problem-fix"));
    // The process now cycles through the solver
    expect(probe().steps).toEqual(["opt", "solver_1", "aero", "struct", "solver_1", "report"]);
    expect(rows().some((r) => r.dataset.problemRule === "process-skips-solver")).toBe(false);
  });

  it("renumbers an element that shares another's id, keeping its own connections", async () => {
    const data = diagram({ collapsed: false, dangling: false, solver: true });
    // A second element under Struct's id, wired to Report
    const copy = new N2Element("Struct copy", "struct", "explicit");
    copy.addOutput("summary");
    data.findElement("report")!.addInput("summary");
    copy.addConnection("report", "summary", "summary");
    data.disciplines.push(copy);
    renderEditor(data);
    pressProblemsChord();
    const row = rowFor("duplicate-id").closest("li")!;
    const renumber = within(row).getByTestId("problem-fix");
    expect(renumber).toHaveAccessibleName("Apply the fix: Give the later one the id struct_1");
    await userEvent.click(renumber);
    expect(rows().some((r) => r.dataset.problemRule === "duplicate-id")).toBe(false);
    // The first keeps the id and what names it (its feedback to the solver);
    // the copy takes struct_1 and its own wire
    expect(probe().structConns).toEqual(["newton"]);
    expect(probe().copy).toEqual({ id: "struct_1", conns: ["struct_1→report"] });
  });

  it("opens the connection popover on a cell problem, and Esc closes it before the panel", async () => {
    const data = diagram({ collapsed: false, dangling: false });
    // Struct receives a variable it doesn't declare
    data.findElement("aero")!.addConnection("struct", "loads", "pressure");
    renderEditor(data);
    pressProblemsChord();
    const row = rowFor("undeclared-input").closest("li")!;
    await userEvent.click(within(row).getByTestId("problem-open"));
    expect(screen.getByTestId("connection-popover-title")).toHaveTextContent("Aero→Struct");
    // The popover points at what the row was about
    expect(screen.getByTestId("undeclared-note")).toHaveTextContent("pressure isn't declared as an input of Struct");

    act(() => void fireEvent.keyDown(screen.getByTestId("problems-panel"), { key: "Escape" }));
    expect(screen.queryByTestId("connection-popover")).toBeNull();
    expect(screen.getByTestId("problems-panel")).toBeInTheDocument();

    act(() => void fireEvent.keyDown(screen.getByTestId("problems-panel"), { key: "Escape" }));
    expect(screen.queryByTestId("problems-panel")).toBeNull();
  });

  it("dismisses one When opened row with its fix, leaving the rest", async () => {
    renderEditor(diagram(), ["Target element 'wing' not found (from 'wing.cl')", "Something else happened"]);
    pressProblemsChord();
    const section = () => screen.getByTestId("problems-section-opened");
    expect(within(section()).getAllByTestId("problem-row")).toHaveLength(2);
    const first = within(section()).getAllByRole("listitem")[0];
    await userEvent.click(within(first).getByTestId("problem-fix"));
    expect(within(section()).getAllByTestId("problem-row")).toHaveLength(1);
    expect(section()).toHaveTextContent("Something else happened");
  });

  it("lists what mdo-n2 reported on opening under When opened, until dismissed", async () => {
    renderEditor(diagram(), ["Target element 'wing' not found (from 'wing.cl')"]);
    pressProblemsChord();
    expect(screen.getByTestId("problems-section-opened")).toHaveTextContent("A connection to wing was dropped");
    await userEvent.click(screen.getByTestId("problems-dismiss-opened"));
    expect(screen.queryByTestId("problems-section-opened")).toBeNull();
  });

  it("shares the strip beside the toolbar with the Views flyout", async () => {
    renderEditor(diagram());
    pressProblemsChord();
    await userEvent.click(screen.getByTestId("views-pill"));
    expect(screen.getByTestId("views-panel")).toBeInTheDocument();
    expect(screen.queryByTestId("problems-panel")).toBeNull();
    pressProblemsChord();
    expect(screen.getByTestId("problems-panel")).toBeInTheDocument();
    expect(screen.queryByTestId("views-panel")).toBeNull();
  });

  it("closes for Export mode, and asking for it there leaves Export", async () => {
    const { container } = renderEditor(diagram());
    pressProblemsChord();
    await act(async () => {
      await userEvent.keyboard("e");
    });
    expect(screen.queryByTestId("problems-panel")).toBeNull();
    expect(container.querySelector(".problem-highlight")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Problems" }));
    expect(screen.getByTestId("problems-panel")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pan" }).className).toContain("bg-accent-solid");
  });
});
