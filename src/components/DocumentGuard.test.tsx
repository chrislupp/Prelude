// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, render, waitFor } from "@testing-library/react";
import { N2Data } from "mdo-n2";
import { DiagramProvider, useDiagram } from "../context/DiagramContext";

const host = vi.hoisted(() => ({
  setDocumentState: vi.fn(),
  closeHandler: null as null | ((choice: "save" | "discard") => Promise<boolean>),
  writeRecovery: vi.fn(async () => {}),
  clearRecovery: vi.fn(async () => {}),
  saveDiagramFile: vi.fn(async (_data: unknown, path: string | null) => path ?? "/d/new.json"),
}));

vi.mock("../utils/desktop", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../utils/desktop")>()),
  setDocumentState: host.setDocumentState,
  onCloseRequested: (handler: (choice: "save" | "discard") => Promise<boolean>) => {
    host.closeHandler = handler;
    return () => {
      host.closeHandler = null;
    };
  },
}));
vi.mock("../utils/recovery", () => ({
  writeRecovery: host.writeRecovery,
  clearRecovery: host.clearRecovery,
}));
vi.mock("../utils/diagramFile", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../utils/diagramFile")>()),
  saveDiagramFile: host.saveDiagramFile,
}));

import DocumentGuard, { RECOVERY_DELAY_MS } from "./DocumentGuard";

type Diagram = ReturnType<typeof useDiagram>;
let diagram: Diagram;
function Capture() {
  diagram = useDiagram();
  return null;
}

function renderGuard() {
  render(
    <DiagramProvider>
      <Capture />
      <DocumentGuard />
    </DiagramProvider>,
  );
}

/** Opens a diagram from a file and makes one unsaved edit. */
function openAndEdit(path: string | null = "/d/wing.json") {
  act(() => {
    diagram.setN2Data(new N2Data());
    diagram.setFilePath(path);
  });
  act(() => diagram.addElement("Aero", "aero", "explicit"));
}

beforeEach(() => {
  vi.clearAllMocks();
  host.closeHandler = null;
});

describe("DocumentGuard", () => {
  it("tells the host when there are unsaved changes, by the file's name", () => {
    renderGuard();
    expect(host.setDocumentState).toHaveBeenLastCalledWith(false, "Untitled");
    openAndEdit();
    expect(host.setDocumentState).toHaveBeenLastCalledWith(true, "wing.json");
    act(() => diagram.markSaved());
    expect(host.setDocumentState).toHaveBeenLastCalledWith(false, "wing.json");
  });

  it("writes a recovery snapshot once editing pauses, and removes it once saved", async () => {
    renderGuard();
    openAndEdit();
    expect(host.writeRecovery).not.toHaveBeenCalled();
    await waitFor(() => expect(host.writeRecovery).toHaveBeenCalledTimes(1), { timeout: RECOVERY_DELAY_MS * 3 });
    const [snapshot, path] = host.writeRecovery.mock.calls[0] as unknown as [{ disciplines: { id: string }[] }, string];
    expect(snapshot.disciplines.map((d) => d.id)).toEqual(["aero"]);
    expect(path).toBe("/d/wing.json");

    act(() => diagram.markSaved());
    await waitFor(() => expect(host.clearRecovery).toHaveBeenCalledTimes(1));
  });

  it("writes the snapshot at once when the app is hidden", async () => {
    renderGuard();
    openAndEdit();
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    await waitFor(() => expect(host.writeRecovery).toHaveBeenCalledTimes(1));
  });

  it("saves in place when the user chooses Save at the close prompt", async () => {
    renderGuard();
    openAndEdit();
    let proceed: boolean | undefined;
    await act(async () => {
      proceed = await host.closeHandler!("save");
    });
    expect(proceed).toBe(true);
    expect(host.saveDiagramFile).toHaveBeenCalledWith(expect.anything(), "/d/wing.json");
    expect(diagram.dirty).toBe(false);
    expect(host.clearRecovery).toHaveBeenCalled();
  });

  it("keeps the window open when the save is cancelled", async () => {
    renderGuard();
    openAndEdit(null);
    host.saveDiagramFile.mockResolvedValueOnce(null as unknown as string);
    let proceed: boolean | undefined;
    await act(async () => {
      proceed = await host.closeHandler!("save");
    });
    expect(proceed).toBe(false);
    expect(diagram.dirty).toBe(true);
    expect(host.clearRecovery).not.toHaveBeenCalled();
  });

  it("keeps the window open when the save fails", async () => {
    renderGuard();
    openAndEdit();
    host.saveDiagramFile.mockRejectedValueOnce(new Error("disk full"));
    const alert = vi.spyOn(window, "alert").mockImplementation(() => {});
    let proceed: boolean | undefined;
    await act(async () => {
      proceed = await host.closeHandler!("save");
    });
    expect(proceed).toBe(false);
    expect(alert).toHaveBeenCalledWith(expect.stringContaining("disk full"));
    alert.mockRestore();
  });

  it("removes the snapshot without saving on Don't Save", async () => {
    renderGuard();
    openAndEdit();
    let proceed: boolean | undefined;
    await act(async () => {
      proceed = await host.closeHandler!("discard");
    });
    expect(proceed).toBe(true);
    expect(host.saveDiagramFile).not.toHaveBeenCalled();
    expect(host.clearRecovery).toHaveBeenCalled();
  });
});
