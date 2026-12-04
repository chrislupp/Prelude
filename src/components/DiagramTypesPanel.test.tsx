// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route } from "react-router";
import LibraryEditor from "../pages/LibraryEditor";
import { N2Data, N2Template, N2Element } from "mdo-n2";
import { BUILTIN_ELEMENT_TEMPLATES } from "../utils/builtinTemplates";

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

/** The Library as the diagram's toolbar opens it: on the This Diagram tab. */
const FROM_DIAGRAM = { pathname: "/library", state: { from: "/diagram" } };

function renderPage() {
  return render(
    <MemoryRouter initialEntries={[FROM_DIAGRAM]}>
      <LibraryEditor />
    </MemoryRouter>,
  );
}

// The page is one list: the types this diagram defines. The library is not
// shown here at all — an element added from it lands its type on its own.
const diagram = () => within(screen.getByTestId("diagram-list"));

// Cards are a fixed height and carry only the delete rail; every other action
// lives in the detail modal the card body opens.
const openDetail = (i = 0) =>
  userEvent.click(diagram().getAllByTestId("template-card-open")[i]!);

// Scroll offsets and which cards are visible are not observable here: jsdom
// implements no layout. These tests pin down the contract around it.

describe("Library › This Diagram", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockN2Data = null;
    mockAddTemplate.mockReturnValue("new_id");
    mockLoadSavedTemplates.mockResolvedValue([]);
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
    tmpl.inputs = ["velocity"];
    tmpl.outputs = ["drag"];
    mockN2Data.templates = [tmpl];

    renderPage();

    expect(screen.queryByTestId("empty-state")).not.toBeInTheDocument();
    expect(diagram().getByTestId("template-card-name")).toHaveTextContent("Aero Solver");
    expect(diagram().getByTestId("template-card-type")).toHaveTextContent("Solver");
    expect(diagram().getByText("velocity")).toBeInTheDocument();
    expect(diagram().getByText("drag")).toBeInTheDocument();
    // Secondary actions are not on the card — the detail modal owns them.
    expect(diagram().queryByTestId("edit-type-btn")).toBeNull();
  });

  it("shows instance count", () => {
    mockN2Data = new N2Data();
    mockN2Data.templates = [new N2Template("t1", "Aero Solver", "solver")];
    const el = new N2Element("Instance 1", "inst1", "solver");
    el.templateId = "t1";
    mockN2Data.disciplines = [el];

    renderPage();

    expect(diagram().getByTestId("template-card-instances")).toHaveAttribute(
      "title",
      "Used by 1 element",
    );
  });

  it("does not show the library — types arrive with the elements that use them", async () => {
    mockN2Data = new N2Data();
    mockN2Data.templates = [new N2Template("t1", "My Own Type", "explicit")];
    mockLoadSavedTemplates.mockResolvedValue([new N2Template("s1", "Saved One", "explicit")]);

    renderPage();
    // Give the async library load a chance to land before asserting it is absent.
    await waitFor(() => expect(mockLoadSavedTemplates).toHaveBeenCalled());

    expect(screen.queryByTestId("available-list")).toBeNull();
    expect(screen.getAllByTestId("template-card")).toHaveLength(1);
    expect(screen.getByText("My Own Type")).toBeInTheDocument();
    expect(screen.queryByText("Saved One")).toBeNull();
    for (const builtin of BUILTIN_ELEMENT_TEMPLATES) {
      expect(screen.queryByText(builtin.name)).toBeNull();
    }
  });

  describe("the detail modal", () => {
    beforeEach(() => {
      mockN2Data = new N2Data();
      const tmpl = new N2Template("t1", "Aero Solver", "solver");
      tmpl.inputs = ["alpha", "mach", "altitude", "reynolds"];
      tmpl.outputs = ["CL"];
      mockN2Data.templates = [tmpl];
    });

    it("opens from the card body and lists every port, including the hidden ones", async () => {
      renderPage();
      // The card collapses the fourth input into a "+1".
      expect(diagram().queryByText("reynolds")).toBeNull();

      await openDetail();

      const modal = within(screen.getByTestId("template-detail-backdrop"));
      expect(modal.getByTestId("template-detail-name")).toHaveTextContent("Aero Solver");
      expect(modal.getByTestId("template-detail-type")).toHaveTextContent("Solver");
      for (const port of ["alpha", "mach", "altitude", "reynolds", "CL"]) {
        expect(modal.getByText(port)).toBeInTheDocument();
      }
    });

    it("closes on its Close button, its backdrop, and Escape", async () => {
      renderPage();

      await openDetail();
      await userEvent.click(screen.getByTestId("template-detail-close"));
      expect(screen.queryByTestId("template-detail-backdrop")).toBeNull();

      await openDetail();
      await userEvent.click(screen.getByTestId("template-detail-backdrop"));
      expect(screen.queryByTestId("template-detail-backdrop")).toBeNull();

      await openDetail();
      await userEvent.keyboard("{Escape}");
      expect(screen.queryByTestId("template-detail-backdrop")).toBeNull();
      // Escape closed the modal without also leaving for the diagram.
      expect(screen.getByText("Element Types")).toBeInTheDocument();
    });

    it("offers edit, save to library, and remove", async () => {
      renderPage();
      await openDetail();

      expect(screen.getByTestId("edit-type-btn")).toBeInTheDocument();
      expect(screen.getByTestId("save-type-btn")).toBeInTheDocument();
      expect(screen.getByTestId("remove-from-diagram-detail-btn")).toBeInTheDocument();
    });

    it("removes from the diagram, closing itself first", async () => {
      renderPage();
      await openDetail();

      await userEvent.click(screen.getByTestId("remove-from-diagram-detail-btn"));

      expect(mockRemoveTemplate).toHaveBeenCalledWith("t1");
      expect(screen.queryByTestId("template-detail-backdrop")).toBeNull();
    });

    it("saves a diagram type up into the library", async () => {
      renderPage();
      await openDetail();
      await waitFor(() => expect(mockLoadSavedTemplates).toHaveBeenCalled());
      const loadsBefore = mockLoadSavedTemplates.mock.calls.length;

      await userEvent.click(screen.getByTestId("save-type-btn"));

      expect(mockSaveTemplate).toHaveBeenCalledWith(mockN2Data!.templates[0]);
      // Refreshed, so the button can switch to "Saved".
      await waitFor(() => expect(mockLoadSavedTemplates.mock.calls.length).toBeGreaterThan(loadsBefore));
    });
  });

  it("opens add modal when New Type is clicked", async () => {
    mockN2Data = new N2Data();
    renderPage();

    await userEvent.click(screen.getByTestId("add-type-btn"));
    expect(screen.getByTestId("template-modal-backdrop")).toBeInTheDocument();
  });

  it("opens edit modal when Edit is clicked", async () => {
    mockN2Data = new N2Data();
    mockN2Data.templates = [new N2Template("t1", "Solver", "solver")];

    renderPage();

    await openDetail();
    await userEvent.click(screen.getByTestId("edit-type-btn"));
    expect(screen.getByText("Edit Type")).toBeInTheDocument();
    // The detail modal steps aside for the editor.
    expect(screen.queryByTestId("template-detail-backdrop")).toBeNull();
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
        <Routes>
          <Route path="/library" element={<LibraryEditor />} />
          <Route path="/diagram" element={<p>the diagram</p>} />
        </Routes>
      </MemoryRouter>,
    );

    await userEvent.keyboard("{Escape}");
    expect(screen.getByText("the diagram")).toBeInTheDocument();
  });

  describe("the delete rail", () => {
    it("names the type it will remove, for screen readers and tooltips", () => {
      mockN2Data = new N2Data();
      mockN2Data.templates = [new N2Template("t1", "My Own Type", "explicit")];
      renderPage();

      expect(diagram().getByTestId("remove-from-diagram-btn")).toHaveAttribute(
        "aria-label",
        "Remove My Own Type from the diagram",
      );
    });

    it("removes an unused type from the diagram straight away", async () => {
      mockN2Data = new N2Data();
      mockN2Data.templates = [new N2Template("t1", "Solver", "solver")];
      renderPage();

      await userEvent.click(diagram().getByTestId("remove-from-diagram-btn"));
      expect(mockRemoveTemplate).toHaveBeenCalledWith("t1");
    });

    it("confirms first when removing a type that elements still use", async () => {
      mockN2Data = new N2Data();
      mockN2Data.templates = [new N2Template("t1", "Solver", "solver")];
      const el = new N2Element("Instance", "inst", "solver");
      el.templateId = "t1";
      mockN2Data.disciplines = [el];

      renderPage();

      await userEvent.click(diagram().getByTestId("remove-from-diagram-btn"));
      expect(mockRemoveTemplate).not.toHaveBeenCalled();
      expect(screen.getByTestId("delete-confirm-backdrop")).toBeInTheDocument();
      expect(screen.getByText(/unlink 1 element/)).toBeInTheDocument();

      await userEvent.click(screen.getByTestId("confirm-delete-btn"));
      expect(mockRemoveTemplate).toHaveBeenCalledWith("t1");
    });
  });

  it("lands a newly created type in the list and scrolls it into view", async () => {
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
    await userEvent.click(
      within(screen.getByTestId("template-modal-backdrop")).getByRole("button", { name: "Add" }),
    );

    const cards = diagram().getAllByTestId("template-card");
    expect(cards).toHaveLength(2);
    expect(cards[cards.length - 1]).toHaveAttribute("data-template-id", "t2");
    expect(cards[cards.length - 1]).toHaveAttribute("data-new", "true");
    expect(scrollIntoView).toHaveBeenCalled();

    scrollIntoView.mockRestore();
  });

  describe("element type tabs", () => {
    beforeEach(() => {
      mockN2Data = new N2Data();
      mockN2Data.templates = [
        new N2Template("t1", "My Own Type", "explicit"),
        new N2Template("t2", "My Driver", "driver"),
      ];
    });

    it("opens on All", () => {
      renderPage();
      expect(screen.getByTestId("type-tab-all")).toHaveAttribute("aria-selected", "true");
      expect(screen.getByTestId("type-tab-driver")).toHaveAttribute("aria-selected", "false");
    });

    it("narrows the list to one element type", async () => {
      renderPage();
      await userEvent.click(screen.getByTestId("type-tab-driver"));

      const types = diagram()
        .getAllByTestId("template-card-type")
        .map((n) => n.textContent);
      expect(types).toEqual(["Driver"]);
    });

    it("explains a filter that matches nothing and can clear itself", async () => {
      renderPage();
      await userEvent.click(screen.getByTestId("type-tab-datablock"));

      expect(diagram().queryByTestId("template-card")).toBeNull();
      expect(screen.getByTestId("no-matches")).toBeInTheDocument();

      await userEvent.click(screen.getByText("Clear filters"));
      expect(screen.getByTestId("type-tab-all")).toHaveAttribute("aria-selected", "true");
      expect(diagram().getAllByTestId("template-card")).toHaveLength(2);
    });

    it("offers the add prompt rather than a filter message when there are no types at all", () => {
      mockN2Data = new N2Data();
      renderPage();
      expect(screen.getByTestId("empty-state")).toBeInTheDocument();
      expect(screen.queryByTestId("no-matches")).toBeNull();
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

      expect(diagram().getAllByTestId("template-card")).toHaveLength(1);
      expect(diagram().getByTestId("template-card-name")).toHaveTextContent("My Own Type");
    });

    it("does not fire the new-type shortcut while typing in the filter", async () => {
      renderPage();
      await userEvent.type(screen.getByTestId("type-search"), "n");

      expect(screen.queryByTestId("template-modal-backdrop")).toBeNull();
    });
  });

  it("shows a diagram type as Saved once it is in the library", async () => {
    mockN2Data = new N2Data();
    mockN2Data.templates = [new N2Template("t1", "Aero", "explicit")];
    mockLoadSavedTemplates.mockResolvedValue([new N2Template("t1", "Aero", "explicit")]);

    renderPage();
    await openDetail();

    await waitFor(() => expect(screen.getByTestId("save-type-btn")).toHaveTextContent("Saved"));
  });
});
