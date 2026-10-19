// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within, waitFor, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route } from "react-router";
import LibraryEditor from "./LibraryEditor";
import { N2Template } from "mdo-n2";
import { BUILTIN_ELEMENT_TEMPLATES } from "../utils/builtinTemplates";

// The library is filesystem-backed; stub it so tests drive only the UI.
let saved: N2Template[] = [];
const mockLoadSavedTemplates = vi.fn(async (): Promise<N2Template[]> => saved);
const mockUpdateSavedTemplate = vi.fn(async (_template: N2Template) => {});
const mockCreateSavedTemplate = vi.fn(
  async (values: { name: string; type: string; inputs: string[]; outputs: string[] }) => {
    const t = new N2Template("new_id", values.name, values.type);
    t.inputs = [...values.inputs];
    t.outputs = [...values.outputs];
    return t;
  },
);
const mockDeleteSavedTemplate = vi.fn(async () => {});
const mockDuplicateTemplateToLibrary = vi.fn(async (): Promise<N2Template | null> => null);

vi.mock("../utils/savedTemplates", () => ({
  loadSavedTemplates: () => mockLoadSavedTemplates(),
  updateSavedTemplate: (...a: unknown[]) => mockUpdateSavedTemplate(...(a as [N2Template])),
  createSavedTemplate: (...a: unknown[]) => mockCreateSavedTemplate(...(a as [never])),
  deleteSavedTemplate: (...a: unknown[]) => mockDeleteSavedTemplate(...(a as [])),
  duplicateTemplateToLibrary: (...a: unknown[]) => mockDuplicateTemplateToLibrary(...(a as [])),
}));

let hasFileStorageValue = true;
vi.mock("../utils/desktop", () => ({ hasFileStorage: () => hasFileStorageValue }));

function renderPage() {
  return render(
    <MemoryRouter initialEntries={["/library"]}>
      <Routes>
        <Route path="/library" element={<LibraryEditor />} />
        <Route path="/" element={<p>home screen</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

const list = () => within(screen.getByTestId("library-list"));
const pane = () => within(screen.getByTestId("editor-pane"));

const makeSaved = (id = "aero", name = "Aero") => {
  const t = new N2Template(id, name, "explicit");
  t.inputs = ["alpha"];
  t.outputs = ["CL"];
  return t;
};

/** Clicks the card whose name matches, then waits for the pane to catch up. */
const selectCard = async (name: string) => {
  const card = list()
    .getAllByTestId("template-card")
    .find((c) => within(c).queryByText(name))!;
  await userEvent.click(within(card).getByTestId("template-card-open"));
};

describe("LibraryEditor", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    saved = [];
    hasFileStorageValue = true;
  });

  it("lists saved types and built-ins together", async () => {
    saved = [makeSaved("aaa", "AAA Saved")];
    renderPage();
    await waitFor(() => expect(list().getByText("AAA Saved")).toBeInTheDocument());

    expect(list().getAllByTestId("template-card")).toHaveLength(
      BUILTIN_ELEMENT_TEMPLATES.length + 1,
    );
    expect(list().getAllByTestId("template-card-badge")).toHaveLength(
      BUILTIN_ELEMENT_TEMPLATES.length,
    );
  });

  it("starts with an empty pane and no diagram in sight", () => {
    renderPage();
    expect(screen.getByTestId("library-empty-pane")).toBeInTheDocument();
    expect(screen.queryByText("In This Diagram")).toBeNull();
  });

  it("counts the list but not the editor, which has nothing to count", async () => {
    saved = [makeSaved()];
    renderPage();
    await waitFor(() => expect(list().getByText("Aero")).toBeInTheDocument());

    expect(screen.getByTestId("library-header")).toHaveTextContent(
      String(BUILTIN_ELEMENT_TEMPLATES.length + 1),
    );
    expect(screen.getByTestId("editor-header")).toHaveTextContent(/^Editor$/);

    await selectCard("Aero");
    // The header also holds the narrow layout's way back; the heading is what is titled
    expect(within(screen.getByTestId("editor-header")).getByRole("heading")).toHaveTextContent(/^Editing$/);
    expect(screen.getByTestId("editor-header").textContent).not.toMatch(/\d/);
  });

  it("goes back from the editor to the list, which a narrow screen shows one at a time", async () => {
    saved = [makeSaved()];
    renderPage();
    await waitFor(() => expect(list().getByText("Aero")).toBeInTheDocument());
    expect(screen.queryByTestId("library-back-btn")).toBeNull();
    expect(screen.getByTestId("library-list")).not.toHaveClass("max-md:hidden");
    expect(screen.getByTestId("editor-pane")).toHaveClass("max-md:hidden");

    await selectCard("Aero");
    expect(screen.getByTestId("library-list")).toHaveClass("max-md:hidden");
    expect(screen.getByTestId("editor-pane")).not.toHaveClass("max-md:hidden");

    await userEvent.click(screen.getByTestId("library-back-btn"));
    expect(screen.getByTestId("library-list")).not.toHaveClass("max-md:hidden");
    expect(within(screen.getByTestId("editor-header")).getByRole("heading")).toHaveTextContent(/^Editor$/);
  });

  it("goes back to Home", async () => {
    renderPage();
    await userEvent.click(screen.getByRole("button", { name: "Back to Home" }));
    expect(screen.getByText("home screen")).toBeInTheDocument();
  });

  describe("editing a saved type", () => {
    beforeEach(() => {
      saved = [makeSaved()];
    });

    it("loads the type into the form when its card is selected", async () => {
      renderPage();
      await waitFor(() => expect(list().getByText("Aero")).toBeInTheDocument());

      await selectCard("Aero");

      expect(screen.getByTestId("edit-pane")).toBeInTheDocument();
      expect(screen.getByTestId("template-name-input")).toHaveValue("Aero");
      expect(pane().getByText("alpha")).toBeInTheDocument();
      expect(pane().getByText("CL")).toBeInTheDocument();
    });

    it("marks the card as selected", async () => {
      renderPage();
      await waitFor(() => expect(list().getByText("Aero")).toBeInTheDocument());
      await selectCard("Aero");

      const card = list()
        .getAllByTestId("template-card")
        .find((c) => within(c).queryByText("Aero"))!;
      expect(card).toHaveAttribute("data-selected", "true");
    });

    it("only enables Save once something changes", async () => {
      renderPage();
      await waitFor(() => expect(list().getByText("Aero")).toBeInTheDocument());
      await selectCard("Aero");

      expect(screen.getByTestId("save-library-type-btn")).toBeDisabled();
      expect(screen.queryByTestId("unsaved-indicator")).toBeNull();

      await userEvent.type(screen.getByTestId("template-name-input"), "dynamics");

      expect(screen.getByTestId("save-library-type-btn")).toBeEnabled();
      expect(screen.getByTestId("unsaved-indicator")).toBeInTheDocument();
    });

    it("writes the edit through the id, so a rename stays one entry", async () => {
      renderPage();
      await waitFor(() => expect(list().getByText("Aero")).toBeInTheDocument());
      await selectCard("Aero");

      await userEvent.clear(screen.getByTestId("template-name-input"));
      await userEvent.type(screen.getByTestId("template-name-input"), "Aerodynamics");
      await userEvent.click(screen.getByTestId("save-library-type-btn"));

      expect(mockUpdateSavedTemplate).toHaveBeenCalledOnce();
      const written = mockUpdateSavedTemplate.mock.calls[0]![0];
      expect(written.id).toBe("aero");
      expect(written.name).toBe("Aerodynamics");
      // The list is reloaded so the card reflects the new name.
      expect(mockLoadSavedTemplates).toHaveBeenCalledTimes(2);
    });

    it("clears the unsaved marker after saving", async () => {
      renderPage();
      await waitFor(() => expect(list().getByText("Aero")).toBeInTheDocument());
      await selectCard("Aero");
      await userEvent.type(screen.getByTestId("template-name-input"), "!");
      expect(screen.getByTestId("unsaved-indicator")).toBeInTheDocument();

      await userEvent.click(screen.getByTestId("save-library-type-btn"));

      await waitFor(() => expect(screen.queryByTestId("unsaved-indicator")).toBeNull());
    });

    it("reverts back to the stored values", async () => {
      renderPage();
      await waitFor(() => expect(list().getByText("Aero")).toBeInTheDocument());
      await selectCard("Aero");

      await userEvent.type(screen.getByTestId("template-name-input"), "xyz");
      await userEvent.click(screen.getByTestId("revert-library-type-btn"));

      expect(screen.getByTestId("template-name-input")).toHaveValue("Aero");
      expect(screen.getByTestId("save-library-type-btn")).toBeDisabled();
      expect(mockUpdateSavedTemplate).not.toHaveBeenCalled();
    });

    it("refuses a name another saved type already uses", async () => {
      saved = [makeSaved("aero", "Aero"), makeSaved("mass", "Mass")];
      renderPage();
      await waitFor(() => expect(list().getByText("Mass")).toBeInTheDocument());
      await selectCard("Aero");

      await userEvent.clear(screen.getByTestId("template-name-input"));
      await userEvent.type(screen.getByTestId("template-name-input"), "Mass");

      expect(screen.getByTestId("duplicate-name-error")).toBeInTheDocument();
      expect(screen.getByTestId("save-library-type-btn")).toBeDisabled();
    });

    it("does not call its own name a duplicate", async () => {
      renderPage();
      await waitFor(() => expect(list().getByText("Aero")).toBeInTheDocument());
      await selectCard("Aero");

      await userEvent.type(screen.getByTestId("template-input-text"), "mach");
      await userEvent.click(screen.getByTestId("template-add-input-btn"));

      expect(screen.queryByTestId("duplicate-name-error")).toBeNull();
      expect(screen.getByTestId("save-library-type-btn")).toBeEnabled();
    });

    it("confirms before deleting", async () => {
      renderPage();
      await waitFor(() => expect(list().getByText("Aero")).toBeInTheDocument());
      await selectCard("Aero");

      await userEvent.click(screen.getByTestId("delete-library-type-btn"));
      expect(mockDeleteSavedTemplate).not.toHaveBeenCalled();

      await userEvent.click(screen.getByTestId("confirm-delete-library-btn"));
      expect(mockDeleteSavedTemplate).toHaveBeenCalledWith("aero");
      await waitFor(() => expect(screen.getByTestId("library-empty-pane")).toBeInTheDocument());
    });
  });

  describe("unsaved changes", () => {
    beforeEach(() => {
      saved = [makeSaved("aero", "Aero"), makeSaved("mass", "Mass")];
    });

    it("asks before switching to another type", async () => {
      renderPage();
      await waitFor(() => expect(list().getByText("Mass")).toBeInTheDocument());
      await selectCard("Aero");
      await userEvent.type(screen.getByTestId("template-name-input"), "!");

      await selectCard("Mass");

      // Still on the edited type until the question is answered.
      expect(screen.getByTestId("discard-changes-backdrop")).toBeInTheDocument();
      expect(screen.getByTestId("template-name-input")).toHaveValue("Aero!");

      await userEvent.click(screen.getByTestId("confirm-discard-btn"));
      expect(screen.getByTestId("template-name-input")).toHaveValue("Mass");
    });

    it("keeps the edits when the switch is cancelled", async () => {
      renderPage();
      await waitFor(() => expect(list().getByText("Mass")).toBeInTheDocument());
      await selectCard("Aero");
      await userEvent.type(screen.getByTestId("template-name-input"), "!");

      await selectCard("Mass");
      await userEvent.click(screen.getByText("Cancel"));

      expect(screen.getByTestId("template-name-input")).toHaveValue("Aero!");
      expect(screen.getByTestId("unsaved-indicator")).toBeInTheDocument();
    });

    it("asks before leaving for Home", async () => {
      renderPage();
      await waitFor(() => expect(list().getByText("Aero")).toBeInTheDocument());
      await selectCard("Aero");
      await userEvent.type(screen.getByTestId("template-name-input"), "!");

      await userEvent.click(screen.getByRole("button", { name: "Back to Home" }));
      expect(screen.getByTestId("discard-changes-backdrop")).toBeInTheDocument();
      expect(screen.queryByText("home screen")).toBeNull();

      await userEvent.click(screen.getByTestId("confirm-discard-btn"));
      expect(screen.getByText("home screen")).toBeInTheDocument();
    });
  });

  describe("creating a type", () => {
    it("opens a blank form and writes a new entry", async () => {
      renderPage();
      await userEvent.click(screen.getByTestId("new-library-type-btn"));

      expect(screen.getByTestId("template-name-input")).toHaveValue("");
      expect(screen.getByTestId("save-library-type-btn")).toHaveTextContent("Create");
      // A nameless draft cannot be created.
      expect(screen.getByTestId("save-library-type-btn")).toBeDisabled();

      await userEvent.type(screen.getByTestId("template-name-input"), "Brand New");
      await userEvent.click(screen.getByTestId("save-library-type-btn"));

      expect(mockCreateSavedTemplate).toHaveBeenCalledOnce();
      expect(mockCreateSavedTemplate.mock.calls[0]![0]).toMatchObject({ name: "Brand New" });
    });

    it("offers no Delete for a draft that was never written", async () => {
      renderPage();
      await userEvent.click(screen.getByTestId("new-library-type-btn"));
      expect(screen.queryByTestId("delete-library-type-btn")).toBeNull();
    });

    it("opens the blank form on N", () => {
      renderPage();
      fireEvent.keyDown(document, { key: "n" });
      expect(screen.getByTestId("template-name-input")).toHaveValue("");
    });

    // ⌘N belongs to Home's New Diagram. Arriving here with the key still down
    // must not also open a draft type.
    it("leaves the action chord alone", () => {
      renderPage();
      fireEvent.keyDown(document, { key: "n", metaKey: true });
      fireEvent.keyDown(document, { key: "n", ctrlKey: true });
      expect(screen.queryByTestId("template-name-input")).toBeNull();
    });
  });

  describe("built-in types", () => {
    const builtin = BUILTIN_ELEMENT_TEMPLATES[0]!;

    it("shows them read-only rather than in the form", async () => {
      renderPage();
      await selectCard(builtin.name);

      expect(screen.getByTestId("builtin-pane")).toBeInTheDocument();
      expect(screen.queryByTestId("edit-pane")).toBeNull();
      expect(screen.queryByTestId("template-name-input")).toBeNull();
      expect(screen.queryByTestId("delete-library-type-btn")).toBeNull();
    });

    it("duplicates into the library and selects the editable copy", async () => {
      const copy = new N2Template("copy_id", `${builtin.name} (2)`, builtin.type);
      // The real helper writes the copy, so the next load must return it —
      // otherwise the pane rightly refuses to select an entry that isn't there.
      mockDuplicateTemplateToLibrary.mockImplementation(async () => {
        saved = [copy];
        return copy;
      });
      renderPage();
      await selectCard(builtin.name);

      await userEvent.click(screen.getByTestId("duplicate-builtin-btn"));

      expect(mockDuplicateTemplateToLibrary).toHaveBeenCalled();
      await waitFor(() => expect(screen.getByTestId("edit-pane")).toBeInTheDocument());
      expect(screen.getByTestId("template-name-input")).toHaveValue(`${builtin.name} (2)`);
    });
  });

  describe("outside Electron", () => {
    beforeEach(() => {
      hasFileStorageValue = false;
    });

    it("disables creating and duplicating, and says why", async () => {
      renderPage();

      const create = screen.getByTestId("new-library-type-btn");
      expect(create).toBeDisabled();
      expect(create).toHaveAttribute("title", "Available in the desktop app");

      await selectCard(BUILTIN_ELEMENT_TEMPLATES[0]!.name);
      const duplicate = screen.getByTestId("duplicate-builtin-btn");
      expect(duplicate).toBeDisabled();
      expect(duplicate).toHaveAttribute("title", "Available in the desktop app");
    });

    it("still lets you browse the built-ins", () => {
      renderPage();
      expect(list().getAllByTestId("template-card")).toHaveLength(
        BUILTIN_ELEMENT_TEMPLATES.length,
      );
    });
  });

  describe("filtering", () => {
    it("narrows the list by element type", async () => {
      renderPage();
      await userEvent.click(screen.getByTestId("type-tab-driver"));

      const types = list()
        .getAllByTestId("template-card-type")
        .map((n) => n.textContent);
      expect(types.length).toBeGreaterThan(0);
      expect(new Set(types)).toEqual(new Set(["Driver"]));
    });

    it("narrows the list by name and can clear itself", async () => {
      renderPage();
      await userEvent.type(screen.getByTestId("type-search"), "zzzz");

      expect(list().queryByTestId("template-card")).toBeNull();
      await userEvent.click(screen.getByText("Clear filters"));
      expect(list().getAllByTestId("template-card").length).toBeGreaterThan(0);
    });
  });
});
