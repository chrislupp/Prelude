import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import TypeEditor from "./TypeEditor";
import { N2Data, N2Template, N2Element } from "mdo-n2";
import { BUILTIN_ELEMENT_TEMPLATES } from "../utils/builtinTemplates";

// Mock the DiagramContext
const mockAddTemplate = vi.fn();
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

const diagramSection = () => within(screen.getByTestId("diagram-types-section"));
const builtinSection = () => within(screen.getByTestId("builtin-types-section"));

describe("TypeEditor", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockN2Data = null;
    isElectronValue = true;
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

  it("renders template cards", () => {
    mockN2Data = new N2Data();
    const tmpl = new N2Template("t1", "Aero Solver", "solver");
    tmpl.inputs = ["velocity"];
    tmpl.outputs = ["drag"];
    mockN2Data.templates = [tmpl];

    renderPage();

    expect(screen.queryByTestId("empty-state")).not.toBeInTheDocument();
    expect(diagramSection().getByTestId("template-card")).toBeInTheDocument();
    expect(diagramSection().getByTestId("template-card-name")).toHaveTextContent("Aero Solver");
    expect(diagramSection().getByTestId("template-card-type")).toHaveTextContent("Solver");
    expect(screen.getByText("velocity")).toBeInTheDocument();
    expect(screen.getByText("drag")).toBeInTheDocument();
  });

  it("shows instance count", () => {
    mockN2Data = new N2Data();
    const tmpl = new N2Template("t1", "Aero Solver", "solver");
    mockN2Data.templates = [tmpl];
    const el = new N2Element("Instance 1", "inst1", "solver");
    el.templateId = "t1";
    mockN2Data.disciplines = [el];

    renderPage();

    expect(diagramSection().getByTestId("template-card-instances")).toHaveTextContent("1 instance");
  });

  it("opens add modal when Add Type is clicked", async () => {
    mockN2Data = new N2Data();
    renderPage();

    await userEvent.click(screen.getByTestId("add-type-btn"));
    expect(screen.getByTestId("template-modal-backdrop")).toBeInTheDocument();
  });

  it("opens edit modal when Edit is clicked", async () => {
    mockN2Data = new N2Data();
    const tmpl = new N2Template("t1", "Solver", "solver");
    mockN2Data.templates = [tmpl];

    renderPage();

    await userEvent.click(screen.getByTestId("edit-type-btn"));
    expect(screen.getByText("Edit Type")).toBeInTheDocument();
  });

  it("deletes template directly when no instances", async () => {
    mockN2Data = new N2Data();
    const tmpl = new N2Template("t1", "Solver", "solver");
    mockN2Data.templates = [tmpl];

    renderPage();

    await userEvent.click(screen.getByTestId("delete-type-btn"));
    expect(mockRemoveTemplate).toHaveBeenCalledWith("t1");
  });

  it("shows confirmation dialog when deleting template with instances", async () => {
    mockN2Data = new N2Data();
    const tmpl = new N2Template("t1", "Solver", "solver");
    mockN2Data.templates = [tmpl];
    const el = new N2Element("Instance", "inst", "solver");
    el.templateId = "t1";
    mockN2Data.disciplines = [el];

    renderPage();

    await userEvent.click(screen.getByTestId("delete-type-btn"));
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

  describe("built-in types", () => {
    const builtin = BUILTIN_ELEMENT_TEMPLATES[0]!;

    it("renders the shipped types even with no diagram loaded", () => {
      renderPage();

      const cards = builtinSection().getAllByTestId("template-card");
      expect(cards).toHaveLength(BUILTIN_ELEMENT_TEMPLATES.length);
      expect(builtinSection().getByText(builtin.name)).toBeInTheDocument();
    });

    it("marks them read-only", () => {
      renderPage();
      expect(builtinSection().getAllByTestId("template-card-badge")[0]).toHaveTextContent(/Read-only/);
    });

    it("offers no edit, delete, or save actions", () => {
      renderPage();
      expect(builtinSection().queryByTestId("edit-type-btn")).toBeNull();
      expect(builtinSection().queryByTestId("delete-type-btn")).toBeNull();
      expect(builtinSection().queryByTestId("save-type-btn")).toBeNull();
    });

    it("adds a copy to the diagram with mutable arrays", async () => {
      mockN2Data = new N2Data();
      renderPage();

      await userEvent.click(builtinSection().getAllByTestId("add-to-diagram-btn")[0]!);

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

      await userEvent.click(builtinSection().getAllByTestId("add-to-diagram-btn")[0]!);

      expect(mockAddTemplate).toHaveBeenCalledWith(
        `${builtin.name} (2)`,
        builtin.type,
        expect.anything(),
        expect.anything(),
      );
    });

    it("duplicates into the user library and refreshes the saved list", async () => {
      renderPage();
      expect(mockLoadSavedTemplates).toHaveBeenCalledTimes(1);

      await userEvent.click(builtinSection().getAllByTestId("duplicate-builtin-btn")[0]!);

      expect(mockDuplicateTemplateToLibrary).toHaveBeenCalledWith(builtin, []);
      expect(mockLoadSavedTemplates).toHaveBeenCalledTimes(2);
    });

    it("passes the current saved list so duplicates do not collide", async () => {
      const saved = new N2Template("generic_explicit", builtin.name, builtin.type);
      mockLoadSavedTemplates.mockResolvedValue([saved]);

      renderPage();
      await screen.findByTestId("saved-types-section");

      await userEvent.click(builtinSection().getAllByTestId("duplicate-builtin-btn")[0]!);

      expect(mockDuplicateTemplateToLibrary).toHaveBeenCalledWith(builtin, [saved]);
    });

    it("disables Duplicate outside Electron but still shows the types", () => {
      isElectronValue = false;
      renderPage();

      expect(builtinSection().getAllByTestId("template-card").length).toBeGreaterThan(0);
      const duplicate = builtinSection().getAllByTestId("duplicate-builtin-btn")[0]!;
      expect(duplicate).toBeDisabled();
      expect(duplicate).toHaveAttribute("title", "Available in the desktop app");
    });
  });
});
