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
import { render, screen, fireEvent, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ProblemsPanel from "./ProblemsPanel";
import type { Problem } from "../utils/diagnostics";

const problem = (overrides: Partial<Problem> & Pick<Problem, "key">): Problem => ({
  rule: "unsolved-loop",
  severity: "warning",
  source: "model",
  parts: [overrides.key],
  target: { kind: "elements", ids: ["a"] },
  ...overrides,
});

const ERROR = problem({
  key: "err",
  rule: "dangling-target",
  severity: "error",
  parts: [{ element: "Aero" }, " sends 1 connection to ", { id: "wing" }],
  detail: "loads → cl",
  fix: { kind: "remove-connections", ownerId: "aero", connections: [{ targetId: "wing", outputName: "loads", inputName: "cl" }] },
});
const CELL = problem({
  key: "cell",
  rule: "undeclared-output",
  severity: "error",
  parts: ["cell problem"],
  target: { kind: "cell", sourceId: "a", targetId: "b" },
  open: { kind: "connection", sourceId: "a", targetId: "b" },
});
const WARNING = problem({
  key: "warn",
  parts: ["loop problem"],
  fix: { kind: "add-solver", containerId: null },
  fixText: "Add a solver at the top level",
});
const OPENED = problem({ key: "open", rule: "opened-other", source: "open", parts: ["dropped on open"], target: null });
const NOTE = problem({ key: "note", rule: "unfed-inputs", severity: "note", parts: ["A has 1 input nothing feeds"], detail: "alpha" });

function setup(props: Partial<Parameters<typeof ProblemsPanel>[0]> = {}) {
  const handlers = {
    onActivate: vi.fn(),
    onOpen: vi.fn(),
    onFix: vi.fn(),
    onDismissOpened: vi.fn(),
    onEscape: vi.fn(),
    onClose: vi.fn(),
  };
  const utils = render(<ProblemsPanel problems={[ERROR, CELL, WARNING, OPENED, NOTE]} activeKey={null} {...handlers} {...props} />);
  return { ...utils, ...handlers };
}

const rowKeys = () => screen.queryAllByTestId("problem-row").map((r) => r.dataset.problemKey);

describe("ProblemsPanel", () => {
  it("orders the sections errors, warnings, when opened, notes", () => {
    setup();
    const sections = screen.getAllByTestId(/^problems-section-/).map((s) => s.dataset.testid);
    expect(sections).toEqual(["problems-section-errors", "problems-section-warnings", "problems-section-opened", "problems-section-notes"]);
  });

  it("keeps notes collapsed until asked", async () => {
    setup();
    expect(rowKeys()).toEqual(["err", "cell", "warn", "open"]);
    await userEvent.click(screen.getByTestId("problems-notes-toggle"));
    expect(rowKeys()).toEqual(["err", "cell", "warn", "open", "note"]);
  });

  it("opens the notes when a note is the chosen problem", () => {
    setup({ activeKey: "note" });
    expect(rowKeys()).toContain("note");
  });

  it("renders the message, its detail, and what its fix will do", () => {
    setup();
    const [err] = screen.getAllByTestId("problem-row");
    expect(err).toHaveTextContent("Aero sends 1 connection to wing");
    expect(err).toHaveTextContent("loads → cl");
    // Written out as the fix, shown without hovering, and named on
    // the button that applies it
    const warnRow = screen.getAllByRole("listitem")[2];
    expect(within(warnRow).getByTestId("problem-fix-text")).toHaveTextContent("Fix: Add a solver at the top level");
    expect(within(warnRow).getByTestId("problem-fix")).toHaveAccessibleName("Apply the fix: Add a solver at the top level");
  });

  it("shows what to check alongside the fix, and dismisses a row with Delete", () => {
    const DROPPED = problem({
      key: "dropped",
      rule: "opened-missing-target",
      source: "open",
      parts: ["dropped"],
      checkText: "A's x goes nowhere now; connect it in the matrix if it should",
      fix: { kind: "dismiss-open-warning", index: 0 },
      fixText: "Dismiss this; the connection was already dropped when the file was opened",
    });
    const { onFix } = setup({ problems: [DROPPED], activeKey: "dropped" });
    expect(screen.getByTestId("problem-check-text")).toHaveTextContent("Check: A's x goes nowhere now");
    expect(screen.getByTestId("problem-fix-text")).toHaveTextContent("Fix: Dismiss this; the connection was already dropped");
    fireEvent.keyDown(screen.getByTestId("problems-panel"), { key: "Delete" });
    expect(onFix).toHaveBeenCalledWith(DROPPED);
  });

  it("says what to check where there is nothing to apply", () => {
    const DROPPED = problem({
      key: "dropped",
      rule: "opened-missing-target",
      source: "open",
      parts: ["dropped"],
      checkText: "Aero's loads goes nowhere now; connect it in the matrix if it should",
    });
    setup({ problems: [DROPPED] });
    expect(screen.getByTestId("problem-check-text")).toHaveTextContent("Check: Aero's loads goes nowhere now");
    expect(screen.queryByTestId("problem-fix")).toBeNull();
  });

  it("says so when there is nothing to report", () => {
    setup({ problems: [] });
    expect(screen.getByTestId("problems-empty")).toBeInTheDocument();
  });

  it("says there are no errors or warnings when only notes remain", () => {
    setup({ problems: [NOTE] });
    expect(screen.getByText("No errors or warnings.")).toBeInTheDocument();
  });

  it("reveals a clicked row fully", async () => {
    const { onActivate } = setup();
    await userEvent.click(screen.getAllByTestId("problem-row")[0]);
    expect(onActivate).toHaveBeenCalledWith(ERROR, "full");
  });

  it("offers Open only where a problem names an editor, and Remove where there is a fix", () => {
    setup();
    const [errRow, cellRow] = screen.getAllByRole("listitem");
    expect(within(errRow).queryByTestId("problem-open")).toBeNull();
    expect(within(errRow).getByTestId("problem-fix")).toHaveAccessibleName("Apply the fix: Remove");
    expect(within(cellRow).getByTestId("problem-open")).toBeInTheDocument();
    expect(within(cellRow).queryByTestId("problem-fix")).toBeNull();
  });

  it("keeps a hidden Open from taking taps, and shows it on the chosen row", () => {
    const { rerender, onActivate, onOpen, onFix, onDismissOpened, onEscape, onClose } = setup();
    const hidden = within(screen.getAllByRole("listitem")[1]).getByTestId("problem-open").parentElement!;
    expect(hidden.className).toContain("pointer-events-none");
    rerender(
      <ProblemsPanel
        problems={[ERROR, CELL, WARNING, OPENED, NOTE]}
        activeKey="cell"
        {...{ onActivate, onOpen, onFix, onDismissOpened, onEscape, onClose }}
      />,
    );
    const shown = within(screen.getAllByRole("listitem")[1]).getByTestId("problem-open").parentElement!;
    expect(shown.className).not.toContain("pointer-events-none");
  });

  it("opens the process a step problem is in, from the row or with Enter", async () => {
    const STEP = problem({
      key: "step",
      rule: "missing-process-step",
      severity: "error",
      parts: ["step problem"],
      open: { kind: "process", processIndex: 0 },
      fix: { kind: "remove-process-step", processIndex: 0, stepIndex: 1 },
    });
    const { onOpen, onActivate } = setup({ problems: [STEP], activeKey: "step" });
    const open = screen.getByTestId("problem-open");
    expect(open).toHaveAccessibleName("Open the process");
    await userEvent.click(open);
    expect(onOpen).toHaveBeenCalledWith(STEP);
    onOpen.mockClear();
    fireEvent.keyDown(screen.getByTestId("problems-panel"), { key: "Enter" });
    expect(onOpen).toHaveBeenCalledWith(STEP);
    expect(onActivate).not.toHaveBeenCalledWith(STEP, "full");
  });

  it("names each open and fix for what it does", () => {
    const DUP = problem({ key: "dup", rule: "duplicate-id", severity: "error", parts: ["dup"], fix: { kind: "renumber-duplicates", id: "aero" } });
    const LOOP = problem({ key: "loop", parts: ["loop"], fix: { kind: "add-solver", containerId: null } });
    setup({ problems: [DUP, LOOP, CELL] });
    const [dupRow, cellRow, loopRow] = screen.getAllByRole("listitem");
    expect(within(dupRow).getByTestId("problem-fix")).toHaveAccessibleName("Apply the fix: Renumber");
    expect(within(cellRow).getByTestId("problem-open")).toHaveAccessibleName("Open the connection");
    expect(within(loopRow).getByTestId("problem-fix")).toHaveAccessibleName("Apply the fix: Add a solver");
  });

  it("draws the wand on every fix", () => {
    const fixes = [
      problem({ key: "renumber", rule: "duplicate-id", severity: "error", parts: ["r"], fix: { kind: "renumber-duplicates", id: "a" } }),
      problem({ key: "repair", rule: "stale-source-id", severity: "error", parts: ["r"], fix: { kind: "repair-source-ids", ownerId: "a" } }),
      problem({ key: "expand", rule: "container-process-step", severity: "error", parts: ["e"], fix: { kind: "expand-process-step", processIndex: 0, stepIndex: 0 } }),
      problem({ key: "solver", parts: ["s"], fix: { kind: "add-solver", containerId: null } }),
    ];
    setup({ problems: [ERROR, ...fixes] });
    for (const row of screen.getAllByRole("listitem")) {
      expect(within(row).getByTestId("problem-fix").querySelector('[data-glyph="wand"]')).not.toBeNull();
    }
  });

  it("runs only removals on Delete, leaving the other fixes to their buttons", () => {
    const LOOP = problem({ key: "loop", parts: ["loop"], fix: { kind: "add-solver", containerId: null } });
    const { onFix } = setup({ problems: [LOOP, ERROR], activeKey: "loop" });
    fireEvent.keyDown(screen.getByTestId("problems-panel"), { key: "Delete" });
    expect(onFix).not.toHaveBeenCalled();
    // The error sorts first, into Errors
    fireEvent.keyDown(screen.getAllByTestId("problem-row")[0], { key: "Delete" });
    expect(onFix).toHaveBeenCalledWith(ERROR);
  });

  it("runs the fix and the open actions", async () => {
    const { onFix, onOpen } = setup({ activeKey: "cell" });
    await userEvent.click(screen.getAllByTestId("problem-fix")[0]);
    expect(onFix).toHaveBeenCalledWith(ERROR);
    await userEvent.click(screen.getByTestId("problem-open"));
    expect(onOpen).toHaveBeenCalledWith(CELL);
  });

  it("dismisses the When opened rows", async () => {
    const { onDismissOpened } = setup();
    await userEvent.click(screen.getByTestId("problems-dismiss-opened"));
    expect(onDismissOpened).toHaveBeenCalled();
  });

  it("takes the keyboard when it opens", () => {
    setup();
    expect(screen.getByTestId("problems-panel")).toHaveFocus();
  });

  describe("keys", () => {
    it("arrows through the rows with a soft reveal", () => {
      const { onActivate, rerender, onOpen, onFix, onDismissOpened, onEscape, onClose } = setup();
      const panel = screen.getByTestId("problems-panel");
      fireEvent.keyDown(panel, { key: "ArrowDown" });
      expect(onActivate).toHaveBeenLastCalledWith(ERROR, "soft");
      rerender(<ProblemsPanel problems={[ERROR, CELL, WARNING, OPENED, NOTE]} activeKey="err" {...{ onActivate, onOpen, onFix, onDismissOpened, onEscape, onClose }} />);
      fireEvent.keyDown(panel, { key: "ArrowDown" });
      expect(onActivate).toHaveBeenLastCalledWith(CELL, "soft");
      fireEvent.keyDown(panel, { key: "End" });
      // Notes are collapsed, so the last row reachable is the opened one
      expect(onActivate).toHaveBeenLastCalledWith(OPENED, "soft");
    });

    it("reveals fully on Enter, or opens a cell", () => {
      const { onActivate, onOpen } = setup({ activeKey: "warn" });
      fireEvent.keyDown(screen.getByTestId("problems-panel"), { key: "Enter" });
      expect(onActivate).toHaveBeenCalledWith(WARNING, "full");
      onActivate.mockClear();
      const cellRow = screen.getAllByTestId("problem-row")[1];
      fireEvent.keyDown(cellRow, { key: "Enter" });
      expect(onOpen).toHaveBeenCalledWith(CELL);
      expect(onActivate).not.toHaveBeenCalled();
    });

    it("doesn't let Enter on a row also fire the row's click", async () => {
      // userEvent, not fireEvent: it performs the browser's default action, so
      // an Enter that wasn't prevented would click the button a second time
      const { onActivate } = setup({ activeKey: "warn" });
      screen.getAllByTestId("problem-row")[2].focus();
      await userEvent.keyboard("{Enter}");
      expect(onActivate).toHaveBeenCalledTimes(1);
      expect(onActivate).toHaveBeenCalledWith(WARNING, "full");
    });

    it("fixes the row with Delete, and does nothing on a row without a fix", () => {
      const { onFix } = setup({ activeKey: "warn" });
      fireEvent.keyDown(screen.getByTestId("problems-panel"), { key: "Delete" });
      expect(onFix).not.toHaveBeenCalled();
      fireEvent.keyDown(screen.getAllByTestId("problem-row")[0], { key: "Backspace" });
      expect(onFix).toHaveBeenCalledWith(ERROR);
    });

    it("hands Esc to the editor", () => {
      const { onEscape } = setup();
      fireEvent.keyDown(screen.getByTestId("problems-panel"), { key: "Escape" });
      expect(onEscape).toHaveBeenCalled();
    });

    it("keeps the keys it handles from the editor's shortcuts, and lets the rest through", () => {
      setup({ activeKey: "err" });
      const seen: string[] = [];
      const listener = (e: KeyboardEvent) => seen.push(e.key);
      document.addEventListener("keydown", listener);
      try {
        const panel = screen.getByTestId("problems-panel");
        for (const key of ["ArrowDown", "Enter", "Backspace", "Delete", "Escape"]) fireEvent.keyDown(panel, { key });
        // Enter on another button is that button's, but still not the editor's
        fireEvent.keyDown(screen.getByTestId("problems-dismiss-opened"), { key: "Enter" });
        fireEvent.keyDown(panel, { key: "a" });
        fireEvent.keyDown(panel, { key: "z", metaKey: true });
      } finally {
        document.removeEventListener("keydown", listener);
      }
      expect(seen).toEqual(["a", "z"]);
    });
  });
});
