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
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "../context/ThemeContext";
import { DiagramStyleProvider } from "../context/DiagramStyleContext";
import type { SavedGroup } from "../utils/savedGroups";

let fileStorage = true;
let library: SavedGroup[] = [];

const updateSavedGroupMeta = vi.fn(async (group: SavedGroup, name: string, description: string) => {
  library = library.map((g) => (g.id === group.id ? { ...g, name, description } : g));
  return library.find((g) => g.id === group.id)!;
});
const deleteSavedGroup = vi.fn(async (id: string) => {
  library = library.filter((g) => g.id !== id);
});

vi.mock("../utils/savedGroups", async () => {
  const actual = await vi.importActual<typeof import("../utils/savedGroups")>("../utils/savedGroups");
  return {
    ...actual,
    loadSavedGroups: async () => library,
    updateSavedGroupMeta: (...args: Parameters<typeof updateSavedGroupMeta>) => updateSavedGroupMeta(...args),
    deleteSavedGroup: (...args: Parameters<typeof deleteSavedGroup>) => deleteSavedGroup(...args),
  };
});

vi.mock("../utils/desktop", async () => {
  const actual = await vi.importActual<typeof import("../utils/desktop")>("../utils/desktop");
  return { ...actual, hasFileStorage: () => fileStorage };
});

const GroupLibraryPanel = (await import("./GroupLibraryPanel")).default;

function savedGroup(id: string, name: string, description = ""): SavedGroup {
  const json = {
    prelude: { kind: "group" as const, version: 1, ...(description ? { description } : {}) },
    disciplines: [
      {
        id: "loop",
        name,
        type: "group" as const,
        disciplines: [
          { id: "aero", name: "Aero", type: "explicit" as const, outputs: ["loads"] },
          {
            id: "inner",
            name: "Inner",
            type: "partition" as const,
            disciplines: [{ id: "struct", name: "Struct", type: "explicit" as const, inputs: ["loads"] }],
          },
        ],
      },
    ],
    connections: [{ source: "aero.loads", sink: "struct.loads" }],
  };
  return { id, name, description, elementCount: 4, json, content: JSON.stringify(json) };
}

function renderPanel(onDirtyChange = vi.fn()) {
  render(
    <ThemeProvider>
      <DiagramStyleProvider>
        <GroupLibraryPanel onDirtyChange={onDirtyChange} />
      </DiagramStyleProvider>
    </ThemeProvider>,
  );
  return { onDirtyChange };
}

const openFirst = async (name = "Aerostructural Loop") => {
  await userEvent.click(await screen.findByRole("button", { name: `Open ${name}` }));
};

describe("GroupLibraryPanel", () => {
  beforeEach(() => {
    fileStorage = true;
    library = [savedGroup("loop", "Aerostructural Loop", "aero + struct"), savedGroup("trim", "Trim")];
    updateSavedGroupMeta.mockClear();
    deleteSavedGroup.mockClear();
  });

  it("lists the saved groups", async () => {
    renderPanel();

    expect(await screen.findByTestId("group-row-loop")).toBeInTheDocument();
    expect(screen.getByTestId("group-row-trim")).toBeInTheDocument();
    expect(screen.getByTestId("group-library-header")).toHaveTextContent("2");
  });

  it("says in the row how much is inside, the group itself not counted", async () => {
    renderPanel();

    const row = await screen.findByTestId("group-row-loop");
    // Aero, the Inner partition, and Struct within it; one connection.
    expect(within(row).getAllByRole("cell").map((c) => c.textContent)).toEqual([
      "",
      "Aerostructural Loop",
      "aero + struct",
      "3",
      "1",
    ]);
  });

  it("names each member's kind beside it", async () => {
    renderPanel();
    await openFirst();

    const rows = within(screen.getByTestId("group-members")).getAllByRole("listitem");
    expect(rows.map((r) => r.firstElementChild!.textContent)).toEqual([
      "Aeroexplicit",
      "Innerpartition",
      "Structexplicit",
    ]);
  });

  // The screen owns the question about unsaved edits; the panel only has to
  // ask it before swapping one group's form for another's.
  it("runs a change of row through the guard", async () => {
    const guard = vi.fn();
    render(
      <ThemeProvider>
        <DiagramStyleProvider>
          <GroupLibraryPanel guard={guard} />
        </DiagramStyleProvider>
      </ThemeProvider>,
    );

    await openFirst();
    expect(guard).toHaveBeenCalledOnce();
    // Held: nothing opens until the guard runs the change.
    expect(screen.queryByTestId("group-pane")).toBeNull();

    act(() => guard.mock.calls[0]![0]());
    expect(screen.getByTestId("group-pane")).toBeInTheDocument();
  });

  it("points at where groups come from when there are none", async () => {
    library = [];
    renderPanel();

    expect(await screen.findByTestId("group-empty-pane")).toHaveTextContent("Select a group in a diagram and choose Save Group.");
    expect(screen.getByTestId("no-group-matches")).toHaveTextContent("Your group library is empty");
  });

  it("filters by name and by description", async () => {
    renderPanel();
    const search = await screen.findByTestId("group-search");

    await userEvent.type(search, "trim");
    expect(screen.queryByTestId("group-row-loop")).toBeNull();
    expect(screen.getByTestId("group-row-trim")).toBeInTheDocument();

    await userEvent.clear(search);
    await userEvent.type(search, "struct");
    expect(screen.getByTestId("group-row-loop")).toBeInTheDocument();
    expect(screen.queryByTestId("group-row-trim")).toBeNull();
  });

  it("opens a group, showing its contents and connection count", async () => {
    renderPanel();

    await openFirst();

    const members = screen.getByTestId("group-members");
    expect(members).toHaveTextContent("Aero");
    expect(members).toHaveTextContent("Inner");
    // Nested members come along, indented under the container that holds them.
    expect(members).toHaveTextContent("Struct");
    expect(screen.getByTestId("group-connection-count")).toHaveTextContent("1 connection");
    expect(screen.getByTestId("group-detail-preview")).toBeInTheDocument();
  });

  it("renames a group", async () => {
    renderPanel();
    await openFirst();

    const nameInput = screen.getByTestId("group-name-input");
    await userEvent.clear(nameInput);
    await userEvent.type(nameInput, "Coupled Loop");
    await userEvent.click(screen.getByTestId("save-group-meta-btn"));

    await waitFor(() => expect(updateSavedGroupMeta).toHaveBeenCalled());
    expect(updateSavedGroupMeta.mock.calls[0].slice(1)).toEqual(["Coupled Loop", "aero + struct"]);
    expect(await screen.findByTestId("group-row-loop")).toHaveTextContent("Coupled Loop");
  });

  it("reports unsaved edits upward, and stops once saved", async () => {
    const { onDirtyChange } = renderPanel();
    await openFirst();
    onDirtyChange.mockClear();

    await userEvent.type(screen.getByTestId("group-description-input"), "!");
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
    expect(screen.getByTestId("group-unsaved-indicator")).toBeInTheDocument();

    await userEvent.click(screen.getByTestId("save-group-meta-btn"));
    await waitFor(() => expect(onDirtyChange).toHaveBeenLastCalledWith(false));
  });

  it("reverts an edit without touching the library", async () => {
    renderPanel();
    await openFirst();

    await userEvent.type(screen.getByTestId("group-name-input"), " edited");
    await userEvent.click(screen.getByTestId("revert-group-btn"));

    expect((screen.getByTestId("group-name-input") as HTMLInputElement).value).toBe(
      "Aerostructural Loop",
    );
    expect(updateSavedGroupMeta).not.toHaveBeenCalled();
  });

  it("refuses a name another group already answers to", async () => {
    renderPanel();
    await openFirst();

    const nameInput = screen.getByTestId("group-name-input");
    await userEvent.clear(nameInput);
    await userEvent.type(nameInput, "Trim");

    await userEvent.tab();
    expect(screen.getByTestId("duplicate-group-name")).toBeInTheDocument();
    await userEvent.click(screen.getByTestId("save-group-meta-btn"));
    expect(screen.getByTestId("group-name-input")).toBeInvalid();
    expect(screen.getByTestId("group-name-input")).toHaveFocus();
  });

  it("keeps its own name available", async () => {
    renderPanel();
    await openFirst();

    await userEvent.type(screen.getByTestId("group-name-input"), " ");

    expect(screen.queryByTestId("duplicate-group-name")).toBeNull();
  });

  it("deletes a group behind a confirmation", async () => {
    renderPanel();
    await openFirst();

    await userEvent.click(screen.getByTestId("delete-group-btn"));
    expect(screen.getByText(/permanently remove/)).toBeInTheDocument();
    await userEvent.click(screen.getByTestId("confirm-delete-group-btn"));

    await waitFor(() => expect(deleteSavedGroup).toHaveBeenCalledWith("loop"));
    await waitFor(() => expect(screen.queryByTestId("group-row-loop")).toBeNull());
    expect(screen.getByTestId("group-empty-pane")).toBeInTheDocument();
  });

  it("keeps the delete out of reach until it is confirmed", async () => {
    renderPanel();
    await openFirst();

    await userEvent.click(screen.getByTestId("delete-group-btn"));
    await userEvent.click(screen.getByTestId("delete-group-confirm-backdrop"));

    expect(deleteSavedGroup).not.toHaveBeenCalled();
    expect(screen.getByTestId("group-row-loop")).toBeInTheDocument();
  });

  it("says where the library lives when the host cannot store one", async () => {
    fileStorage = false;
    library = [];
    renderPanel();

    expect(await screen.findByTestId("group-empty-pane")).toBeInTheDocument();
    expect(screen.getByText("Your group library needs the desktop app.")).toBeInTheDocument();
  });

  it("guards changing groups and keeps every field when discard is cancelled", async () => {
    renderPanel(); await openFirst();
    fireEvent.change(screen.getByTestId("group-name-input"), { target: { value: "Unsaved name" } });
    fireEvent.change(screen.getByTestId("group-description-input"), { target: { value: "Unsaved description" } });
    await openFirst("Trim");
    expect(screen.getByTestId("discard-group-back-backdrop")).toBeInTheDocument();
    await userEvent.click(screen.getByText("Cancel"));
    expect(screen.getByTestId("group-name-input")).toHaveValue("Unsaved name");
    expect(screen.getByTestId("group-description-input")).toHaveValue("Unsaved description");
    await openFirst("Trim");
    await userEvent.click(screen.getByTestId("confirm-discard-group-back-btn"));
    expect(screen.getByTestId("group-name-input")).toHaveValue("Trim");
  });

  it("reports save rejection while preserving newer same-group edits (review P2)", async () => {
    let reject!: (error: Error) => void;
    updateSavedGroupMeta.mockImplementationOnce(() => new Promise<SavedGroup>((_resolve, no) => { reject = no; }));
    renderPanel(); await openFirst();
    fireEvent.change(screen.getByTestId("group-name-input"), { target: { value: "Captured" } });
    fireEvent.click(screen.getByTestId("save-group-meta-btn"));
    await waitFor(() => expect(updateSavedGroupMeta).toHaveBeenCalledOnce());
    fireEvent.change(screen.getByTestId("group-name-input"), { target: { value: "Newer" } });
    await act(async () => { reject(Error("disk full")); });
    expect(screen.getByTestId("group-library-error")).toHaveTextContent("Could not write the group");
    expect(screen.getByTestId("group-name-input")).toHaveValue("Newer");
    expect(screen.getByTestId("group-unsaved-indicator")).toBeInTheDocument();
  });

  it("does not offer to edit an entry it cannot write", async () => {
    fileStorage = false;
    renderPanel();
    await openFirst();

    expect(screen.getByTestId("group-name-input")).toBeDisabled();
    expect(screen.getByTestId("delete-group-btn")).toBeDisabled();
  });
});
