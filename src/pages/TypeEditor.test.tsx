import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import TypeEditor from "./TypeEditor";
import { N2Data, N2Template, N2Element } from "mdo-n2";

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

function renderPage() {
  return render(
    <MemoryRouter>
      <TypeEditor />
    </MemoryRouter>,
  );
}

describe("TypeEditor", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockN2Data = null;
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
    expect(screen.getByTestId("template-card")).toBeInTheDocument();
    expect(screen.getByTestId("template-card-name")).toHaveTextContent("Aero Solver");
    expect(screen.getByTestId("template-card-type")).toHaveTextContent("Solver");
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

    expect(screen.getByTestId("template-card-instances")).toHaveTextContent("1 instance");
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
});
