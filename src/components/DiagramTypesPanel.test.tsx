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
import { render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route } from "react-router";
import LibraryEditor from "../pages/LibraryEditor";
import { NavigationProvider } from "../context/NavigationContext";
import { N2Data, N2Template, N2Element } from "mdo-n2";
import { BUILTIN_ELEMENT_TEMPLATES } from "../utils/builtinTemplates";
import { setTemplateMetadata } from "../utils/templateMetadata";

// Mock the DiagramContext
const mockAddTemplate = vi.fn(
  (_name: string, _type: string, _inputs: string[], _outputs: string[]): string => "new_id",
);
const mockUpdateTemplate = vi.fn();
const mockRemoveTemplate = vi.fn();
let mockN2Data: N2Data | null = null;

vi.mock("../context/DiagramContext", () => ({
  useDiagram: () => ({
    n2Data: mockN2Data,
    addTemplate: mockAddTemplate,
    updateTemplate: mockUpdateTemplate,
    removeTemplate: mockRemoveTemplate,
  }),
}));

// The user library is filesystem-backed; stub it so tests drive only the UI.
const mockLoadSavedTemplates = vi.fn(async (): Promise<N2Template[]> => []);
const mockSaveTemplate = vi.fn(async () => {});

vi.mock("../utils/savedTemplates", () => ({
  loadSavedTemplates: () => mockLoadSavedTemplates(),
  saveTemplate: (...args: unknown[]) => mockSaveTemplate(...(args as [])),
  updateSavedTemplate: vi.fn(),
  createSavedTemplate: vi.fn(),
  deleteSavedTemplate: vi.fn(),
  duplicateTemplateToLibrary: vi.fn(),
}));

// The save to library goes through the shared write queue, which writes only
// where the host has file storage. Off by default, as in jsdom.
const storage = vi.hoisted(() => ({ fileStorage: false }));
vi.mock("../utils/desktop", async (original) => ({
  ...(await original<typeof import("../utils/desktop")>()),
  hasFileStorage: () => storage.fileStorage,
}));

/** The Library as the diagram's toolbar opens it: on the This Diagram tab. */
const FROM_DIAGRAM = { pathname: "/library", state: { from: "/diagram" } };

function renderPage() {
  return render(
    <MemoryRouter initialEntries={[FROM_DIAGRAM]}>
      <NavigationProvider>
        <LibraryEditor />
      </NavigationProvider>
    </MemoryRouter>,
  );
}

// The tab is one table: the types this diagram defines. The library is not
// shown here at all — an element added from it lands its type on its own.
const diagram = () => within(screen.getByTestId("diagram-list"));
const pane = () => within(screen.getByTestId("diagram-editor-pane"));

// A row is one line and carries no actions; opening it puts the type in the
// inspector, where it is edited, saved to the library, or removed.
const openRow = (i = 0) => userEvent.click(diagram().getAllByTestId("type-row-open")[i]!);

// Scroll offsets and which rows are visible are not observable here: jsdom
// implements no layout. These tests pin down the contract around it.

describe("Library › This Diagram", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockN2Data = null;
    mockAddTemplate.mockReturnValue("new_id");
    mockLoadSavedTemplates.mockResolvedValue([]);
    storage.fileStorage = false;
    localStorage.clear();
  });

  it("renders with empty state when no data", () => {
    renderPage();
    expect(screen.getByText("Element Types")).toBeInTheDocument();
    expect(screen.getByTestId("empty-state")).toBeInTheDocument();
  });

  it("renders with empty state when no templates", () => {
    mockN2Data = new N2Data();
    renderPage();
    expect(screen.getByTestId("empty-state")).toBeInTheDocument();
  });

  it("renders the diagram's types with their ports", () => {
    mockN2Data = new N2Data();
    const tmpl = new N2Template("t1", "Aero Solver", "solver");
    tmpl.inputs = ["velocity", "mach"];
    tmpl.outputs = ["drag"];
    mockN2Data.templates = [tmpl];

    renderPage();

    expect(screen.queryByTestId("empty-state")).not.toBeInTheDocument();
    expect(diagram().getByTestId("type-row-name")).toHaveTextContent("Aero Solver");
    expect(diagram().getByTestId("type-row-kind")).toHaveTextContent("Solver");
    // Every port by name, however many: the cell cuts off, it does not count.
    expect(diagram().getByTestId("type-row-inputs")).toHaveTextContent("velocity, mach");
    expect(diagram().getByTestId("type-row-inputs")).toHaveAttribute("title", "velocity, mach");
    expect(diagram().getByTestId("type-row-outputs")).toHaveTextContent("drag");
    // Actions are not on the row — the inspector owns them.
    expect(diagram().queryByTestId("remove-from-diagram-btn")).toBeNull();
  });

  it("shows how many elements use each type", () => {
    mockN2Data = new N2Data();
    mockN2Data.templates = [new N2Template("t1", "Aero Solver", "solver"), new N2Template("t2", "Spare", "solver")];
    const el = new N2Element("Instance 1", "inst1", "solver");
    el.templateId = "t1";
    mockN2Data.disciplines = [el];

    renderPage();

    const [used, unused] = diagram().getAllByTestId("type-row-used");
    expect(used).toHaveTextContent("1");
    expect(used).toHaveAttribute("title", "Used by 1 element");
    expect(unused).toHaveTextContent("—");
    expect(unused).toHaveAttribute("title", "Not used by any element");
  });

  it("does not show the library — types arrive with the elements that use them", async () => {
    mockN2Data = new N2Data();
    mockN2Data.templates = [new N2Template("t1", "My Own Type", "explicit")];
    mockLoadSavedTemplates.mockResolvedValue([new N2Template("s1", "Saved One", "explicit")]);

    renderPage();
    // Give the async library load a chance to land before asserting it is absent.
    await waitFor(() => expect(mockLoadSavedTemplates).toHaveBeenCalled());

    expect(screen.queryByTestId("available-list")).toBeNull();
    expect(screen.getAllByTestId("type-row")).toHaveLength(1);
    expect(screen.getByText("My Own Type")).toBeInTheDocument();
    expect(screen.queryByText("Saved One")).toBeNull();
    for (const builtin of BUILTIN_ELEMENT_TEMPLATES) {
      expect(screen.queryByText(builtin.name)).toBeNull();
    }
  });

  describe("the inspector", () => {
    beforeEach(() => {
      mockN2Data = new N2Data();
      const tmpl = new N2Template("t1", "Aero Solver", "solver");
      tmpl.inputs = ["alpha", "mach", "altitude", "reynolds"];
      tmpl.outputs = ["CL"];
      mockN2Data.templates = [tmpl];
      const el = new N2Element("Instance", "inst", "solver");
      el.templateId = "t1";
      mockN2Data.disciplines = [el];
    });

    it("starts with one prompt to select a type", () => {
      renderPage();
      expect(screen.getByTestId("diagram-empty-pane")).toHaveTextContent(/^Select a type to edit it$/);
    });

    it("opens a row into the form, with every port on its own line", async () => {
      renderPage();
      await openRow();

      expect(pane().getByTestId("inspector-title")).toHaveTextContent("Aero Solver");
      expect(pane().getByTestId("type-instances")).toHaveTextContent("Used by 1 element");
      expect(screen.getByTestId("template-name-input")).toHaveValue("Aero Solver");
      expect(pane().getAllByTestId("template-input-row").map((r) => within(r).getByTestId("template-input-row-name").textContent)).toEqual([
        "alpha",
        "mach",
        "altitude",
        "reynolds",
      ]);
      expect(pane().getAllByTestId("template-output-row")).toHaveLength(1);
      expect(diagram().getByTestId("type-row")).toHaveAttribute("data-selected", "true");
    });

    it("writes an edit to the diagram only on Save", async () => {
      renderPage();
      await openRow();
      expect(screen.getByTestId("save-diagram-type-btn")).toBeDisabled();

      await userEvent.type(screen.getByTestId("template-input-text"), "cfl{Enter}");
      expect(mockUpdateTemplate).not.toHaveBeenCalled();
      expect(screen.getByTestId("diagram-unsaved-indicator")).toBeInTheDocument();

      await userEvent.click(screen.getByTestId("save-diagram-type-btn"));

      expect(mockUpdateTemplate).toHaveBeenCalledWith(
        "t1",
        "Aero Solver",
        "solver",
        ["alpha", "mach", "altitude", "reynolds", "cfl"],
        ["CL"],
        { origin: "", authors: [], license: "", versions: [], defaultVersion: "" },
      );
      expect(screen.queryByTestId("diagram-unsaved-indicator")).toBeNull();
    });

    it("edits where the type comes from, and saves it trimmed", async () => {
      setTemplateMetadata(mockN2Data!.templates[0], { origin: "old/repo" });
      renderPage();
      await openRow();
      const origin = screen.getByLabelText("Origin");
      expect(origin).toHaveValue("old/repo");

      await userEvent.clear(origin);
      await userEvent.type(origin, " github.com/org/aero ");
      expect(screen.getByTestId("diagram-unsaved-indicator")).toBeInTheDocument();
      await userEvent.click(screen.getByTestId("save-diagram-type-btn"));

      expect(mockUpdateTemplate).toHaveBeenCalledWith(
        "t1",
        "Aero Solver",
        "solver",
        ["alpha", "mach", "altitude", "reynolds"],
        ["CL"],
        { origin: "github.com/org/aero", authors: [], license: "", versions: [], defaultVersion: "" },
      );
    });

    it("removes a port from its own row", async () => {
      renderPage();
      await openRow();

      await userEvent.click(pane().getByRole("button", { name: "Remove input mach" }));

      expect(pane().getAllByTestId("template-input-row").map((r) => within(r).getByTestId("template-input-row-name").textContent)).toEqual([
        "alpha",
        "altitude",
        "reynolds",
      ]);
    });

    it("reverts to what the diagram holds", async () => {
      renderPage();
      await openRow();
      await userEvent.type(screen.getByTestId("template-name-input"), "!");

      await userEvent.click(screen.getByTestId("revert-diagram-type-btn"));

      expect(screen.getByTestId("template-name-input")).toHaveValue("Aero Solver");
      expect(mockUpdateTemplate).not.toHaveBeenCalled();
    });

    it("refuses a name another type in the diagram already uses", async () => {
      mockN2Data!.templates.push(new N2Template("t2", "Structures", "explicit"));
      renderPage();
      await openRow();

      await userEvent.clear(screen.getByTestId("template-name-input"));
      await userEvent.type(screen.getByTestId("template-name-input"), "structures");

      await userEvent.tab();
      expect(screen.getByTestId("duplicate-name-error")).toBeInTheDocument();
      await userEvent.click(screen.getByTestId("save-diagram-type-btn"));
      expect(screen.getByTestId("template-name-input")).toBeInvalid();
      expect(screen.getByTestId("template-name-input")).toHaveFocus();
    });

    it("asks before dropping an edit for another row", async () => {
      mockN2Data!.templates.push(new N2Template("t2", "Structures", "explicit"));
      renderPage();
      await openRow(0);
      await userEvent.type(screen.getByTestId("template-name-input"), "!");

      await openRow(1);
      expect(screen.getByTestId("discard-changes-backdrop")).toBeInTheDocument();
      expect(screen.getByTestId("template-name-input")).toHaveValue("Aero Solver!");

      await userEvent.click(screen.getByTestId("confirm-discard-btn"));
      expect(screen.getByTestId("template-name-input")).toHaveValue("Structures");
    });

    it("asks before leaving the tab with an edit in hand", async () => {
      renderPage();
      await openRow();
      await userEvent.type(screen.getByTestId("template-name-input"), "!");

      await userEvent.click(screen.getByTestId("library-tab-types"));

      expect(screen.getByTestId("discard-changes-backdrop")).toBeInTheDocument();
      expect(screen.getByTestId("library-tab-diagram")).toHaveAttribute("aria-selected", "true");
    });

    it("saves a diagram type up into the library", async () => {
      storage.fileStorage = true;
      renderPage();
      await openRow();
      await waitFor(() => expect(mockLoadSavedTemplates).toHaveBeenCalled());
      const loadsBefore = mockLoadSavedTemplates.mock.calls.length;

      await userEvent.click(screen.getByTestId("save-type-btn"));

      await waitFor(() => expect(mockSaveTemplate).toHaveBeenCalledWith(mockN2Data!.templates[0]));
      // Refreshed, so the button can switch to "In library".
      await waitFor(() => expect(mockLoadSavedTemplates.mock.calls.length).toBeGreaterThan(loadsBefore));
    });

    // What goes to the library is the type as the diagram holds it. With an
    // edit pending that would write the old version without saying so.
    it("holds the save to library until the edit is saved to the diagram", async () => {
      renderPage();
      await openRow();
      await userEvent.type(screen.getByTestId("template-name-input"), "!");

      const save = screen.getByTestId("save-type-btn");
      expect(save).toBeDisabled();
      expect(save).toHaveAttribute("title", "Save your changes to the diagram first");
    });
  });

  it("shows a diagram type as in the library once it is", async () => {
    mockN2Data = new N2Data();
    mockN2Data.templates = [new N2Template("t1", "Aero", "explicit")];
    mockLoadSavedTemplates.mockResolvedValue([new N2Template("t1", "Aero", "explicit")]);

    renderPage();
    await openRow();

    await waitFor(() => expect(screen.getByTestId("save-type-btn")).toHaveTextContent("In library"));
  });

  describe("a new type", () => {
    it("opens a blank form in the inspector, not a dialog", async () => {
      mockN2Data = new N2Data();
      renderPage();

      await userEvent.click(screen.getByTestId("add-type-btn"));

      expect(pane().getByTestId("inspector-title")).toHaveTextContent("New Type");
      expect(pane().getByRole("button", { name: "Simple", pressed: true })).toBeEnabled();
      expect(pane().queryByLabelText("Add version")).toBeNull();
      expect(screen.getByTestId("template-name-input")).toHaveValue("");
      expect(screen.getByTestId("save-diagram-type-btn")).toHaveTextContent("Create");
      await userEvent.click(screen.getByTestId("save-diagram-type-btn"));
      expect(screen.getByTestId("template-name-input")).toBeInvalid();
      expect(screen.getByTestId("template-name-input")).toHaveFocus();
      expect(screen.queryByTestId("remove-from-diagram-btn")).toBeNull();
      expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("opens on N, and not while typing in the filter", async () => {
      mockN2Data = new N2Data();
      mockN2Data.templates = [new N2Template("t1", "My Own Type", "explicit")];
      renderPage();

      await userEvent.type(screen.getByTestId("type-search"), "n");
      expect(screen.queryByTestId("template-name-input")).toBeNull();

      (document.activeElement as HTMLElement).blur();
      await userEvent.keyboard("n");
      expect(screen.getByTestId("template-name-input")).toHaveValue("");
    });

    it("lands in the table, selected and scrolled into view", async () => {
      const scrollIntoView = vi
        .spyOn(Element.prototype, "scrollIntoView")
        .mockImplementation(() => {});
      mockN2Data = new N2Data();
      mockN2Data.templates = [new N2Template("t1", "First", "solver")];
      // The real context pushes onto n2Data.templates and returns the new id.
      mockAddTemplate.mockImplementation((name, type) => {
        mockN2Data!.templates.push(new N2Template("t2", name, type));
        return "t2";
      });

      renderPage();
      await userEvent.click(screen.getByTestId("add-type-btn"));
      await userEvent.type(screen.getByTestId("template-name-input"), "Second");
      await userEvent.click(screen.getByTestId("save-diagram-type-btn"));

      expect(mockAddTemplate).toHaveBeenCalledWith("Second", "explicit", [], [], { origin: "", authors: [], license: "", versions: [], defaultVersion: "" });
      const rows = diagram().getAllByTestId("type-row");
      expect(rows).toHaveLength(2);
      expect(rows[rows.length - 1]).toHaveAttribute("data-template-id", "t2");
      expect(rows[rows.length - 1]).toHaveAttribute("data-new", "true");
      expect(rows[rows.length - 1]).toHaveAttribute("data-selected", "true");
      expect(scrollIntoView).toHaveBeenCalled();

      scrollIntoView.mockRestore();
    });
  });

  it("opens on this diagram's types and leads back to the diagram", () => {
    mockN2Data = new N2Data();
    renderPage();
    expect(screen.getByTestId("library-tab-diagram")).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Back to Diagram")).toBeInTheDocument();
  });

  it("leaves for the diagram on Escape", async () => {
    mockN2Data = new N2Data();
    mockN2Data.templates = [new N2Template("t1", "Solver", "solver")];
    render(
      <MemoryRouter initialEntries={[FROM_DIAGRAM]}>
        <NavigationProvider>
          <Routes>
            <Route path="/library" element={<LibraryEditor />} />
            <Route path="/diagram" element={<p>the diagram</p>} />
          </Routes>
        </NavigationProvider>
      </MemoryRouter>,
    );

    await userEvent.keyboard("{Escape}");
    expect(screen.getByText("the diagram")).toBeInTheDocument();
  });

  describe("removing a type", () => {
    it("names the type it will remove, for the tooltip", async () => {
      mockN2Data = new N2Data();
      mockN2Data.templates = [new N2Template("t1", "My Own Type", "explicit")];
      renderPage();
      await openRow();

      expect(screen.getByTestId("remove-from-diagram-btn")).toHaveAttribute(
        "title",
        "Remove My Own Type from the diagram",
      );
    });

    it("removes an unused type from the diagram straight away", async () => {
      mockN2Data = new N2Data();
      mockN2Data.templates = [new N2Template("t1", "Solver", "solver")];
      renderPage();
      await openRow();

      await userEvent.click(screen.getByTestId("remove-from-diagram-btn"));

      expect(mockRemoveTemplate).toHaveBeenCalledWith("t1");
      expect(screen.getByTestId("diagram-empty-pane")).toBeInTheDocument();
    });

    it("confirms first when removing a type that elements still use", async () => {
      mockN2Data = new N2Data();
      mockN2Data.templates = [new N2Template("t1", "Solver", "solver")];
      const el = new N2Element("Instance", "inst", "solver");
      el.templateId = "t1";
      mockN2Data.disciplines = [el];

      renderPage();
      await openRow();

      await userEvent.click(screen.getByTestId("remove-from-diagram-btn"));
      expect(mockRemoveTemplate).not.toHaveBeenCalled();
      expect(screen.getByTestId("delete-confirm-backdrop")).toBeInTheDocument();
      expect(screen.getByText(/unlink 1 element/)).toBeInTheDocument();

      // Escape answers the question; it does not also leave the Library.
      await userEvent.keyboard("{Escape}");
      expect(screen.getByText("Element Types")).toBeInTheDocument();
      expect(mockRemoveTemplate).not.toHaveBeenCalled();

      await userEvent.click(screen.getByTestId("remove-from-diagram-btn"));
      await userEvent.click(screen.getByTestId("confirm-delete-btn"));
      expect(mockRemoveTemplate).toHaveBeenCalledWith("t1");
    });
  });

  describe("kind tabs", () => {
    beforeEach(() => {
      mockN2Data = new N2Data();
      mockN2Data.templates = [
        new N2Template("t1", "My Own Type", "explicit"),
        new N2Template("t2", "My Driver", "driver"),
      ];
    });

    it("opens on All, with each kind counted", () => {
      renderPage();
      expect(screen.getByTestId("type-tab-all")).toHaveAttribute("aria-selected", "true");
      expect(screen.getByTestId("type-tab-driver")).toHaveAttribute("aria-selected", "false");
      expect(screen.getByTestId("type-count-all")).toHaveTextContent("2");
      expect(screen.getByTestId("type-count-driver")).toHaveTextContent("1");
      expect(screen.getByTestId("type-count-solver")).toHaveTextContent("0");
    });

    it("narrows the list to one kind", async () => {
      renderPage();
      await userEvent.click(screen.getByTestId("type-tab-driver"));

      const types = diagram()
        .getAllByTestId("type-row-kind")
        .map((n) => n.textContent);
      expect(types).toEqual(["Driver"]);
    });

    it("explains a filter that matches nothing and can clear itself", async () => {
      renderPage();
      await userEvent.click(screen.getByTestId("type-tab-datablock"));

      expect(diagram().queryByTestId("type-row")).toBeNull();
      expect(screen.getByTestId("no-matches")).toBeInTheDocument();

      await userEvent.click(screen.getByText("Clear filters"));
      expect(screen.getByTestId("type-tab-all")).toHaveAttribute("aria-selected", "true");
      expect(diagram().getAllByTestId("type-row")).toHaveLength(2);
    });

    it("says the diagram has no types rather than blaming a filter when there are none at all", () => {
      mockN2Data = new N2Data();
      renderPage();
      expect(screen.getByTestId("empty-state")).toBeInTheDocument();
      expect(screen.queryByTestId("no-matches")).toBeNull();
    });

    it("groups by kind with the same switch the saved types use", async () => {
      renderPage();
      await userEvent.click(screen.getByTestId("group-by-kind-btn"));

      expect(diagram().getByTestId("type-group-explicit")).toHaveTextContent("Explicit1");
      expect(diagram().getByTestId("type-group-driver")).toHaveTextContent("Driver1");
      expect(diagram().queryByTestId("type-row-kind")).toBeNull();

      // One choice for both tabs: it is a way of reading types, not a tab's own.
      await userEvent.click(screen.getByTestId("library-tab-types"));
      expect(screen.getByTestId("group-by-kind-btn")).toHaveAttribute("aria-pressed", "true");
    });
  });

  describe("filtering by name", () => {
    beforeEach(() => {
      mockN2Data = new N2Data();
      mockN2Data.templates = [
        new N2Template("t1", "My Own Type", "explicit"),
        new N2Template("t2", "Something Else", "explicit"),
      ];
    });

    it("narrows the list", async () => {
      renderPage();
      await userEvent.type(screen.getByTestId("type-search"), "own");

      expect(diagram().getAllByTestId("type-row")).toHaveLength(1);
      expect(diagram().getByTestId("type-row-name")).toHaveTextContent("My Own Type");
    });
  });
});
