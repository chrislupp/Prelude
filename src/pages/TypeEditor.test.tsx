import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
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

let isElectronValue = true;
vi.mock("../utils/desktop", () => ({
  isElectron: () => isElectronValue,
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

// Actions live in the expanded panel, so anything that clicks one expands first.
const expand = (scope: ReturnType<typeof available>, i = 0) =>
  userEvent.click(scope.getAllByTestId("template-row-toggle")[i]!);

// Column widths, per-column scroll offsets, and which rows are visible are not
// observable here: jsdom implements no layout. These tests pin down the
// contract around it — what is in each column, and what moves between them.

describe("TypeEditor", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockN2Data = null;
    isElectronValue = true;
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

  it("renders diagram types in the right column, revealing ports on expand", async () => {
    mockN2Data = new N2Data();
    const tmpl = new N2Template("t1", "Aero Solver", "solver");
    tmpl.inputs = ["velocity"];
    tmpl.outputs = ["drag"];
    mockN2Data.templates = [tmpl];

    renderPage();

    expect(screen.queryByTestId("empty-state")).not.toBeInTheDocument();
    expect(diagram().getByTestId("template-row-name")).toHaveTextContent("Aero Solver");
    expect(diagram().getByTestId("template-row-type")).toHaveTextContent("Solver");
    expect(diagram().getByTestId("template-row-ports")).toHaveTextContent("1 in · 1 out");

    // Ports are collapsed away until the row is opened.
    expect(screen.queryByText("velocity")).toBeNull();

    await expand(diagram());

    expect(diagram().getByText("velocity")).toBeInTheDocument();
    expect(diagram().getByText("drag")).toBeInTheDocument();
  });

  it("shows instance count", () => {
    mockN2Data = new N2Data();
    const tmpl = new N2Template("t1", "Aero Solver", "solver");
    mockN2Data.templates = [tmpl];
    const el = new N2Element("Instance 1", "inst1", "solver");
    el.templateId = "t1";
    mockN2Data.disciplines = [el];

    renderPage();

    expect(diagram().getByTestId("template-row-instances")).toHaveAttribute(
      "title",
      "Used by 1 element",
    );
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

    await expand(diagram());
    await userEvent.click(diagram().getByTestId("edit-type-btn"));
    expect(screen.getByText("Edit Type")).toBeInTheDocument();
  });

  it("deletes template directly when no instances", async () => {
    mockN2Data = new N2Data();
    mockN2Data.templates = [new N2Template("t1", "Solver", "solver")];

    renderPage();

    await expand(diagram());
    await userEvent.click(diagram().getByTestId("delete-type-btn"));
    expect(mockRemoveTemplate).toHaveBeenCalledWith("t1");
  });

  it("shows confirmation dialog when deleting template with instances", async () => {
    mockN2Data = new N2Data();
    mockN2Data.templates = [new N2Template("t1", "Solver", "solver")];
    const el = new N2Element("Instance", "inst", "solver");
    el.templateId = "t1";
    mockN2Data.disciplines = [el];

    renderPage();

    await expand(diagram());
    await userEvent.click(diagram().getByTestId("delete-type-btn"));
    // Should not delete yet — should show confirmation
    expect(mockRemoveTemplate).not.toHaveBeenCalled();
    expect(screen.getByTestId("delete-confirm-backdrop")).toBeInTheDocument();
    expect(screen.getByText(/unlink 1 element/)).toBeInTheDocument();

    // Confirm delete
    await userEvent.click(screen.getByTestId("confirm-delete-btn"));
    expect(mockRemoveTemplate).toHaveBeenCalledWith("t1");
  });

  it("has a Back to Diagram button", () => {
    mockN2Data = new N2Data();
    renderPage();
    expect(screen.getByText("Back to Diagram")).toBeInTheDocument();
  });

  describe("the two columns", () => {
    it("keeps the library on the left and the diagram's own types on the right", async () => {
      mockN2Data = new N2Data();
      mockN2Data.templates = [new N2Template("t1", "My Own Type", "explicit")];
      mockLoadSavedTemplates.mockResolvedValue([new N2Template("s1", "Saved One", "explicit")]);

      renderPage();
      await waitFor(() => expect(available().getByText("Saved One")).toBeInTheDocument());

      // Built-ins and saved types share the left column.
      expect(available().getAllByTestId("template-row")).toHaveLength(
        BUILTIN_ELEMENT_TEMPLATES.length + 1,
      );
      expect(available().queryByText("My Own Type")).toBeNull();

      expect(diagram().getAllByTestId("template-row")).toHaveLength(1);
      expect(diagram().getByText("My Own Type")).toBeInTheDocument();
    });

    it("merges saved and built-in types into one alphabetical list", async () => {
      mockLoadSavedTemplates.mockResolvedValue([new N2Template("s1", "AAA First", "explicit")]);
      renderPage();
      await waitFor(() => expect(available().getByText("AAA First")).toBeInTheDocument());

      const names = available()
        .getAllByTestId("template-row-name")
        .map((n) => n.textContent!);
      expect(names[0]).toBe("AAA First");
      expect([...names]).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    });

    it("tags built-ins read-only and leaves saved types untagged", async () => {
      mockLoadSavedTemplates.mockResolvedValue([new N2Template("s1", "AAA First", "explicit")]);
      renderPage();
      await waitFor(() => expect(available().getByText("AAA First")).toBeInTheDocument());

      const rows = available().getAllByTestId("template-row");
      // "AAA First" sorts to the top and is a saved type, so it carries no badge.
      expect(within(rows[0]!).queryByTestId("template-row-badge")).toBeNull();
      expect(available().getAllByTestId("template-row-badge")).toHaveLength(
        BUILTIN_ELEMENT_TEMPLATES.length,
      );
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
        .getAllByTestId("template-row-type")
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

      expect(available().queryByTestId("template-row")).toBeNull();
      expect(screen.getByTestId("no-matches")).toBeInTheDocument();

      await userEvent.click(screen.getByText("Clear filters"));
      expect(screen.getByTestId("type-tab-all")).toHaveAttribute("aria-selected", "true");
      expect(available().getAllByTestId("template-row").length).toBeGreaterThan(0);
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

      expect(available().getAllByTestId("template-row")).toHaveLength(1);
      expect(available().getByTestId("template-row-name")).toHaveTextContent(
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

  describe("expansion", () => {
    beforeEach(() => {
      mockN2Data = new N2Data();
      mockN2Data.templates = [
        new N2Template("t1", "First", "solver"),
        new N2Template("t2", "Second", "explicit"),
      ];
    });

    it("keeps at most one row open across both columns", async () => {
      renderPage();

      await expand(diagram(), 0);
      expect(diagram().getAllByTestId("template-row-toggle")[0]).toHaveAttribute(
        "aria-expanded",
        "true",
      );

      // Opening a library row on the left closes the diagram row on the right.
      await expand(available(), 0);
      expect(diagram().getAllByTestId("template-row-toggle")[0]).toHaveAttribute(
        "aria-expanded",
        "false",
      );
      expect(available().getAllByTestId("template-row-toggle")[0]).toHaveAttribute(
        "aria-expanded",
        "true",
      );
    });

    it("collapses a row when it is clicked again", async () => {
      renderPage();
      const toggle = () => diagram().getAllByTestId("template-row-toggle")[0]!;

      expect(toggle()).toHaveAttribute("aria-expanded", "false");
      await expand(diagram(), 0);
      expect(toggle()).toHaveAttribute("aria-expanded", "true");
      await expand(diagram(), 0);
      expect(toggle()).toHaveAttribute("aria-expanded", "false");
    });

    it("collapses on Escape instead of leaving the screen", async () => {
      renderPage();

      await expand(diagram(), 0);
      await userEvent.keyboard("{Escape}");

      expect(diagram().getAllByTestId("template-row-toggle")[0]).toHaveAttribute(
        "aria-expanded",
        "false",
      );
      // Still on the type editor — a second Escape is what navigates away.
      expect(screen.getByText("Element Types")).toBeInTheDocument();
    });

    it("does not collide when a library type and a diagram type share an id", async () => {
      mockLoadSavedTemplates.mockResolvedValue([new N2Template("t1", "Shared Name", "explicit")]);
      renderPage();
      await waitFor(() => expect(available().getByText("Shared Name")).toBeInTheDocument());

      // Both rows carry template id "t1"; only the one clicked may open.
      const libraryRow = available()
        .getAllByTestId("template-row")
        .find((r) => r.getAttribute("data-template-id") === "t1")!;
      await userEvent.click(within(libraryRow).getByTestId("template-row-toggle"));

      expect(within(libraryRow).getByTestId("template-row-toggle")).toHaveAttribute(
        "aria-expanded",
        "true",
      );
      expect(diagram().getAllByTestId("template-row-toggle")[0]).toHaveAttribute(
        "aria-expanded",
        "false",
      );
    });
  });

  describe("adding from the library", () => {
    const builtin = BUILTIN_ELEMENT_TEMPLATES[0]!;

    it("adds a copy to the diagram with mutable arrays", async () => {
      mockN2Data = new N2Data();
      renderPage();
      await expand(available(), 0);

      await userEvent.click(available().getByTestId("add-to-diagram-btn"));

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
      await expand(available(), 0);

      await userEvent.click(available().getByTestId("add-to-diagram-btn"));

      expect(mockAddTemplate).toHaveBeenCalledWith(
        `${builtin.name} (2)`,
        builtin.type,
        expect.anything(),
        expect.anything(),
      );
    });

    it("marks a library type the diagram already holds, without removing it", () => {
      mockN2Data = new N2Data();
      mockN2Data.templates = [new N2Template("t1", builtin.name, builtin.type)];
      renderPage();

      const row = available()
        .getAllByTestId("template-row")
        .find((r) => within(r).queryByText(builtin.name))!;
      expect(within(row).getByTestId("template-row-in-diagram")).toBeInTheDocument();
      // It stays available so a second copy can still be added.
      expect(row).toBeInTheDocument();
    });

    it("marks it for suffixed copies too", () => {
      mockN2Data = new N2Data();
      mockN2Data.templates = [new N2Template("t1", `${builtin.name} (2)`, builtin.type)];
      renderPage();

      expect(available().getAllByTestId("template-row-in-diagram")).toHaveLength(1);
    });

    it("leaves untouched library types unmarked", () => {
      mockN2Data = new N2Data();
      renderPage();
      expect(available().queryByTestId("template-row-in-diagram")).toBeNull();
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
      await userEvent.click(screen.getByTestId("add-type-btn"));
      await userEvent.type(screen.getByTestId("template-name-input"), "Second");
      await userEvent.click(screen.getByRole("button", { name: "Add" }));

      const rows = diagram().getAllByTestId("template-row");
      expect(rows).toHaveLength(2);
      expect(rows[rows.length - 1]).toHaveAttribute("data-template-id", "t2");
      expect(rows[rows.length - 1]).toHaveAttribute("data-new", "true");
      expect(scrollIntoView).toHaveBeenCalled();

      scrollIntoView.mockRestore();
    });
  });

  describe("built-in types", () => {
    const builtin = BUILTIN_ELEMENT_TEMPLATES[0]!;

    it("renders the shipped types even with no diagram loaded", () => {
      renderPage();

      expect(available().getAllByTestId("template-row")).toHaveLength(
        BUILTIN_ELEMENT_TEMPLATES.length,
      );
      expect(available().getByText(builtin.name)).toBeInTheDocument();
    });

    it("marks them read-only", () => {
      renderPage();
      expect(available().getAllByTestId("template-row-badge")[0]).toHaveTextContent(/Read-only/);
    });

    it("offers no edit, delete, or save actions", async () => {
      renderPage();
      // Assert with the panel open — a collapsed row hides every action, so
      // checking a closed row would pass for the wrong reason.
      await expand(available(), 0);

      expect(available().getByTestId("template-row-panel")).toBeInTheDocument();
      expect(available().queryByTestId("edit-type-btn")).toBeNull();
      expect(available().queryByTestId("delete-type-btn")).toBeNull();
      expect(available().queryByTestId("save-type-btn")).toBeNull();
      expect(available().queryByTestId("delete-saved-type-btn")).toBeNull();
    });

    it("duplicates into the user library and refreshes the saved list", async () => {
      renderPage();
      expect(mockLoadSavedTemplates).toHaveBeenCalledTimes(1);
      await expand(available(), 0);

      await userEvent.click(available().getByTestId("duplicate-builtin-btn"));

      expect(mockDuplicateTemplateToLibrary).toHaveBeenCalledWith(builtin, []);
      expect(mockLoadSavedTemplates).toHaveBeenCalledTimes(2);
    });

    it("passes the current saved list so duplicates do not collide", async () => {
      const saved = new N2Template("generic_explicit", "ZZZ Saved", builtin.type);
      mockLoadSavedTemplates.mockResolvedValue([saved]);

      renderPage();
      // Wait for the async library load before duplicating.
      await waitFor(() => expect(available().getByText("ZZZ Saved")).toBeInTheDocument());

      await expand(available(), 0);
      await userEvent.click(available().getByTestId("duplicate-builtin-btn"));

      expect(mockDuplicateTemplateToLibrary).toHaveBeenCalledWith(builtin, [saved]);
    });

    it("disables Duplicate outside Electron but still shows the types", async () => {
      isElectronValue = false;
      renderPage();

      expect(available().getAllByTestId("template-row").length).toBeGreaterThan(0);
      await expand(available(), 0);
      const duplicate = available().getByTestId("duplicate-builtin-btn");
      expect(duplicate).toBeDisabled();
      expect(duplicate).toHaveAttribute("title", "Available in the desktop app");
    });
  });

  describe("saved types", () => {
    it("offers Delete rather than Duplicate", async () => {
      mockLoadSavedTemplates.mockResolvedValue([new N2Template("s1", "AAA Saved", "explicit")]);
      renderPage();
      await waitFor(() => expect(available().getByText("AAA Saved")).toBeInTheDocument());

      await expand(available(), 0);

      expect(available().getByTestId("delete-saved-type-btn")).toBeInTheDocument();
      expect(available().queryByTestId("duplicate-builtin-btn")).toBeNull();
    });

    it("confirms before removing one from the library", async () => {
      mockLoadSavedTemplates.mockResolvedValue([new N2Template("s1", "AAA Saved", "explicit")]);
      renderPage();
      await waitFor(() => expect(available().getByText("AAA Saved")).toBeInTheDocument());

      await expand(available(), 0);
      await userEvent.click(available().getByTestId("delete-saved-type-btn"));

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
      await expand(diagram(), 0);

      await waitFor(() =>
        expect(diagram().getByTestId("save-type-btn")).toHaveTextContent("Saved"),
      );
    });
  });
});
