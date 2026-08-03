// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route } from "react-router";
import TypeEditor from "./TypeEditor";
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
const mockDeleteSavedTemplate = vi.fn(async () => {});
const mockDuplicateTemplateToLibrary = vi.fn(async (): Promise<N2Template | null> => null);

vi.mock("../utils/savedTemplates", () => ({
  loadSavedTemplates: () => mockLoadSavedTemplates(),
  saveTemplate: (...args: unknown[]) => mockSaveTemplate(...(args as [])),
  deleteSavedTemplate: (...args: unknown[]) => mockDeleteSavedTemplate(...(args as [])),
  duplicateTemplateToLibrary: (...args: unknown[]) =>
    mockDuplicateTemplateToLibrary(...(args as [])),
}));

let hasFileStorageValue = true;
vi.mock("../utils/desktop", () => ({
  hasFileStorage: () => hasFileStorageValue,
}));

function renderPage() {
  return render(
    <MemoryRouter>
      <TypeEditor />
    </MemoryRouter>,
  );
}

// The screen is two independently scrolling columns: the library you add from
// on the left, the diagram's own types on the right. Scope every query to one.
const available = () => within(screen.getByTestId("available-list"));
const diagram = () => within(screen.getByTestId("diagram-list"));

// Cards are a fixed height and carry only the arrow; every other action lives
// in the detail modal the card body opens.
const openDetail = (scope: ReturnType<typeof available>, i = 0) =>
  userEvent.click(scope.getAllByTestId("template-card-open")[i]!);

const openDetailNamed = (scope: ReturnType<typeof available>, name: string) => {
  const card = scope.getAllByTestId("template-card").find((c) => within(c).queryByText(name))!;
  return userEvent.click(within(card).getByTestId("template-card-open"));
};

// Column widths, per-column scroll offsets, and which cards are visible are not
// observable here: jsdom implements no layout. These tests pin down the
// contract around it — what is in each column, and what moves between them.

describe("TypeEditor", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockN2Data = null;
    hasFileStorageValue = true;
    mockAddTemplate.mockReturnValue("new_id");
    mockLoadSavedTemplates.mockResolvedValue([]);
    mockDuplicateTemplateToLibrary.mockResolvedValue(null);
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

  it("renders diagram types in the right column with their ports", () => {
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

      await openDetail(diagram());

      const modal = within(screen.getByTestId("template-detail-backdrop"));
      expect(modal.getByTestId("template-detail-name")).toHaveTextContent("Aero Solver");
      expect(modal.getByTestId("template-detail-type")).toHaveTextContent("Solver");
      for (const port of ["alpha", "mach", "altitude", "reynolds", "CL"]) {
        expect(modal.getByText(port)).toBeInTheDocument();
      }
    });

    it("closes on its Close button, its backdrop, and Escape", async () => {
      renderPage();

      await openDetail(diagram());
      await userEvent.click(screen.getByTestId("template-detail-close"));
      expect(screen.queryByTestId("template-detail-backdrop")).toBeNull();

      await openDetail(diagram());
      await userEvent.click(screen.getByTestId("template-detail-backdrop"));
      expect(screen.queryByTestId("template-detail-backdrop")).toBeNull();

      await openDetail(diagram());
      await userEvent.keyboard("{Escape}");
      expect(screen.queryByTestId("template-detail-backdrop")).toBeNull();
      // Escape closed the modal without also leaving for the diagram.
      expect(screen.getByText("Element Types")).toBeInTheDocument();
    });

    it("removes from the diagram, closing itself first", async () => {
      renderPage();
      await openDetail(diagram());

      await userEvent.click(screen.getByTestId("remove-from-diagram-detail-btn"));

      expect(mockRemoveTemplate).toHaveBeenCalledWith("t1");
      expect(screen.queryByTestId("template-detail-backdrop")).toBeNull();
    });

    it("adds to the diagram from a library card, closing itself first", async () => {
      renderPage();
      await openDetail(available());

      await userEvent.click(screen.getByTestId("add-to-diagram-detail-btn"));

      expect(mockAddTemplate).toHaveBeenCalled();
      expect(screen.queryByTestId("template-detail-backdrop")).toBeNull();
    });

    it("offers diagram actions only for diagram cards", async () => {
      renderPage();

      await openDetail(available());
      expect(screen.queryByTestId("edit-type-btn")).toBeNull();
      expect(screen.queryByTestId("save-type-btn")).toBeNull();
      expect(screen.getByTestId("duplicate-builtin-btn")).toBeInTheDocument();

      await userEvent.click(screen.getByTestId("template-detail-close"));
      await openDetail(diagram());
      expect(screen.getByTestId("edit-type-btn")).toBeInTheDocument();
      expect(screen.getByTestId("save-type-btn")).toBeInTheDocument();
      expect(screen.queryByTestId("duplicate-builtin-btn")).toBeNull();
    });
  });

  it("opens add modal when Add Type is clicked", async () => {
    mockN2Data = new N2Data();
    renderPage();

    await userEvent.click(screen.getByTestId("add-type-btn"));
    expect(screen.getByTestId("template-modal-backdrop")).toBeInTheDocument();
  });

  it("opens edit modal when Edit is clicked", async () => {
    mockN2Data = new N2Data();
    mockN2Data.templates = [new N2Template("t1", "Solver", "solver")];

    renderPage();

    await openDetail(diagram());
    await userEvent.click(screen.getByTestId("edit-type-btn"));
    expect(screen.getByText("Edit Type")).toBeInTheDocument();
    // The detail modal steps aside for the editor.
    expect(screen.queryByTestId("template-detail-backdrop")).toBeNull();
  });

  it("has a Back to Diagram button", () => {
    mockN2Data = new N2Data();
    renderPage();
    expect(screen.getByText("Back to Diagram")).toBeInTheDocument();
  });

  it("leaves for the diagram on Escape", async () => {
    mockN2Data = new N2Data();
    mockN2Data.templates = [new N2Template("t1", "Solver", "solver")];
    render(
      <MemoryRouter initialEntries={["/types"]}>
        <Routes>
          <Route path="/types" element={<TypeEditor />} />
          <Route path="/diagram" element={<p>the diagram</p>} />
        </Routes>
      </MemoryRouter>,
    );

    await userEvent.keyboard("{Escape}");
    expect(screen.getByText("the diagram")).toBeInTheDocument();
  });

  describe("the two columns", () => {
    it("keeps the library on the left and the diagram's own types on the right", async () => {
      mockN2Data = new N2Data();
      mockN2Data.templates = [new N2Template("t1", "My Own Type", "explicit")];
      mockLoadSavedTemplates.mockResolvedValue([new N2Template("s1", "Saved One", "explicit")]);

      renderPage();
      await waitFor(() => expect(available().getByText("Saved One")).toBeInTheDocument());

      // Built-ins and saved types share the left column.
      expect(available().getAllByTestId("template-card")).toHaveLength(
        BUILTIN_ELEMENT_TEMPLATES.length + 1,
      );
      expect(available().queryByText("My Own Type")).toBeNull();

      expect(diagram().getAllByTestId("template-card")).toHaveLength(1);
      expect(diagram().getByText("My Own Type")).toBeInTheDocument();
    });

    it("merges saved and built-in types into one alphabetical list", async () => {
      mockLoadSavedTemplates.mockResolvedValue([new N2Template("s1", "AAA First", "explicit")]);
      renderPage();
      await waitFor(() => expect(available().getByText("AAA First")).toBeInTheDocument());

      const names = available()
        .getAllByTestId("template-card-name")
        .map((n) => n.textContent!);
      expect(names[0]).toBe("AAA First");
      expect([...names]).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    });

    it("tags built-ins read-only and leaves saved types untagged", async () => {
      mockLoadSavedTemplates.mockResolvedValue([new N2Template("s1", "AAA First", "explicit")]);
      renderPage();
      await waitFor(() => expect(available().getByText("AAA First")).toBeInTheDocument());

      const cards = available().getAllByTestId("template-card");
      // "AAA First" sorts to the top and is a saved type, so it carries no badge.
      expect(within(cards[0]!).queryByTestId("template-card-badge")).toBeNull();
      expect(available().getAllByTestId("template-card-badge")).toHaveLength(
        BUILTIN_ELEMENT_TEMPLATES.length,
      );
    });
  });

  describe("the arrow rails", () => {
    const builtin = BUILTIN_ELEMENT_TEMPLATES[0]!;

    it("points right on library cards and left on diagram cards", () => {
      mockN2Data = new N2Data();
      mockN2Data.templates = [new N2Template("t1", "My Own Type", "explicit")];
      renderPage();

      expect(available().getAllByTestId("add-to-diagram-btn").length).toBeGreaterThan(0);
      expect(available().queryByTestId("remove-from-diagram-btn")).toBeNull();

      expect(diagram().getByTestId("remove-from-diagram-btn")).toBeInTheDocument();
      expect(diagram().queryByTestId("add-to-diagram-btn")).toBeNull();
    });

    it("names the type it will move, for screen readers and tooltips", () => {
      mockN2Data = new N2Data();
      mockN2Data.templates = [new N2Template("t1", "My Own Type", "explicit")];
      renderPage();

      expect(diagram().getByTestId("remove-from-diagram-btn")).toHaveAttribute(
        "aria-label",
        "Remove My Own Type from the diagram",
      );
      expect(available().getAllByTestId("add-to-diagram-btn")[0]).toHaveAttribute(
        "aria-label",
        `Add ${builtin.name} to the diagram`,
      );
    });

    it("adds a copy to the diagram with mutable arrays", async () => {
      mockN2Data = new N2Data();
      renderPage();

      await userEvent.click(available().getAllByTestId("add-to-diagram-btn")[0]!);

      expect(mockAddTemplate).toHaveBeenCalledWith(
        builtin.name,
        builtin.type,
        [...builtin.inputs],
        [...builtin.outputs],
      );
      // The shipped arrays are frozen; the diagram must receive its own copies.
      const [, , inputs, outputs] = mockAddTemplate.mock.calls[0]!;
      expect(Object.isFrozen(inputs)).toBe(false);
      expect(Object.isFrozen(outputs)).toBe(false);
      expect(inputs).not.toBe(builtin.inputs);
    });

    it("suffixes the name when the diagram already has that type", async () => {
      mockN2Data = new N2Data();
      mockN2Data.templates = [new N2Template("t1", builtin.name, builtin.type)];
      renderPage();

      await userEvent.click(available().getAllByTestId("add-to-diagram-btn")[0]!);

      expect(mockAddTemplate).toHaveBeenCalledWith(
        `${builtin.name} (2)`,
        builtin.type,
        expect.anything(),
        expect.anything(),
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

    it("marks a library type the diagram already holds, without removing it", () => {
      mockN2Data = new N2Data();
      mockN2Data.templates = [new N2Template("t1", builtin.name, builtin.type)];
      renderPage();

      const card = available()
        .getAllByTestId("template-card")
        .find((c) => within(c).queryByText(builtin.name))!;
      expect(within(card).getByTestId("template-card-in-diagram")).toBeInTheDocument();
      // It stays available so a second copy can still be added.
      expect(within(card).getByTestId("add-to-diagram-btn")).toBeInTheDocument();
    });

    it("marks it for suffixed copies too", () => {
      mockN2Data = new N2Data();
      mockN2Data.templates = [new N2Template("t1", `${builtin.name} (2)`, builtin.type)];
      renderPage();

      expect(available().getAllByTestId("template-card-in-diagram")).toHaveLength(1);
    });

    it("leaves untouched library types unmarked", () => {
      mockN2Data = new N2Data();
      renderPage();
      expect(available().queryByTestId("template-card-in-diagram")).toBeNull();
    });

    it("lands the new type in the diagram column and scrolls it into view", async () => {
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
      await userEvent.click(available().getAllByTestId("add-to-diagram-btn")[0]!);

      const cards = diagram().getAllByTestId("template-card");
      expect(cards).toHaveLength(2);
      expect(cards[cards.length - 1]).toHaveAttribute("data-template-id", "t2");
      expect(cards[cards.length - 1]).toHaveAttribute("data-new", "true");
      expect(scrollIntoView).toHaveBeenCalled();

      scrollIntoView.mockRestore();
    });
  });

  describe("element type tabs", () => {
    beforeEach(() => {
      mockN2Data = new N2Data();
      mockN2Data.templates = [new N2Template("t1", "My Own Type", "explicit")];
    });

    it("opens on All", () => {
      renderPage();
      expect(screen.getByTestId("type-tab-all")).toHaveAttribute("aria-selected", "true");
      expect(screen.getByTestId("type-tab-driver")).toHaveAttribute("aria-selected", "false");
    });

    it("narrows the library to one element type", async () => {
      renderPage();
      await userEvent.click(screen.getByTestId("type-tab-driver"));

      const types = available()
        .getAllByTestId("template-card-type")
        .map((n) => n.textContent);
      expect(types.length).toBeGreaterThan(0);
      expect(new Set(types)).toEqual(new Set(["Driver"]));
    });

    it("leaves the diagram column alone", async () => {
      renderPage();
      // The diagram's only type is explicit, so a driver filter would hide it
      // if the tabs applied to both columns.
      await userEvent.click(screen.getByTestId("type-tab-driver"));

      expect(diagram().getByText("My Own Type")).toBeInTheDocument();
    });

    it("explains a filter that matches nothing and can clear itself", async () => {
      renderPage();
      await userEvent.click(screen.getByTestId("type-tab-datablock"));

      expect(available().queryByTestId("template-card")).toBeNull();
      expect(screen.getByTestId("no-matches")).toBeInTheDocument();

      await userEvent.click(screen.getByText("Clear filters"));
      expect(screen.getByTestId("type-tab-all")).toHaveAttribute("aria-selected", "true");
      expect(available().getAllByTestId("template-card").length).toBeGreaterThan(0);
    });
  });

  describe("filtering by name", () => {
    beforeEach(() => {
      mockN2Data = new N2Data();
      mockN2Data.templates = [new N2Template("t1", "My Own Type", "explicit")];
    });

    it("narrows the library", async () => {
      renderPage();
      await userEvent.type(screen.getByTestId("type-search"), BUILTIN_ELEMENT_TEMPLATES[0]!.name);

      expect(available().getAllByTestId("template-card")).toHaveLength(1);
      expect(available().getByTestId("template-card-name")).toHaveTextContent(
        BUILTIN_ELEMENT_TEMPLATES[0]!.name,
      );
    });

    it("leaves the diagram column alone", async () => {
      renderPage();
      await userEvent.type(screen.getByTestId("type-search"), "zzz");

      expect(diagram().getByText("My Own Type")).toBeInTheDocument();
    });

    it("does not fire the new-type shortcut while typing in the filter", async () => {
      renderPage();
      await userEvent.type(screen.getByTestId("type-search"), "n");

      expect(screen.queryByTestId("template-modal-backdrop")).toBeNull();
    });
  });

  describe("built-in types", () => {
    const builtin = BUILTIN_ELEMENT_TEMPLATES[0]!;

    it("renders the shipped types even with no diagram loaded", () => {
      renderPage();

      expect(available().getAllByTestId("template-card")).toHaveLength(
        BUILTIN_ELEMENT_TEMPLATES.length,
      );
      expect(available().getByText(builtin.name)).toBeInTheDocument();
    });

    it("marks them read-only", () => {
      renderPage();
      expect(available().getAllByTestId("template-card-badge")[0]).toHaveTextContent(/Read-only/);
    });

    it("offers no edit, save, or remove actions", async () => {
      renderPage();
      await openDetail(available());

      expect(screen.queryByTestId("edit-type-btn")).toBeNull();
      expect(screen.queryByTestId("save-type-btn")).toBeNull();
      expect(screen.queryByTestId("remove-from-diagram-detail-btn")).toBeNull();
      expect(screen.queryByTestId("delete-saved-type-btn")).toBeNull();
    });

    it("duplicates into the user library and refreshes the saved list", async () => {
      renderPage();
      expect(mockLoadSavedTemplates).toHaveBeenCalledTimes(1);
      await openDetail(available());

      await userEvent.click(screen.getByTestId("duplicate-builtin-btn"));

      expect(mockDuplicateTemplateToLibrary).toHaveBeenCalledWith(builtin, []);
      expect(mockLoadSavedTemplates).toHaveBeenCalledTimes(2);
    });

    it("passes the current saved list so duplicates do not collide", async () => {
      const saved = new N2Template("generic_explicit", "ZZZ Saved", builtin.type);
      mockLoadSavedTemplates.mockResolvedValue([saved]);

      renderPage();
      // Wait for the async library load before duplicating.
      await waitFor(() => expect(available().getByText("ZZZ Saved")).toBeInTheDocument());

      await openDetailNamed(available(), builtin.name);
      await userEvent.click(screen.getByTestId("duplicate-builtin-btn"));

      expect(mockDuplicateTemplateToLibrary).toHaveBeenCalledWith(builtin, [saved]);
    });

    it("disables Duplicate without file storage but still shows the types", async () => {
      hasFileStorageValue = false;
      renderPage();

      expect(available().getAllByTestId("template-card").length).toBeGreaterThan(0);
      await openDetail(available());
      const duplicate = screen.getByTestId("duplicate-builtin-btn");
      expect(duplicate).toBeDisabled();
      expect(duplicate).toHaveAttribute("title", "Not available in the browser");
    });
  });

  describe("saved types", () => {
    it("offers Delete from library rather than Duplicate", async () => {
      mockLoadSavedTemplates.mockResolvedValue([new N2Template("s1", "AAA Saved", "explicit")]);
      renderPage();
      await waitFor(() => expect(available().getByText("AAA Saved")).toBeInTheDocument());

      await openDetailNamed(available(), "AAA Saved");
      expect(screen.getByTestId("delete-saved-type-btn")).toBeInTheDocument();
      expect(screen.queryByTestId("duplicate-builtin-btn")).toBeNull();
    });

    it("confirms before removing one from the library", async () => {
      mockLoadSavedTemplates.mockResolvedValue([new N2Template("s1", "AAA Saved", "explicit")]);
      renderPage();
      await waitFor(() => expect(available().getByText("AAA Saved")).toBeInTheDocument());

      await openDetailNamed(available(), "AAA Saved");
      await userEvent.click(screen.getByTestId("delete-saved-type-btn"));

      expect(mockDeleteSavedTemplate).not.toHaveBeenCalled();
      expect(screen.getByTestId("delete-saved-confirm-backdrop")).toBeInTheDocument();

      await userEvent.click(screen.getByTestId("confirm-delete-saved-btn"));
      expect(mockDeleteSavedTemplate).toHaveBeenCalledWith("s1");
    });

    it("shows a diagram type as Saved once it is in the library", async () => {
      mockN2Data = new N2Data();
      mockN2Data.templates = [new N2Template("t1", "Aero", "explicit")];
      mockLoadSavedTemplates.mockResolvedValue([new N2Template("t1", "Aero", "explicit")]);

      renderPage();
      await openDetail(diagram());

      await waitFor(() =>
        expect(screen.getByTestId("save-type-btn")).toHaveTextContent("Saved"),
      );
    });
  });
});
