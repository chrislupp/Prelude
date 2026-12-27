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
import { act, render, screen, within, waitFor, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NavigationProvider, useNavigation } from "../context/NavigationContext";
import type { NavigationService } from "../application/navigation";
import { MemoryRouter, Routes, Route } from "react-router";
import LibraryEditor from "./LibraryEditor";
import { N2Template } from "mdo-n2";
import { setTemplateMetadata, templateMetadata } from "../utils/templateMetadata";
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
  saveTemplate: vi.fn(),
  loadSavedTemplates: () => mockLoadSavedTemplates(),
  updateSavedTemplate: (...a: unknown[]) => mockUpdateSavedTemplate(...(a as [N2Template])),
  createSavedTemplate: (...a: unknown[]) => mockCreateSavedTemplate(...(a as [never])),
  deleteSavedTemplate: (...a: unknown[]) => mockDeleteSavedTemplate(...(a as [])),
  duplicateTemplateToLibrary: (...a: unknown[]) => mockDuplicateTemplateToLibrary(...(a as [])),
}));

let hasFileStorageValue = true;
vi.mock("../utils/desktop", () => ({ hasFileStorage: () => hasFileStorageValue, canMountTypes: () => false }));

// The This Diagram tab reads the open diagram; these tests open it on none.
vi.mock("../context/DiagramContext", () => ({
  useDiagram: () => ({ n2Data: null, addTemplate: vi.fn(), updateTemplate: vi.fn(), removeTemplate: vi.fn() }),
}));

let navigation: NavigationService;
function NavigationProbe() {
  navigation = useNavigation();
  return null;
}

/** The Library as the diagram's toolbar opens it: on the This Diagram tab. */
const FROM_DIAGRAM = { pathname: "/library", state: { from: "/diagram" } };

function renderPage(entry: string | typeof FROM_DIAGRAM = "/library") {
  return render(
    <MemoryRouter initialEntries={[entry]}><NavigationProvider>
      <NavigationProbe />
      <Routes>
        <Route path="/library" element={<LibraryEditor />} />
        <Route path="/" element={<p>home screen</p>} />
        <Route path="/diagram" element={<p>diagram screen</p>} />
      </Routes>
    </NavigationProvider></MemoryRouter>,
  );
}

const explicitBuiltins = BUILTIN_ELEMENT_TEMPLATES.filter(t => t.type === "explicit");
const list = () => within(screen.getByTestId("library-list"));
const pane = () => within(screen.getByTestId("editor-pane"));

const chooseMode = (name: "Simple" | "Advanced") => userEvent.click(pane().getByRole("button", { name }));

const makeSaved = (id = "aero", name = "Aero") => {
  const t = new N2Template(id, name, "explicit");
  t.inputs = ["alpha"];
  t.outputs = ["CL"];
  return t;
};

/** Clicks the row whose name matches, then waits for the pane to catch up. */
const selectRow = async (name: string) => {
  const row = list()
    .getAllByTestId("type-row")
    .find((c) => within(c).queryByText(name))!;
  await userEvent.click(within(row).getByTestId("type-row-open"));
};

/** Waits for the catalog to list the row, then opens it. */
const openRow = async (name: string) => {
  await waitFor(() => expect(list().getByText(name)).toBeInTheDocument());
  await selectRow(name);
};

describe("LibraryEditor", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    saved = [];
    hasFileStorageValue = true;
    // The grouping choice is remembered; no test may inherit another's.
    localStorage.clear();
  });

  it("lists saved types and built-ins together", async () => {
    saved = [makeSaved("aaa", "AAA Saved")];
    renderPage();
    await waitFor(() => expect(list().getByText("AAA Saved")).toBeInTheDocument());

    expect(list().getAllByTestId("type-row")).toHaveLength(
      BUILTIN_ELEMENT_TEMPLATES.length + 1,
    );
    expect(list().getAllByTestId("type-row-lock")).toHaveLength(
      BUILTIN_ELEMENT_TEMPLATES.length,
    );
  });

  it("starts with an empty pane and no diagram in sight", () => {
    renderPage();
    expect(screen.getByTestId("library-empty-pane")).toBeInTheDocument();
    expect(screen.queryByText("In This Diagram")).toBeNull();
  });

  it("counts each kind on its tab, under the name filter in force", async () => {
    saved = [makeSaved()];
    renderPage();
    await waitFor(() => expect(list().getByText("Aero")).toBeInTheDocument());

    expect(screen.getByTestId("type-count-all")).toHaveTextContent(
      String(BUILTIN_ELEMENT_TEMPLATES.length + 1),
    );
    expect(screen.getByTestId("type-count-explicit")).toHaveTextContent(String(1 + explicitBuiltins.length));

    await userEvent.type(screen.getByTestId("type-search"), "aer");
    expect(screen.getByTestId("type-count-all")).toHaveTextContent("1");
    expect(screen.getByTestId("type-count-driver")).toHaveTextContent("0");
  });

  it("shows a type's ports in the row, by name", async () => {
    saved = [makeSaved()];
    renderPage();
    await waitFor(() => expect(list().getByText("Aero")).toBeInTheDocument());

    const row = list()
      .getAllByTestId("type-row")
      .find((c) => within(c).queryByText("Aero"))!;
    expect(within(row).getByTestId("type-row-inputs")).toHaveTextContent("alpha");
    expect(within(row).getByTestId("type-row-outputs")).toHaveTextContent("CL");
  });

  it("names the open type over the form", async () => {
    saved = [makeSaved()];
    renderPage();
    await waitFor(() => expect(list().getByText("Aero")).toBeInTheDocument());

    await selectRow("Aero");
    expect(pane().getByTestId("inspector-title")).toHaveTextContent("Aero");

    // The heading is the stored name; it does not follow the field as it is typed.
    await userEvent.type(screen.getByTestId("template-name-input"), "dynamics");
    expect(pane().getByTestId("inspector-title")).toHaveTextContent(/^Aero$/);
  });

  it("goes back to Home", async () => {
    renderPage();
    await userEvent.click(screen.getByText("Back to Home"));
    expect(screen.getByText("home screen")).toBeInTheDocument();
  });

  describe("editing a saved type", () => {
    beforeEach(() => {
      saved = [makeSaved()];
    });

    it("moves an existing input into a rule and saves it with the library type", async () => {
      renderPage();
      await waitFor(() => expect(list().getByText("Aero")).toBeInTheDocument());
      await selectRow("Aero");
      await chooseMode("Advanced");
      const click = (name: string) => fireEvent.click(pane().getByRole("button", { name }));
      click("Add option");
      expect(pane().getByRole("button", { name: "Simple" })).toBeDisabled();
      fireEvent.change(pane().getByLabelText("Option name"), { target: { value: "use_alpha" } });
      fireEvent.click(pane().getByTitle("Set a condition, shape or repeat count for alpha"));
      click("Add condition");
      fireEvent.change(pane().getByLabelText("Value"), {target: {value:"true"}});
      fireEvent.click(screen.getByTestId("save-library-type-btn"));
      await waitFor(() => expect(mockUpdateSavedTemplate).toHaveBeenCalled());
      const type = mockUpdateSavedTemplate.mock.lastCall![0];
      expect(type.inputs).not.toContain("alpha");
      expect(templateMetadata(type).configuration?.variables[0]).toMatchObject({
        name:"alpha", side:"input", when:{match:"all", rules:[{option:"use_alpha",op:"=",value:"true"}]},
      });
    });

    it("loads the type into the form when its row is selected", async () => {
      renderPage();
      await waitFor(() => expect(list().getByText("Aero")).toBeInTheDocument());

      await selectRow("Aero");

      expect(screen.getByTestId("edit-pane")).toBeInTheDocument();
      expect(pane().getByRole("button", { name: "Simple", pressed: true })).toBeEnabled();
      expect(screen.getByTestId("template-name-input")).toHaveValue("Aero");
      expect(pane().getByText("alpha")).toBeInTheDocument();
      expect(pane().getByText("CL")).toBeInTheDocument();
    });

    it("marks the row as selected", async () => {
      renderPage();
      await waitFor(() => expect(list().getByText("Aero")).toBeInTheDocument());
      await selectRow("Aero");

      const row = list()
        .getAllByTestId("type-row")
        .find((c) => within(c).queryByText("Aero"))!;
      expect(row).toHaveAttribute("data-selected", "true");
      expect(row).toHaveAttribute("aria-selected", "true");
    });

    it("only enables Save once something changes", async () => {
      renderPage();
      await waitFor(() => expect(list().getByText("Aero")).toBeInTheDocument());
      await selectRow("Aero");

      expect(screen.getByTestId("save-library-type-btn")).toBeDisabled();
      expect(screen.queryByTestId("unsaved-indicator")).toBeNull();

      await userEvent.type(screen.getByTestId("template-name-input"), "dynamics");

      expect(screen.getByTestId("save-library-type-btn")).toBeEnabled();
      expect(screen.getByTestId("unsaved-indicator")).toBeInTheDocument();
    });

    it("writes the edit through the id, so a rename stays one entry", async () => {
      renderPage();
      await waitFor(() => expect(list().getByText("Aero")).toBeInTheDocument());
      await selectRow("Aero");

      await userEvent.clear(screen.getByTestId("template-name-input"));
      await userEvent.type(screen.getByTestId("template-name-input"), "Aerodynamics");
      const loads = mockLoadSavedTemplates.mock.calls.length;
      await userEvent.click(screen.getByTestId("save-library-type-btn"));

      await waitFor(() => expect(mockUpdateSavedTemplate).toHaveBeenCalledOnce());
      const written = mockUpdateSavedTemplate.mock.calls[0]![0];
      expect(written.id).toBe("aero");
      expect(written.name).toBe("Aerodynamics");
      // The list is reloaded so the row reflects the new name. The write queue
      // also reads the library fresh before it writes.
      await waitFor(() => expect(mockLoadSavedTemplates.mock.calls.length).toBeGreaterThan(loads));
    });

    it("writes the authors and license typed for a saved type", async () => {
      renderPage();
      await waitFor(() => expect(list().getByText("Aero")).toBeInTheDocument());
      await selectRow("Aero");
      await chooseMode("Advanced");
      await userEvent.type(screen.getByTestId("template-author-text"), "Ada Lovelace{Enter}");
      await userEvent.type(screen.getByTestId("template-author-text"), "Alan Turing{Enter}");
      expect(screen.getAllByTestId("template-author-row").map((r) => r.textContent)).toEqual(["Ada Lovelace", "Alan Turing"]);
      await userEvent.type(screen.getByLabelText("License"), " MIT ");
      expect(screen.getByTestId("unsaved-indicator")).toBeInTheDocument();
      await userEvent.click(screen.getByTestId("save-library-type-btn"));

      const written = mockUpdateSavedTemplate.mock.calls[0]![0];
      expect(templateMetadata(written)).toEqual({ origin: "", authors: ["Ada Lovelace", "Alan Turing"], license: "MIT", versions: [], defaultVersion: "" });
    });

    it("removes an author from its own row", async () => {
      const aero = makeSaved("aero", "Aero");
      setTemplateMetadata(aero, { authors: ["Ada Lovelace", "Alan Turing"] });
      saved = [aero];
      renderPage();
      await waitFor(() => expect(list().getByText("Aero")).toBeInTheDocument());
      await selectRow("Aero");
      await userEvent.click(screen.getByRole("button", { name: "Remove author Ada Lovelace" }));
      await userEvent.click(screen.getByTestId("save-library-type-btn"));

      expect(templateMetadata(mockUpdateSavedTemplate.mock.calls[0]![0]).authors).toEqual(["Alan Turing"]);
    });

    it("writes the versions and the default version chosen for a saved type", async () => {
      renderPage();
      await waitFor(() => expect(list().getByText("Aero")).toBeInTheDocument());
      await selectRow("Aero");
      await chooseMode("Advanced");
      // No versions, so no default to choose.
      expect(screen.queryByLabelText("Default version")).toBeNull();

      for (const v of ["1.0", "1.1", "2.0"]) {
        await userEvent.type(screen.getByTestId("template-version-text"), `${v}{Enter}`);
      }
      const select = screen.getByLabelText("Default version");
      expect([...select.querySelectorAll("option")].map((o) => o.textContent)).toEqual(["Latest (2.0)", "1.0", "1.1", "2.0"]);
      await userEvent.selectOptions(select, "1.1");
      await userEvent.click(screen.getByTestId("save-library-type-btn"));

      expect(templateMetadata(mockUpdateSavedTemplate.mock.calls[0]![0])).toMatchObject({
        versions: ["1.0", "1.1", "2.0"],
        defaultVersion: "1.1",
      });
    });

    it("branches independent interfaces and keeps editing separate from the default", async () => {
      saved = [makeSaved()];
      renderPage();
      await openRow("Aero");
      await chooseMode("Advanced");
      const add = async (list: string, name: string) =>
        userEvent.type(pane().getByTestId("template-" + list + "-text"), name + "{Enter}");
      await add("version", "1");
      await add("input", "mach");
      await add("version", "2");
      expect(pane().getByLabelText("Edit version")).toHaveValue("2");
      await userEvent.click(pane().getByRole("button", { name: "Remove input mach" }));
      await add("output", "drag");
      await userEvent.click(pane().getByText("Add option"));
      fireEvent.change(pane().getByLabelText("Option name"), { target: { value: "fast" } });
      await userEvent.selectOptions(pane().getByLabelText("Default version"), "1");
      expect(pane().getByLabelText("Edit version")).toHaveValue("2");
      await userEvent.selectOptions(pane().getByLabelText("Edit version"), "1");
      expect(pane().getByText("mach")).toBeVisible();
      expect(pane().queryByLabelText("Option name")).toBeNull();
      expect(pane().queryByText("drag")).toBeNull();
      await userEvent.click(screen.getByTestId("save-library-type-btn"));
      const written = mockUpdateSavedTemplate.mock.calls[0]![0];
      expect(written.inputs).toEqual(["alpha", "mach"]);
      expect(templateMetadata(written).versionDefinitions).toMatchObject({
        "1": { inputs: ["alpha", "mach"], outputs: ["CL"] },
        "2": { inputs: ["alpha"], outputs: ["CL", "drag"], configuration: { options: [{ name: "fast" }] } },
      });
    });

    it("puts the type back on its latest when the default version is removed", async () => {
      const aero = makeSaved("aero", "Aero");
      setTemplateMetadata(aero, { versions: ["1.0", "2.0"], defaultVersion: "1.0" });
      saved = [aero];
      renderPage();
      await waitFor(() => expect(list().getByText("Aero")).toBeInTheDocument());
      await selectRow("Aero");
      expect(screen.getByLabelText("Default version")).toHaveValue("1.0");

      await userEvent.click(screen.getByRole("button", { name: "Remove version 1.0" }));
      expect(screen.getByLabelText("Default version")).toHaveValue("");
      expect(screen.getByRole("option", { name: "Latest (2.0)" })).toBeInTheDocument();
    });

    it("writes the origin typed for a saved type", async () => {
      renderPage();
      await waitFor(() => expect(list().getByText("Aero")).toBeInTheDocument());
      await selectRow("Aero");
      await chooseMode("Advanced");
      await userEvent.type(screen.getByLabelText("Origin"), " github.com/org/aero ");
      await userEvent.click(screen.getByTestId("save-library-type-btn"));

      const written = mockUpdateSavedTemplate.mock.calls[0]![0];
      expect(templateMetadata(written).origin).toBe("github.com/org/aero");
    });

    it("clears the unsaved marker after saving", async () => {
      renderPage();
      await waitFor(() => expect(list().getByText("Aero")).toBeInTheDocument());
      await selectRow("Aero");
      await userEvent.type(screen.getByTestId("template-name-input"), "!");
      expect(screen.getByTestId("unsaved-indicator")).toBeInTheDocument();

      await userEvent.click(screen.getByTestId("save-library-type-btn"));

      await waitFor(() => expect(screen.queryByTestId("unsaved-indicator")).toBeNull());
    });

    it("reverts back to the stored values", async () => {
      renderPage();
      await waitFor(() => expect(list().getByText("Aero")).toBeInTheDocument());
      await selectRow("Aero");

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
      await selectRow("Aero");

      await userEvent.clear(screen.getByTestId("template-name-input"));
      await userEvent.type(screen.getByTestId("template-name-input"), "Mass");

      await userEvent.tab();
      expect(screen.getByTestId("duplicate-name-error")).toBeInTheDocument();
      await userEvent.click(screen.getByTestId("save-library-type-btn"));
      expect(screen.getByTestId("template-name-input")).toBeInvalid();
      expect(screen.getByTestId("template-name-input")).toHaveFocus();
    });

    it("explains whitespace in optional list entries and clears the error when empty", async () => {
      renderPage();
      await waitFor(() => expect(list().getByText("Aero")).toBeInTheDocument());
      await selectRow("Aero");
      await chooseMode("Advanced");
      const field = screen.getByTestId("template-author-text");
      await userEvent.type(field, "   {Enter}");
      expect(field).toHaveAccessibleDescription(/nonblank author/);
      expect(field).toBeInvalid();
      await userEvent.clear(field);
      expect(field).toBeValid();
    });

    it("does not call its own name a duplicate", async () => {
      renderPage();
      await waitFor(() => expect(list().getByText("Aero")).toBeInTheDocument());
      await selectRow("Aero");

      await userEvent.type(screen.getByTestId("template-input-text"), "mach");
      await userEvent.click(screen.getByTestId("template-add-input-btn"));

      expect(screen.queryByTestId("duplicate-name-error")).toBeNull();
      expect(screen.getByTestId("save-library-type-btn")).toBeEnabled();
    });

    it("confirms before deleting", async () => {
      renderPage();
      await waitFor(() => expect(list().getByText("Aero")).toBeInTheDocument());
      await selectRow("Aero");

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
      await selectRow("Aero");
      await userEvent.type(screen.getByTestId("template-name-input"), "!");

      await selectRow("Mass");

      // Still on the edited type until the question is answered.
      expect(screen.getByTestId("discard-changes-backdrop")).toBeInTheDocument();
      expect(screen.getByTestId("template-name-input")).toHaveValue("Aero!");

      await userEvent.click(screen.getByTestId("confirm-discard-btn"));
      expect(screen.getByTestId("template-name-input")).toHaveValue("Mass");
    });

    it("keeps the edits when the switch is cancelled", async () => {
      renderPage();
      await waitFor(() => expect(list().getByText("Mass")).toBeInTheDocument());
      await selectRow("Aero");
      await userEvent.type(screen.getByTestId("template-name-input"), "!");

      await selectRow("Mass");
      await userEvent.click(screen.getByText("Cancel"));

      expect(screen.getByTestId("template-name-input")).toHaveValue("Aero!");
      expect(screen.getByTestId("unsaved-indicator")).toBeInTheDocument();
    });

    it("asks before leaving for Home", async () => {
      renderPage();
      await waitFor(() => expect(list().getByText("Aero")).toBeInTheDocument());
      await selectRow("Aero");
      await userEvent.type(screen.getByTestId("template-name-input"), "!");

      await userEvent.click(screen.getByText("Back to Home"));
      expect(screen.getByTestId("discard-changes-backdrop")).toBeInTheDocument();
      expect(screen.queryByText("home screen")).toBeNull();

      await userEvent.click(screen.getByTestId("confirm-discard-btn"));
      expect(screen.getByText("home screen")).toBeInTheDocument();
    });

    it("uses the same guard for typed callers, rejects a repeated request, and keeps edits on Cancel", async () => {
      renderPage();
      await openRow("Aero");
      fireEvent.change(screen.getByTestId("template-name-input"), { target: { value: "Aero changed" } });
      let result!: ReturnType<NavigationService["request"]>;
      act(() => { result = navigation.request({ kind: "back" }); });
      expect(await navigation.request({ kind: "back" })).toBe("blocked");
      await userEvent.click(screen.getByText("Cancel"));
      expect(await result).toBe("cancelled");
      expect(screen.getByTestId("template-name-input")).toHaveValue("Aero changed");
      expect(mockUpdateSavedTemplate).not.toHaveBeenCalled();
    });

    it("checks a newly dirty draft synchronously when edit and exit share an event turn", async () => {
      renderPage();
      await openRow("Aero");
      let result!: ReturnType<NavigationService["request"]>;
      act(() => {
        fireEvent.change(screen.getByTestId("template-name-input"), { target: { value: "Same-turn edit" } });
        result = navigation.request({ kind: "back" });
      });
      expect(screen.getByTestId("discard-changes-backdrop")).toBeInTheDocument();
      expect(screen.queryByText("home screen")).toBeNull();
      await userEvent.click(screen.getByText("Cancel"));
      expect(await result).toBe("cancelled");
      expect(screen.getByTestId("template-name-input")).toHaveValue("Same-turn edit");
    });

    it("an old route decision cannot discard a changed draft, including an edit in the same event turn", async () => {
      renderPage();
      await openRow("Aero");
      fireEvent.change(screen.getByTestId("template-name-input"), { target: { value: "First edit" } });
      let result!: ReturnType<NavigationService["request"]>;
      act(() => { result = navigation.request({ kind: "back" }); });
      await act(async () => {
        fireEvent.change(screen.getByTestId("template-name-input"), { target: { value: "Newer edit" } });
        fireEvent.click(screen.getByTestId("confirm-discard-btn"));
        expect(await result).toBe("stale");
      });
      expect(screen.queryByText("home screen")).toBeNull();
      expect(screen.getByTestId("template-name-input")).toHaveValue("Newer edit");
      expect(screen.getByTestId("unsaved-indicator")).toBeInTheDocument();
    });

    it("an old selection decision cannot discard a newer draft", async () => {
      renderPage();
      await openRow("Aero");
      fireEvent.change(screen.getByTestId("template-name-input"), { target: { value: "First edit" } });
      await selectRow("Mass");
      fireEvent.change(screen.getByTestId("template-name-input"), { target: { value: "Newer edit" } });
      await userEvent.click(screen.getByTestId("confirm-discard-btn"));
      expect(screen.getByTestId("template-name-input")).toHaveValue("Newer edit");
      expect(screen.getByTestId("unsaved-indicator")).toBeInTheDocument();
    });

    it("unmount settles the route question and removes only its owned guard", async () => {
      const view = renderPage();
      await openRow("Aero");
      fireEvent.change(screen.getByTestId("template-name-input"), { target: { value: "Unsaved edit" } });
      let result!: ReturnType<NavigationService["request"]>;
      act(() => { result = navigation.request({ kind: "back" }); });
      view.unmount();
      expect(await result).toBe("stale");
      expect(mockUpdateSavedTemplate).not.toHaveBeenCalled();
    });

    it("reports a rejected save after newer edits to the same type (review P2)", async () => {
      let reject!: (error: Error) => void;
      mockUpdateSavedTemplate.mockImplementationOnce(() => new Promise<void>((_resolve, no) => { reject = no; }));
      renderPage();
      await openRow("Aero");
      fireEvent.change(screen.getByTestId("template-name-input"), { target: { value: "Captured" } });
      fireEvent.click(screen.getByTestId("save-library-type-btn"));
      await waitFor(() => expect(mockUpdateSavedTemplate).toHaveBeenCalledOnce());
      fireEvent.change(screen.getByTestId("template-name-input"), { target: { value: "Newer" } });
      await act(async () => { reject(Error("disk full")); });
      expect(screen.getByTestId("library-error")).toHaveTextContent("Could not write the type");
      expect(screen.getByTestId("template-name-input")).toHaveValue("Newer");
      expect(screen.getByTestId("unsaved-indicator")).toBeInTheDocument();
    });

    it("keeps a late rejected save from publishing an error after unmount", async () => {
      let reject!: (error: Error) => void;
      mockUpdateSavedTemplate.mockImplementationOnce(() => new Promise<void>((_resolve, no) => { reject = no; }));
      const view = renderPage();
      await openRow("Aero");
      fireEvent.change(screen.getByTestId("template-name-input"), { target: { value: "Captured" } });
      fireEvent.click(screen.getByTestId("save-library-type-btn"));
      await waitFor(() => expect(mockUpdateSavedTemplate).toHaveBeenCalledOnce());
      view.unmount();
      await act(async () => { reject(Error("late rejection")); });
      renderPage();
      await openRow("Mass");
      expect(screen.queryByTestId("library-error")).toBeNull();
      expect(screen.getByTestId("template-name-input")).toHaveValue("Mass");
    });

    it("Save blocks concurrent exits and repeated saves, and completion preserves edits made during I/O", async () => {
      let finish!: () => void;
      mockUpdateSavedTemplate.mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve; }));
      renderPage();
      await openRow("Aero");
      fireEvent.change(screen.getByTestId("template-name-input"), { target: { value: "Saved edit" } });
      fireEvent.click(screen.getByTestId("save-library-type-btn"));
      fireEvent.click(screen.getByTestId("save-library-type-btn"));
      expect(await navigation.request({ kind: "back" })).toBe("blocked");
      await waitFor(() => expect(mockUpdateSavedTemplate).toHaveBeenCalledTimes(1));
      fireEvent.change(screen.getByTestId("template-name-input"), { target: { value: "Newer edit" } });
      await act(async () => { finish(); });
      expect(screen.getByTestId("template-name-input")).toHaveValue("Newer edit");
      expect(screen.getByTestId("unsaved-indicator")).toBeInTheDocument();
      expect(screen.queryByText("home screen")).toBeNull();
    });
  });

  describe("creating a type", () => {
    it("opens a blank form and writes a new entry", async () => {
      renderPage();
      await userEvent.click(screen.getByTestId("new-library-type-btn"));

      expect(screen.getByTestId("template-name-input")).toHaveValue("");
      expect(screen.getByTestId("save-library-type-btn")).toHaveTextContent("Create");
      // A nameless draft cannot be created.
      await userEvent.click(screen.getByTestId("save-library-type-btn"));
      expect(screen.getByTestId("template-name-input")).toBeInvalid();
      expect(screen.getByTestId("template-name-input")).toHaveFocus();

      await userEvent.type(screen.getByTestId("template-name-input"), "Brand New");
      await userEvent.click(screen.getByTestId("save-library-type-btn"));

      expect(mockCreateSavedTemplate).toHaveBeenCalledOnce();
      expect(mockCreateSavedTemplate.mock.calls[0]![0]).toMatchObject({ name: "Brand New" });
    });

    it("starts in Simple and creates a type with just a kind and ports alongside its name", async () => {
      renderPage();
      await userEvent.click(screen.getByTestId("new-library-type-btn"));
      expect(pane().getByRole("button", { name: "Simple", pressed: true })).toBeEnabled();
      expect(pane().queryByLabelText("Add version")).toBeNull();
      expect(pane().queryByText("Add option")).toBeNull();
      expect(pane().queryByText("Variable rules")).toBeNull();
      expect(pane().queryByLabelText("Origin")).toBeNull();
      expect(pane().queryByLabelText("Add author")).toBeNull();
      expect(pane().queryByLabelText("License")).toBeNull();

      await userEvent.type(pane().getByLabelText("Name"), "Trim");
      await userEvent.selectOptions(pane().getByLabelText("Kind"), "implicit");
      await userEvent.type(pane().getByLabelText("Add input"), "load{Enter}");
      await userEvent.type(pane().getByLabelText("Add output"), "alpha{Enter}");
      expect(pane().queryByText("Add rule")).toBeNull();
      await userEvent.click(pane().getByRole("button", { name: "Create" }));
      expect(mockCreateSavedTemplate.mock.lastCall![0]).toMatchObject({
        name: "Trim", type: "implicit", inputs: ["load"], outputs: ["alpha"],
      });
    });

    it("switches views of one draft without losing ports or hiding unfinished entries", async () => {
      renderPage();
      await userEvent.keyboard("n");
      await chooseMode("Advanced");
      expect(pane().queryByTestId("unsaved-indicator")).toBeNull();
      await userEvent.type(pane().getByLabelText("Name"), "Lift");
      await userEvent.type(pane().getByLabelText("Add input"), "alpha{Enter}");
      await userEvent.type(pane().getByLabelText("Add author"), "Ada");
      await chooseMode("Simple");
      expect(pane().getByLabelText("Add author")).toHaveFocus();
      expect(pane().getByLabelText("Add author")).toBeInvalid();
      await userEvent.keyboard("{Enter}");
      await chooseMode("Simple");
      expect(pane().queryByLabelText("Add author")).toBeNull();
      expect(pane().getByText("alpha")).toBeVisible();
      await userEvent.click(pane().getByRole("button", { name: "Create" }));
      expect(mockCreateSavedTemplate.mock.lastCall![0]).toMatchObject({
        name: "Lift", inputs: ["alpha"], authors: ["Ada"],
      });
    });

    it("keeps version-specific ports in Advanced and starts the next draft in Simple", async () => {
      renderPage();
      await userEvent.keyboard("n");
      await chooseMode("Advanced");
      await userEvent.type(pane().getByLabelText("Add version"), "1{Enter}");
      expect(pane().getByRole("button", { name: "Simple" })).toBeDisabled();
      expect(pane().getByLabelText("Edit version")).toHaveValue("1");
      await userEvent.click(screen.getByTestId("new-library-type-btn"));
      await userEvent.click(screen.getByTestId("confirm-discard-btn"));
      expect(pane().getByRole("button", { name: "Simple", pressed: true })).toBeEnabled();
      expect(pane().queryByLabelText("Edit version")).toBeNull();
    });

    it("offers no Delete for a draft that was never written", async () => {
      renderPage();
      await userEvent.click(screen.getByTestId("new-library-type-btn"));
      expect(screen.queryByTestId("delete-library-type-btn")).toBeNull();
    });

    it("focuses a blank Name on N and returns to New Type on Escape", async () => {
      renderPage();
      await userEvent.keyboard("n");
      expect(screen.getByTestId("template-name-input")).toHaveFocus();
      expect(screen.getByTestId("template-name-input")).toHaveValue("");
      await userEvent.keyboard("{Escape}");
      await waitFor(() => expect(screen.getByTestId("new-library-type-btn")).toHaveFocus());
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
    const builtin = BUILTIN_ELEMENT_TEMPLATES.find(t => t.type === "driver")!;

    it("previews built-in options locally and resets them when switching types", async () => {
      renderPage();
      await selectRow("Bora");
      expect(pane().queryByText(/mach_dd/)).toBeNull();
      await userEvent.selectOptions(pane().getByLabelText(/include_corrections/), "true");
      expect(pane().getByText(/mach_dd/)).toBeInTheDocument();
      await userEvent.selectOptions(pane().getByLabelText("Preview version"), "v0.2.0");
      expect(pane().queryByLabelText(/include_corrections/)).toBeNull();
      expect(pane().queryByText(/mach_dd/)).toBeNull();
      await selectRow("Zephyr Mesh");
      expect(pane().getByText(/mesh \[12\]/)).toBeInTheDocument();
      await selectRow("Bora");
      expect(pane().queryByText(/mach_dd/)).toBeNull();
    });

    it("shows them read-only rather than in the form", async () => {
      renderPage();
      await selectRow(builtin.name);

      expect(screen.getByTitle(`View ${builtin.name}`)).toBeInTheDocument();
      expect(screen.getByTestId("builtin-pane")).toBeInTheDocument();
      // A shipped optimizer declares no variables: one line, not two empty lists.
      expect(screen.getByTestId("builtin-no-ports")).toBeInTheDocument();
      expect(screen.queryByTestId("edit-pane")).toBeNull();
      expect(screen.queryByTestId("template-name-input")).toBeNull();
      expect(screen.queryByTestId("delete-library-type-btn")).toBeNull();
    });

    it("duplicates into the library and selects the editable copy", async () => {
      // No saved type has the name yet, so the copy keeps it.
      const copy = new N2Template("copy_id", builtin.name, builtin.type);
      // The real helper writes the copy, so the next load must return it —
      // otherwise the pane rightly refuses to select an entry that isn't there.
      mockCreateSavedTemplate.mockImplementationOnce(async () => {
        saved = [copy];
        return copy;
      });
      renderPage();
      await selectRow(builtin.name);

      await userEvent.click(screen.getByTestId("duplicate-builtin-btn"));

      await waitFor(() => expect(mockCreateSavedTemplate).toHaveBeenCalled());
      await waitFor(() => expect(screen.getByTestId("edit-pane")).toBeInTheDocument());
      expect(screen.getByTestId("template-name-input")).toHaveValue(builtin.name);
    });
  });

  // Each control stands over what it acts on: the filter and grouping over
  // the table they narrow, New Type over the column its form opens in.
  it("heads the table with its filter and the inspector with New Type", () => {
    renderPage();
    const tableBar = screen.getByTestId("library-header");
    const inspectorBar = screen.getByTestId("editor-pane-bar");
    expect(tableBar).toContainElement(screen.getByTestId("type-search"));
    expect(tableBar).toContainElement(screen.getByTestId("group-by-kind-btn"));
    expect(inspectorBar).toContainElement(screen.getByTestId("new-library-type-btn"));
    expect(screen.getByTestId("editor-pane")).toContainElement(inspectorBar);
  });

  // One height for the bar's controls under either pointer, rather than New
  // Type alone growing to a finger's size beside 28px fields.
  it("gives every control in the bars one height", () => {
    renderPage();
    for (const id of ["type-search", "group-by-kind-btn", "new-library-type-btn"]) {
      expect(screen.getByTestId(id)).toHaveClass("h-7", "pointer-coarse:h-10");
      expect(screen.getByTestId(id)).not.toHaveClass("touch-roomy");
    }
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

      await selectRow(BUILTIN_ELEMENT_TEMPLATES[0]!.name);
      const duplicate = screen.getByTestId("duplicate-builtin-btn");
      expect(duplicate).toBeDisabled();
      expect(duplicate).toHaveAttribute("title", "Available in the desktop app");
    });

    it("still lets you browse the built-ins", () => {
      renderPage();
      expect(list().getAllByTestId("type-row")).toHaveLength(
        BUILTIN_ELEMENT_TEMPLATES.length,
      );
    });
  });

  describe("filtering", () => {
    it("narrows the list by element type", async () => {
      renderPage();
      await userEvent.click(screen.getByTestId("type-tab-driver"));

      const types = list()
        .getAllByTestId("type-row-kind")
        .map((n) => n.textContent);
      expect(types.length).toBeGreaterThan(0);
      expect(new Set(types)).toEqual(new Set(["Driver"]));
    });

    it("narrows the list by name and can clear itself", async () => {
      renderPage();
      await userEvent.type(screen.getByTestId("type-search"), "zzzz");

      expect(list().queryByTestId("type-row")).toBeNull();
      await userEvent.click(screen.getByText("Clear filters"));
      expect(list().getAllByTestId("type-row").length).toBeGreaterThan(0);
    });
  });

  describe("grouping by kind", () => {
    beforeEach(() => {
      saved = [makeSaved("aero", "Aero"), makeSaved("mass", "Mass")];
    });

    it("starts as one list with a Kind column", async () => {
      renderPage();
      await waitFor(() => expect(list().getByText("Aero")).toBeInTheDocument());

      expect(screen.getByTestId("group-by-kind-btn")).toHaveAttribute("aria-pressed", "false");
      expect(list().queryByTestId("type-group-explicit")).toBeNull();
      expect(list().getAllByTestId("type-row-kind").length).toBeGreaterThan(0);
    });

    it("puts the rows under kind headings and folds the Kind column into them", async () => {
      renderPage();
      await waitFor(() => expect(list().getByText("Aero")).toBeInTheDocument());

      await userEvent.click(screen.getByTestId("group-by-kind-btn"));

      expect(screen.getByTestId("group-by-kind-btn")).toHaveAttribute("aria-pressed", "true");
      expect(list().getByTestId("type-group-explicit")).toHaveTextContent(`Explicit${2 + explicitBuiltins.length}`);
      expect(list().getByTestId("type-group-driver")).toHaveTextContent(
        `Driver${BUILTIN_ELEMENT_TEMPLATES.filter((t) => t.type === "driver").length}`,
      );
      expect(list().queryByTestId("type-row-kind")).toBeNull();
      // A kind with nothing in it gets no heading.
      expect(list().queryByTestId("type-group-datablock")).toBeNull();
    });

    it("orders the groups as the vocabulary does, not alphabetically", async () => {
      renderPage();
      await waitFor(() => expect(list().getByText("Aero")).toBeInTheDocument());
      await userEvent.click(screen.getByTestId("group-by-kind-btn"));

      const names = list()
        .getAllByTestId("type-row-name")
        .map((n) => n.textContent);
      // The two saved disciplines and all shipped disciplines precede every driver.
      const explicit = explicitBuiltins.map(t => t.name);
      expect(names.slice(0, explicit.length + 2)).toEqual(["Aero", "Mass", ...explicit].sort());
    });

    it("toggles on G and remembers the choice for the next visit", async () => {
      const first = renderPage();
      await waitFor(() => expect(list().getByText("Aero")).toBeInTheDocument());

      fireEvent.keyDown(document, { key: "g" });
      expect(list().getByTestId("type-group-explicit")).toBeInTheDocument();
      first.unmount();

      renderPage();
      await waitFor(() => expect(list().getByText("Aero")).toBeInTheDocument());
      expect(screen.getByTestId("group-by-kind-btn")).toHaveAttribute("aria-pressed", "true");
      expect(list().getByTestId("type-group-explicit")).toBeInTheDocument();
    });

    it("keeps a row selected across the switch", async () => {
      renderPage();
      await waitFor(() => expect(list().getByText("Aero")).toBeInTheDocument());
      await selectRow("Aero");

      await userEvent.click(screen.getByTestId("group-by-kind-btn"));

      const row = list()
        .getAllByTestId("type-row")
        .find((c) => within(c).queryByText("Aero"))!;
      expect(row).toHaveAttribute("data-selected", "true");
      expect(screen.getByTestId("template-name-input")).toHaveValue("Aero");
    });
  });
});

// Opened from Home there is no diagram to show: the This Diagram tab is not
// offered and the way out leads Home.
describe("LibraryEditor from Home", () => {
  it("offers only the saved halves and leads back Home", async () => {
    renderPage();
    await waitFor(() => expect(screen.getByTestId("library-tab-types")).toBeInTheDocument());
    expect(screen.queryByTestId("library-tab-diagram")).toBeNull();
    expect(screen.getByTestId("library-tab-types")).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Back to Home")).toBeInTheDocument();
  });
});

// Opened from a diagram it starts on that diagram's types and leads back to
// it. The saved halves keep their drafts in the Library's controller and the
// diagram's in its own tab; crossing between them asks about either.
describe("LibraryEditor from a diagram", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    saved = [makeSaved()];
    hasFileStorageValue = true;
    localStorage.clear();
  });

  it("starts on This Diagram and leads back to the diagram", async () => {
    renderPage(FROM_DIAGRAM);
    expect(screen.getByTestId("library-tab-diagram")).toHaveAttribute("aria-selected", "true");
    await userEvent.click(screen.getByText("Back to Diagram"));
    expect(screen.getByText("diagram screen")).toBeInTheDocument();
  });

  it("asks before leaving a saved type's edits for This Diagram, and reverts them on Discard", async () => {
    renderPage(FROM_DIAGRAM);
    await userEvent.click(screen.getByTestId("library-tab-types"));
    await openRow("Aero");
    await userEvent.type(screen.getByTestId("template-name-input"), "!");

    await userEvent.click(screen.getByTestId("library-tab-diagram"));
    expect(screen.getByTestId("discard-changes-backdrop")).toBeInTheDocument();
    await userEvent.click(screen.getByText("Cancel"));
    expect(screen.getByTestId("template-name-input")).toHaveValue("Aero!");

    await userEvent.click(screen.getByTestId("library-tab-diagram"));
    await userEvent.click(screen.getByTestId("confirm-discard-btn"));
    expect(screen.getByTestId("library-tab-diagram")).toHaveAttribute("aria-selected", "true");

    await userEvent.click(screen.getByTestId("library-tab-types"));
    expect(screen.getByTestId("template-name-input")).toHaveValue("Aero");
    expect(screen.queryByTestId("unsaved-indicator")).toBeNull();
  });
});
