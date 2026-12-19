// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SaveGroupModal from "./SaveGroupModal";
import { ThemeProvider } from "../context/ThemeContext";
import { DiagramStyleProvider } from "../context/DiagramStyleContext";
import type { GroupSnapshot } from "../utils/groupSnapshot";
import type { SavedGroup } from "../utils/savedGroups";

const snapshot = (overrides: Partial<GroupSnapshot> = {}): GroupSnapshot => ({
  json: {
    prelude: { kind: "group", version: 1 },
    disciplines: [
      {
        id: "loop",
        name: "Aerostructural Loop",
        type: "group",
        disciplines: [
          { id: "aero", name: "Aero", type: "explicit", outputs: ["loads"] },
          { id: "struct", name: "Struct", type: "explicit", inputs: ["loads"] },
        ],
      },
    ],
    connections: [{ source: "aero.loads", sink: "struct.loads" }],
  },
  elementCount: 3,
  connectionCount: 1,
  droppedConnections: 0,
  ...overrides,
});

const savedGroup = (name: string): SavedGroup => ({
  id: name.toLowerCase().replace(/\W+/g, "_"),
  name,
  description: "",
  elementCount: 3,
  json: { prelude: { kind: "group", version: 1 }, disciplines: [{ id: "g", name, type: "group" }] },
  content: "{}",
});

function renderModal(props: Partial<React.ComponentProps<typeof SaveGroupModal>> = {}) {
  const onSave = vi.fn();
  const onCancel = vi.fn();
  render(
    <ThemeProvider>
      <DiagramStyleProvider>
        <SaveGroupModal
          snapshot={snapshot()}
          existing={[]}
          onSave={onSave}
          onCancel={onCancel}
          {...props}
        />
      </DiagramStyleProvider>
    </ThemeProvider>,
  );
  return { onSave, onCancel };
}

const nameInput = () => screen.getByTestId("save-group-name-input") as HTMLInputElement;

describe("SaveGroupModal", () => {
  it("renders nothing without a group to save", () => {
    renderModal({ snapshot: null });
    expect(screen.queryByTestId("save-group-backdrop")).toBeNull();
  });

  it("prefills the group's own name", () => {
    renderModal();
    expect(nameInput().value).toBe("Aerostructural Loop");
  });

  it("suggests a free name when the library already has that one", () => {
    renderModal({ existing: [savedGroup("Aerostructural Loop")] });
    expect(nameInput().value).toBe("Aerostructural Loop (2)");
  });

  it("says what is being saved", () => {
    renderModal();
    expect(screen.getByTestId("save-group-summary")).toHaveTextContent("3 elements · 1 connection");
  });

  it("draws the group it is about to save", () => {
    renderModal();
    expect(screen.getByTestId("save-group-preview")).toBeInTheDocument();
  });

  it("warns about the connections that will not come along", () => {
    renderModal({ snapshot: snapshot({ droppedConnections: 2 }) });

    expect(screen.getByTestId("dropped-connections-warning")).toHaveTextContent(
      "2 connections to elements outside this group",
    );
  });

  it("stays quiet when nothing is lost", () => {
    renderModal();
    expect(screen.queryByTestId("dropped-connections-warning")).toBeNull();
  });

  it("hands back the trimmed name and description", async () => {
    const { onSave } = renderModal();

    await userEvent.clear(nameInput());
    await userEvent.type(nameInput(), "  Coupled Loop  ");
    await userEvent.type(screen.getByTestId("save-group-description-input"), " aero + struct ");
    await userEvent.click(screen.getByTestId("confirm-save-group-btn"));

    expect(onSave).toHaveBeenCalledWith("Coupled Loop", "aero + struct");
  });

  it("refuses a name another entry already answers to", async () => {
    const { onSave } = renderModal({ existing: [savedGroup("Taken")] });

    await userEvent.clear(nameInput());
    await userEvent.type(nameInput(), "taken");

    await userEvent.tab();
    expect(screen.getByTestId("duplicate-group-name-error")).toBeInTheDocument();
    await userEvent.click(screen.getByTestId("confirm-save-group-btn"));
    expect(screen.getByTestId("save-group-name-input")).toBeInvalid();
    expect(screen.getByTestId("save-group-name-input")).toHaveFocus();
    await userEvent.click(screen.getByTestId("confirm-save-group-btn"));
    expect(onSave).not.toHaveBeenCalled();
  });

  it("refuses an empty name", async () => {
    const { onSave } = renderModal();

    await userEvent.clear(nameInput());

    await userEvent.click(screen.getByTestId("confirm-save-group-btn"));
    expect(screen.getByTestId("save-group-name-input")).toBeInvalid();
    expect(screen.getByTestId("save-group-name-input")).toHaveFocus();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("saves on Enter and cancels on Escape", async () => {
    const { onSave, onCancel } = renderModal();

    await userEvent.type(nameInput(), "{Enter}");
    expect(onSave).toHaveBeenCalledWith("Aerostructural Loop", "");

    await userEvent.type(nameInput(), "{Escape}");
    expect(onCancel).toHaveBeenCalled();
  });

  it("cancels on a click outside, and not on one inside", async () => {
    const { onCancel } = renderModal();

    await userEvent.click(nameInput());
    expect(onCancel).not.toHaveBeenCalled();

    await userEvent.click(screen.getByTestId("save-group-backdrop"));
    expect(onCancel).toHaveBeenCalled();
  });

  it("shows what went wrong when the write failed", () => {
    renderModal({ error: "Could not write the group to your library." });

    expect(screen.getByTestId("save-group-error")).toBeInTheDocument();
  });
});
