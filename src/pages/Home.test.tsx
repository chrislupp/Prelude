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
import { render, screen, waitFor, fireEvent, cleanup, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { N2Data } from "mdo-n2";
import { NavigationProvider } from "../context/NavigationContext";
import { MemoryRouter, Routes, Route, useNavigate } from "react-router";
import { DiagramProvider, useDiagram } from "../context/DiagramContext";
import { DiagramStyleProvider } from "../context/DiagramStyleContext";
import { ThemeProvider } from "../context/ThemeContext";
import type { DiagramJSON } from "../utils/diagramFile";
import * as diagnostics from "../utils/diagnostics";

// The recent list is host-backed and empty on the web bridge jsdom resolves to,
// so it is stood in for here. Everything else in the module stays real.
const recent = vi.hoisted(() => ({
  list: [] as string[],
  read: vi.fn(),
  remove: vi.fn(),
  peek: vi.fn(),
  open: vi.fn(),
}));

const recovery = vi.hoisted(() => ({
  list: [] as unknown[],
  write: vi.fn<(diagram: DiagramJSON, path: string | null) => Promise<void>>(async () => {}),
  discard: vi.fn<(id: string) => Promise<void>>(async () => {}),
}));

vi.mock("../utils/recovery", () => ({
  listRecoveries: () => Promise.resolve(recovery.list),
  writeRecovery: recovery.write,
  discardRecovery: recovery.discard,
}));

vi.mock("../utils/diagramFile", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../utils/diagramFile")>();
  return {
    ...actual,
    openDiagramDialog: recent.open,
    loadRecentFiles: () => Promise.resolve(recent.list),
    readDiagramFile: (path: string) => recent.read(path),
    removeRecentFile: (path: string) => recent.remove(path),
    peekDiagramFile: (path: string) => recent.peek(path),
  };
});

// No host here reaches a cloud, so a test that needs a shelf names one, and the
// shelf itself is stood in for by a button that reports a deletion.
const cloud = vi.hoisted(() => ({
  providers: [] as string[],
  deleted: "",
  // Where each account stands, as Settings left it. Empty: not answered yet.
  accounts: {} as Record<string, { status: "signedIn" | "signedOut" | "unavailable" }>,
}));
vi.mock("../hooks/useCloudAccounts", () => ({ useCloudAccounts: () => cloud.accounts }));

const native = vi.hoisted(() => ({ storage: false, dialog: false, ask: vi.fn(), saveDialog: vi.fn() }));
vi.mock("../utils/desktop", async (importOriginal) => ({
  ...await importOriginal<typeof import("../utils/desktop")>(),
  cloudProviders: () => cloud.providers,
  hasFileStorage: () => native.storage,
  saveDialog: native.saveDialog,
  canAskNativeDialog: () => native.dialog,
  askNativeDialog: native.ask,
}));

vi.mock("../components/CloudShelf", () => ({
  default: ({ onDeleted }: { onDeleted?: (path: string) => void }) => (
    <button title="Delete from the cloud" onClick={() => onDeleted?.(cloud.deleted)} data-testid="cloud-shelf-stub">
      delete
    </button>
  ),
}));

import { CloudError } from "../utils/desktop";
import Home from "./Home";
import { currentTour, firstRunTutorialSeen, markFirstRunTutorialSeen, requestTour } from "../utils/tour";
import { TUTORIALS } from "../tutorials";

// Helper to capture the context value on the diagram page
let pageDiagram: ReturnType<typeof useDiagram> | null = null;
function DiagramPageSpy({ onData }: { onData: (data: unknown) => void }) {
  const diagram = useDiagram();
  pageDiagram = diagram;
  const { n2Data } = diagram;
  onData(n2Data);
  return <div data-testid="diagram-page" />;
}

let context: ReturnType<typeof useDiagram>;
let go: ReturnType<typeof useNavigate>;
function ContextProbe() {
  context = useDiagram();
  go = useNavigate();
  return null;
}

function renderHome(onData?: (data: unknown) => void) {
  return render(
    <MemoryRouter initialEntries={["/"]}>
      <ThemeProvider>
        <DiagramStyleProvider>
          <DiagramProvider>
            <ContextProbe />
            <NavigationProvider><Routes>
              <Route path="/" element={<Home />} />
              <Route path="/diagram" element={
                onData ? <DiagramPageSpy onData={onData} /> : <div data-testid="diagram-page" />
              } />
              <Route path="/library" element={<div data-testid="library-page" />} />
              <Route path="/settings" element={<div data-testid="settings-page" />} />
            </Routes></NavigationProvider>
          </DiagramProvider>
        </DiagramStyleProvider>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  native.storage = false;
  native.saveDialog.mockReset();
  recent.open.mockReset();
  recent.read.mockReset();
  recent.remove.mockReset().mockResolvedValue(undefined);
  cloud.providers = [];
  cloud.deleted = "";
  cloud.accounts = {};
  localStorage.clear();
  // An app opened before; the first launch has tests of its own below.
  markFirstRunTutorialSeen();
  recent.list = [];
  recovery.list = [];
  recovery.write.mockReset().mockResolvedValue(undefined);
  recovery.discard.mockReset().mockResolvedValue(undefined);
  recent.peek.mockReset();
  pageDiagram = null;
});

describe("Home recovery", () => {
  const snapshot = (filePath: string | null) => ({
    id: "old-session",
    version: 1,
    savedAt: "2026-10-01T12:00:00.000Z",
    filePath,
    diagram: { disciplines: [{ id: "aero", name: "Aero", type: "explicit" as const }] },
  });

  it("shows nothing when no earlier session left changes", async () => {
    renderHome();
    await screen.findByTestId("recent-empty");
    expect(screen.queryByTestId("recovered-diagrams")).toBeNull();
  });

  it("offers changes an earlier session left unsaved, by file name", async () => {
    recovery.list = [snapshot("/d/wing.json")];
    renderHome();
    expect(await screen.findByTestId("recovered-diagram")).toHaveTextContent("wing.json");
    expect(screen.getByTestId("recovered-diagrams")).toHaveAccessibleName("Unsaved changes");
    expect(screen.queryByText(/Prelude closed before/)).toBeNull();
  });

  it.each(["/d/wing.json", "C:\\models\\wing.json", "cloud:icloud:wing:rec-1", "bookmark:wing.json:opaque"])(
    "keeps recovery separate from a potentially newer %s", async (path) => {
      native.storage = true;
      native.saveDialog.mockResolvedValue(null);
      recovery.list = [snapshot(path)];
      recent.peek.mockResolvedValue({ path, content: '{"disciplines":[]}' });
      renderHome(() => {});
      await userEvent.click(await screen.findByRole("button", { name: "Restore a copy" }));
      await screen.findByTestId("diagram-page");
      expect(recent.peek).not.toHaveBeenCalled();
      expect(pageDiagram!.captureDocumentSnapshot()).toMatchObject({ filePath: null, suggestedName: "wing (recovered)" });
      await act(async () => { expect(await pageDiagram!.saveDocument()).toBeNull(); });
      expect(native.saveDialog).toHaveBeenCalledWith(expect.objectContaining({ defaultPath: "wing (recovered).json" }));
      expect(pageDiagram!.dirty).toBe(true);
      expect(pageDiagram!.n2Data!.disciplines.map((d) => d.id)).toEqual(["aero"]);
      // Carried into this session's snapshot before the old one goes.
      expect(recovery.write).toHaveBeenCalledWith(snapshot(path).diagram, null, "wing (recovered)");
      expect(recovery.discard).toHaveBeenCalledWith("old-session");
      expect(recovery.write.mock.invocationCallOrder[0]).toBeLessThan(recovery.discard.mock.invocationCallOrder[0]);
    },
  );

  it("keeps the copy name through another crash without adding a second suffix", async () => {
    recovery.list = [{ ...snapshot(null), suggestedName: "wing (recovered)" }];
    renderHome(() => {});
    await userEvent.click(await screen.findByRole("button", { name: "Restore a copy" }));
    await screen.findByTestId("diagram-page");
    expect(pageDiagram!.filePath).toBeNull();
    expect(pageDiagram!.captureDocumentSnapshot()?.suggestedName).toBe("wing (recovered)");
    expect(pageDiagram!.dirty).toBe(true);
  });

  it("installs the recovered document before source deletion starts and never replaces a later document", async () => {
    const entry = snapshot("/d/wing.json");
    const copies = new Map<string, DiagramJSON>([[entry.id, entry.diagram]]);
    const deletion = deferred<void>();
    const atDeletion: ReturnType<typeof context.captureDocumentSnapshot>[] = [];
    const dirtyAtDeletion: boolean[] = [];
    recovery.list = [entry];
    recovery.write.mockImplementation(async (diagram) => { copies.set("current-session", diagram); });
    recovery.discard.mockImplementation(async (id) => {
      // Context exposes synchronous snapshots even before React rerenders.
      atDeletion.push(context.captureDocumentSnapshot());
      dirtyAtDeletion.push(context.getDocumentState()!.dirty);
      await deletion.promise;
      copies.delete(id);
    });
    renderHome();
    fireEvent.click(await screen.findByRole("button", { name: "Restore a copy" }));
    await waitFor(() => expect(recovery.discard).toHaveBeenCalledWith(entry.id));
    expect(atDeletion[0]).not.toBeNull();
    expect(JSON.parse(atDeletion[0]!.content).disciplines).toMatchObject(entry.diagram.disciplines);
    expect(atDeletion[0]!.filePath).toBeNull();
    expect(dirtyAtDeletion).toEqual([true]);
    // Navigation must not wait for removal. Leaving the route now retains the
    // recovered document in context, even if another backup takes its slot.
    // React may commit the route after discard starts. Its promise is still held.
    expect(await screen.findByTestId("diagram-page")).toBeInTheDocument();
    act(() => go("/library"));
    expect(context.n2Data!.disciplines.map((d) => d.id)).toEqual(["aero"]);
    const accepted = context.captureDocumentSnapshot()!;
    const newer = new N2Data();
    act(() => {
      context.setN2Data(newer);
      context.markUnsaved();
      context.setFilePath("/d/newer.json");
    });
    const current = context.captureDocumentSnapshot()!;
    await recovery.write(JSON.parse(current.content), current.filePath);
    await act(async () => deletion.resolve());
    expect(copies.has(entry.id)).toBe(false);
    expect(copies.get("current-session")!.disciplines).toEqual([]);
    expect(JSON.parse(accepted.content).disciplines).toMatchObject(entry.diagram.disciplines);
    expect(context.n2Data).toBe(newer);
    expect(context.filePath).toBe("/d/newer.json");
    expect(context.revision).toBe(current.revision);
    expect(screen.getByTestId("library-page")).toBeInTheDocument();
  });

  it.each(["success", "failure"])("retains the source when Home leaves during a copy that ends in %s", async (outcome) => {
    const entry = snapshot(null);
    const copies = new Map<string, DiagramJSON>([[entry.id, entry.diagram]]);
    const copy = deferred<void>();
    recovery.list = [entry];
    recovery.write.mockImplementation(async (diagram) => { copies.set("current-session", diagram); });
    recovery.write.mockImplementationOnce(async (diagram) => {
      await copy.promise;
      copies.set("current-session", diagram);
    });
    renderHome();
    fireEvent.click(await screen.findByRole("button", { name: "Restore a copy" }));
    await waitFor(() => expect(recovery.write).toHaveBeenCalledTimes(1));
    act(() => go("/library"));
    const newer = new N2Data();
    act(() => {
      context.setN2Data(newer);
      context.markUnsaved();
      context.setFilePath("/d/newer.json");
      go("/");
    });
    const current = context.captureDocumentSnapshot()!;
    await act(async () => {
      if (outcome === "success") copy.resolve();
      else copy.reject(new Error("copy failed"));
    });
    // A later flush overwrites this session's only slot. Cancellation must
    // therefore retain the original, rather than depend on the carried copy.
    await recovery.write(JSON.parse(current.content), current.filePath);
    expect(copies.get("current-session")!.disciplines).toEqual([]);
    expect(copies.get(entry.id)).toEqual(entry.diagram);
    expect(recovery.discard).not.toHaveBeenCalled();
    expect(context.n2Data).toBe(newer);
    expect(context.filePath).toBe("/d/newer.json");
    expect(context.revision).toBe(current.revision);
    expect(screen.getByTestId("home-root")).toBeInTheDocument();
    expect(screen.queryByTestId("error-dialog")).toBeNull();
  });

  it("restores in memory without deleting the source when carrying forward fails", async () => {
    recovery.list = [snapshot(null)];
    recovery.write.mockRejectedValueOnce(new Error("storage full"));
    renderHome(() => {});
    fireEvent.click(await screen.findByRole("button", { name: "Restore a copy" }));
    await screen.findByTestId("diagram-page");
    expect(pageDiagram!.n2Data!.disciplines.map((d) => d.id)).toEqual(["aero"]);
    expect(pageDiagram!.dirty).toBe(true);
    expect(recovery.discard).not.toHaveBeenCalled();
  });

  it("keeps the restored document when source deletion fails", async () => {
    recovery.list = [snapshot(null)];
    recovery.discard.mockRejectedValueOnce(new Error("removal failed"));
    renderHome(() => {});
    fireEvent.click(await screen.findByRole("button", { name: "Restore a copy" }));
    await screen.findByTestId("diagram-page");
    expect(pageDiagram!.n2Data!.disciplines.map((d) => d.id)).toEqual(["aero"]);
    expect(pageDiagram!.dirty).toBe(true);
    expect(screen.queryByTestId("error-dialog")).toBeNull();
  });

  it("retains the source and current document if recovery diagnostics fail", async () => {
    recovery.list = [snapshot(null)];
    const dropped = vi.spyOn(diagnostics, "droppedConnections").mockImplementationOnce(() => { throw new Error("diagnostics failed"); });
    try {
      renderHome();
      const before = context.captureDocumentSnapshot();
      fireEvent.click(await screen.findByRole("button", { name: "Restore a copy" }));
      await screen.findByTestId("error-dialog");
      expect(context.captureDocumentSnapshot()).toEqual(before);
      expect(recovery.discard).not.toHaveBeenCalled();
      expect(screen.getByTestId("home-root")).toBeInTheDocument();
    } finally { dropped.mockRestore(); }
  });

  it("discards only after confirming", async () => {
    recovery.list = [snapshot(null)];
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    renderHome();
    const discard = await screen.findByRole("button", { name: "Discard" });
    await userEvent.click(discard);
    expect(recovery.discard).not.toHaveBeenCalled();
    await userEvent.click(discard);
    expect(recovery.discard).toHaveBeenCalledWith("old-session");
    expect(screen.queryByTestId("recovered-diagrams")).toBeNull();
    confirm.mockRestore();
  });

  it("asks the shell's own Discard / Cancel alert where it has one", async () => {
    recovery.list = [snapshot("/work/Specimen.json")];
    const confirm = vi.spyOn(window, "confirm");
    native.dialog = true;
    native.ask.mockResolvedValueOnce("cancel").mockResolvedValueOnce("discard");
    try {
      renderHome();
      const discard = await screen.findByRole("button", { name: "Discard" });
      await userEvent.click(discard);
      expect(native.ask).toHaveBeenCalledWith({ kind: "discardRecovery", name: "Specimen" });
      expect(recovery.discard).not.toHaveBeenCalled();
      await userEvent.click(discard);
      expect(recovery.discard).toHaveBeenCalledWith("old-session");
      expect(confirm).not.toHaveBeenCalled();
    } finally { native.dialog = false; native.ask.mockReset(); confirm.mockRestore(); }
  });

  it("falls back to the confirm when the shell cannot show its alert", async () => {
    recovery.list = [snapshot(null)];
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(true);
    native.dialog = true;
    native.ask.mockResolvedValueOnce(null);
    try {
      renderHome();
      await userEvent.click(await screen.findByRole("button", { name: "Discard" }));
      expect(confirm).toHaveBeenCalledOnce();
      expect(recovery.discard).toHaveBeenCalledWith("old-session");
    } finally { native.dialog = false; native.ask.mockReset(); confirm.mockRestore(); }
  });
});

describe("Home", () => {
  it("leaves the app's name to the window title bar", () => {
    renderHome();
    // The rail opens on the actions. A wordmark here would only repeat what the
    // title bar already says, at the top of the screen where the offer goes.
    expect(screen.queryByRole("heading", { name: "Prelude" })).toBeNull();
    expect(screen.queryByText("N2 Diagram Editor")).toBeNull();
  });

  it("renders New and Open buttons", () => {
    renderHome();
    expect(screen.getByRole("button", { name: "New" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open" })).toBeInTheDocument();
  });

  it("clicking New navigates to /diagram with a non-null N2Data", async () => {
    let capturedData: unknown = "not-set";
    renderHome((data) => { capturedData = data; });
    await userEvent.click(screen.getByRole("button", { name: "New" }));
    expect(screen.getByTestId("diagram-page")).toBeInTheDocument();
    expect(capturedData).not.toBeNull();
    expect(capturedData).toHaveProperty("disciplines");
  });

  it("starts a tutorial from its row, on its practice diagram, untitled and unchanged", async () => {
    let capturedData: unknown = null;
    renderHome((data) => { capturedData = data; });
    expect(screen.getByRole("group", { name: "Tutorials" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Editor Tour" }));
    expect(screen.getByTestId("diagram-page")).toBeInTheDocument();
    expect(currentTour()).toEqual({ id: "editor", automatic: false });
    expect(context.isTutorial).toBe(true);
    const names = (capturedData as N2Data).disciplines.map((d) => d.name);
    expect(names).toEqual(["Optimizer", "Multidisciplinary Analysis", "Performance"]);
    expect(pageDiagram?.filePath).toBeNull();
    expect(pageDiagram?.dirty).toBe(false);
  });

  it("lists a row for every tutorial", () => {
    renderHome();
    const group = screen.getByRole("group", { name: "Tutorials" });
    expect(group.querySelectorAll("button")).toHaveLength(TUTORIALS.length);
  });

  it("forgets a tutorial that was never shown once Home is visited again", () => {
    requestTour("editor");
    renderHome();
    expect(currentTour()).toBeNull();
  });

  it("Cmd+, goes to the settings page", () => {
    renderHome();
    fireEvent.keyDown(document, { key: ",", metaKey: true });
    expect(screen.getByTestId("settings-page")).toBeInTheDocument();
  });

  it("opens settings from the rail", async () => {
    renderHome();
    await userEvent.click(screen.getByRole("button", { name: "Settings" }));
    expect(screen.getByTestId("settings-page")).toBeInTheDocument();
  });

  it("names the settings chord on the tooltip, as the rows above do", () => {
    renderHome();
    const settings = screen.getByRole("button", { name: "Settings" });
    expect(settings).toHaveAttribute("title", "Settings (Ctrl+,)");
    expect(settings).toHaveAttribute("aria-keyshortcuts", "Control+,");
  });

  it("describes the empty shelf and actions to screen readers", async () => {
    renderHome();
    const empty = await screen.findByTestId("recent-empty");
    expect(empty).toHaveTextContent("No recent diagrams");
    expect(screen.getByRole("button", { name: "New" })).toHaveAccessibleDescription("Start a blank diagram");
    expect(screen.getByRole("button", { name: "Open" })).toHaveAccessibleDescription("Open a saved diagram");
    expect(screen.queryByTestId("recent-files")).toBeNull();
  });

  it("opens a saveable copy of the wing without starting a tutorial", async () => {
    renderHome(() => {});
    await userEvent.click(await screen.findByRole("button", { name: "Open editable wing example" }));
    await screen.findByTestId("diagram-page");
    expect(currentTour()).toBeNull();
    expect(pageDiagram!.n2Data?.findElement("aero")?.name).toBe("Aerodynamics");
    expect(pageDiagram!.captureDocumentSnapshot()).toMatchObject({ filePath: null, suggestedName: "Aerostructural wing" });
    expect(pageDiagram!.dirty).toBe(false);
    act(() => pageDiagram!.addElement("New", "new", "explicit"));
    expect(pageDiagram!.dirty).toBe(true);
    act(() => pageDiagram!.setN2Data(new N2Data()));
    expect(pageDiagram!.captureDocumentSnapshot()?.suggestedName).toBeUndefined();
  });

  it("clicking Open triggers file input", async () => {
    renderHome();
    const fileInput = screen.getByTestId("file-input") as HTMLInputElement;
    expect(fileInput).toHaveAccessibleName("Open a diagram file");
    const clickSpy = vi.spyOn(fileInput, "click");
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    expect(clickSpy).toHaveBeenCalled();
  });

  it("selecting a valid JSON file navigates to /diagram", async () => {
    renderHome();
    const fileInput = screen.getByTestId("file-input");

    const validJson = JSON.stringify({
      disciplines: [
        { id: "a", name: "A", type: "explicit", inputs: ["x"], outputs: ["y"] },
      ],
    });
    const file = new File([validJson], "test.json", { type: "application/json" });

    await userEvent.upload(fileInput, file);

    await waitFor(() => {
      expect(screen.getByTestId("diagram-page")).toBeInTheDocument();
    });
  });

  it("hands what mdo-n2 repaired on the way in to the editor", async () => {
    function WarningsSpy() {
      const { openWarnings } = useDiagram();
      return <output data-testid="open-warnings">{JSON.stringify(openWarnings)}</output>;
    }
    render(
      <MemoryRouter initialEntries={["/"]}>
        <ThemeProvider>
          <DiagramStyleProvider>
            <DiagramProvider>
              <NavigationProvider><Routes>
                <Route path="/" element={<Home />} />
                <Route path="/diagram" element={<WarningsSpy />} />
              </Routes></NavigationProvider>
            </DiagramProvider>
          </DiagramStyleProvider>
        </ThemeProvider>
      </MemoryRouter>,
    );
    const json = JSON.stringify({
      disciplines: [{ id: "a", name: "A", type: "explicit", outputs: ["y"] }],
      connections: [{ source: "a.y", sink: "gone.y" }],
    });
    await userEvent.upload(screen.getByTestId("file-input"), new File([json], "broken.json", { type: "application/json" }));
    await waitFor(() => expect(screen.getByTestId("open-warnings")).toHaveTextContent("Target element 'gone' not found"));
  });

  it("explains an invalid diagram in a dialog rather than an alert", async () => {
    const alertSpy = vi.spyOn(window, "alert").mockImplementation(() => {});
    renderHome();
    const fileInput = screen.getByTestId("file-input");

    const invalidJson = JSON.stringify({ disciplines: [] });
    const file = new File([invalidJson], "bad.json", { type: "application/json" });

    await userEvent.upload(fileInput, file);

    await waitFor(() => {
      expect(screen.getByTestId("error-dialog")).toBeInTheDocument();
    });
    expect(screen.getByText("Not a diagram")).toBeInTheDocument();
    expect(screen.getByText(/“bad.json”/)).toBeInTheDocument();
    // The validator's own wording is kept as detail, not as the headline.
    expect(screen.getByTestId("error-dialog-detail")).toBeInTheDocument();
    expect(alertSpy).not.toHaveBeenCalled();

    // Should still be on home page
    expect(screen.getByRole("button", { name: "New" })).toBeInTheDocument();
    alertSpy.mockRestore();
  });

  it.each(["top-level", "nested"])("identifies a bad %s connection path in valid JSON", async (location) => {
    renderHome();
    const connections = [{ source: "aero", sink: "struct.lift" }];
    const json = JSON.stringify({
      disciplines: [
        { id: "aero", name: "Aero", type: "explicit", ...(location === "nested" && { connections }) },
        { id: "struct", name: "Structure", type: "explicit" },
      ],
      ...(location === "top-level" && { connections }),
    });
    await userEvent.upload(screen.getByTestId("file-input"), new File([json], "wing.json", { type: "application/json" }));

    expect(await screen.findByTestId("error-dialog")).toHaveTextContent("“wing.json” is not a valid N2 diagram.");
    expect(screen.getByTestId("error-dialog-detail")).toHaveTextContent("Invalid dotted path 'aero'");
    expect(screen.getByTestId("error-dialog-detail")).toHaveTextContent("element.variable");
    expect(screen.queryByTestId("diagram-page")).toBeNull();
  });

  it("explains malformed JSON in a dialog", async () => {
    const alertSpy = vi.spyOn(window, "alert").mockImplementation(() => {});
    renderHome();
    const fileInput = screen.getByTestId("file-input");

    const file = new File(["not json at all"], "bad.json", { type: "application/json" });

    await userEvent.upload(fileInput, file);

    await waitFor(() => {
      expect(screen.getByText("Could not read file")).toBeInTheDocument();
    });
    expect(alertSpy).not.toHaveBeenCalled();
    alertSpy.mockRestore();
  });

  it("dismisses the error dialog and leaves shortcuts alone while it is up", async () => {
    renderHome();
    const file = new File(["not json at all"], "bad.json", { type: "application/json" });
    await userEvent.upload(screen.getByTestId("file-input"), file);
    await waitFor(() => expect(screen.getByTestId("error-dialog")).toBeInTheDocument());

    // A page shortcut must not fire behind the modal.
    fireEvent.keyDown(document, { key: "l", metaKey: true });
    expect(screen.queryByTestId("library-page")).toBeNull();

    await userEvent.click(screen.getByTestId("error-dialog-dismiss"));
    expect(screen.queryByTestId("error-dialog")).toBeNull();
  });
});

describe("Home recent files", () => {
  const RECENT = "/Users/u/diagrams/wing.json";

  beforeEach(() => {
    recent.list = [RECENT];
    recent.read.mockReset();
    recent.remove.mockReset().mockResolvedValue(undefined);
  });

  const clickRecent = async () => {
    const entry = await screen.findByRole("button", { name: /wing\.json/ });
    await userEvent.click(entry);
  };

  it("opens a recent diagram without any further confirmation", async () => {
    const content = JSON.stringify({
      disciplines: [{ id: "a", name: "A", type: "explicit", inputs: ["x"], outputs: ["y"] }],
    });
    recent.read.mockResolvedValue({ path: RECENT, content });

    renderHome();
    await clickRecent();

    await waitFor(() => expect(screen.getByTestId("diagram-page")).toBeInTheDocument());
    expect(recent.read).toHaveBeenCalledWith(RECENT);
  });

  it("drops an entry whose file is gone and explains why", async () => {
    recent.read.mockResolvedValue(null);

    renderHome();
    await clickRecent();

    await waitFor(() => expect(screen.getByText(/wing\.json.* could not be found\./)).toBeInTheDocument());
    // The pruning is shown by the list, not spelled out in the message.
    expect(recent.remove).toHaveBeenCalledWith(RECENT);

    await userEvent.click(screen.getByTestId("error-dialog-dismiss"));
    expect(screen.queryByRole("button", { name: /wing\.json/ })).toBeNull();
  });

  it("drops an entry that fails to read, keeping the host's message as detail", async () => {
    recent.read.mockRejectedValue(new Error("EACCES: permission denied"));

    renderHome();
    await clickRecent();

    await waitFor(() => expect(screen.getByText("Could not open file")).toBeInTheDocument());
    expect(screen.getByTestId("error-dialog-detail")).toHaveTextContent("EACCES: permission denied");
    expect(recent.remove).toHaveBeenCalledWith(RECENT);

    await userEvent.click(screen.getByTestId("error-dialog-dismiss"));
    expect(screen.queryByRole("button", { name: /wing\.json/ })).toBeNull();
  });

  // A cloud that could not be reached says nothing about the diagram itself.
  it("keeps a cloud entry whose cloud could not be reached", async () => {
    const CLOUD = "cloud:icloud:Wing:rec-1";
    cloud.providers = ["icloud"];
    cloud.accounts = { icloud: { status: "signedIn" } };
    recent.list = [CLOUD];
    recent.read.mockRejectedValue(new CloudError("failed", "The network is unreachable."));

    renderHome();
    await userEvent.click(await screen.findByRole("button", { name: /Wing/ }));

    await waitFor(() => expect(screen.getByText("Could not open file")).toBeInTheDocument());
    expect(recent.remove).not.toHaveBeenCalled();

    await userEvent.click(screen.getByTestId("error-dialog-dismiss"));
    expect(screen.getByRole("button", { name: /Wing/ })).toBeInTheDocument();
  });

  it("shows the shelf instead of the empty invitation once there is an entry", async () => {
    recent.read.mockResolvedValue(null);
    renderHome();

    expect(await screen.findByTestId("recent-files")).toBeInTheDocument();
    expect(screen.queryByTestId("recent-empty")).toBeNull();
  });

  it("keeps an entry that opens but holds an invalid diagram", async () => {
    recent.read.mockResolvedValue({ path: RECENT, content: JSON.stringify({ disciplines: [] }) });

    renderHome();
    await clickRecent();

    await waitFor(() => expect(screen.getByText("Not a diagram")).toBeInTheDocument());
    // The file is there and readable — only its contents are wrong, so it stays.
    expect(recent.remove).not.toHaveBeenCalled();

    await userEvent.click(screen.getByTestId("error-dialog-dismiss"));
    expect(screen.getByRole("button", { name: /wing\.json/ })).toBeInTheDocument();
  });
});

describe("Home library entry point", () => {
  it("offers a Library action alongside New and Open", () => {
    renderHome();
    expect(screen.getByRole("button", { name: "Library" })).toHaveAccessibleDescription("Element types and saved groups");
    expect(screen.getByText("Element types and saved groups")).toHaveClass("sr-only");
  });

  it("opens the element library when clicked", async () => {
    renderHome();
    await userEvent.click(screen.getByRole("button", { name: "Library" }));
    expect(screen.getByTestId("library-page")).toBeInTheDocument();
  });

  it("opens the element library on the action chord", async () => {
    renderHome();
    fireEvent.keyDown(document, { key: "l", metaKey: true });
    await waitFor(() => expect(screen.getByTestId("library-page")).toBeInTheDocument());
  });
});

describe("Home shortcuts", () => {
  it("starts a diagram on the action chord, on either keyboard", () => {
    renderHome();
    fireEvent.keyDown(document, { key: "n", metaKey: true });
    expect(screen.getByTestId("diagram-page")).toBeInTheDocument();
  });

  it("takes Ctrl for the same chord, so one build serves every platform", () => {
    renderHome();
    fireEvent.keyDown(document, { key: "l", ctrlKey: true });
    expect(screen.getByTestId("library-page")).toBeInTheDocument();
  });

  it("opens a file on the action chord", async () => {
    renderHome();
    const clickSpy = vi.spyOn(screen.getByTestId("file-input") as HTMLInputElement, "click");
    fireEvent.keyDown(document, { key: "o", metaKey: true });
    await waitFor(() => expect(clickSpy).toHaveBeenCalled());
  });

  // The bare letters used to be the shortcuts. They are not any more: a stray
  // keypress on a page with nothing to type into should do nothing at all.
  it.each(["n", "o", "l"])("leaves the bare %s alone", (key) => {
    renderHome();
    fireEvent.keyDown(document, { key });
    expect(screen.queryByTestId("diagram-page")).toBeNull();
    expect(screen.queryByTestId("library-page")).toBeNull();
  });

  it("leaves the Shift combination to whatever else may claim it", () => {
    renderHome();
    fireEvent.keyDown(document, { key: "n", metaKey: true, shiftKey: true });
    expect(screen.queryByTestId("diagram-page")).toBeNull();
  });

  // Settings is its own route now, so Home unmounts along with its shortcuts
  // rather than listening from behind a dialog.
  it("does not fire once settings has taken the screen", async () => {
    renderHome();
    await userEvent.click(screen.getByRole("button", { name: "Settings" }));
    fireEvent.keyDown(document, { key: "n", metaKey: true });
    expect(screen.queryByTestId("diagram-page")).toBeNull();
    expect(screen.getByTestId("settings-page")).toBeInTheDocument();
  });

  // The rail says what each row does; the chord is on the tooltip, where it is
  // read once rather than sitting in the row forever.
  it("keeps the chord off the row and on its tooltip", () => {
    renderHome();
    const row = screen.getByRole("button", { name: "New" });
    expect(row.querySelector("kbd")).toBeNull();
    expect(row).toHaveAttribute("title", "New (Ctrl+N)");
    expect(row).toHaveAttribute("aria-keyshortcuts", "Control+N");
  });

  // The tooltip has to name the key the hands can find, so the rail is
  // rendered once per keyboard rather than trusting whichever one jsdom is.
  it("names the modifier the platform in hand actually has", () => {
    const setPlatform = (value: string) =>
      Object.defineProperty(navigator, "platform", { value, configurable: true });

    setPlatform("MacIntel");
    renderHome();
    expect(screen.getByRole("button", { name: "New" })).toHaveAttribute("title", "New (⌘N)");
    expect(screen.getByRole("button", { name: "Open" })).toHaveAttribute("title", "Open (⌘O)");
    expect(screen.getByRole("button", { name: "Library" })).toHaveAttribute("title", "Library (⌘L)");
    expect(screen.getByRole("button", { name: "New" })).toHaveAttribute("aria-keyshortcuts", "Meta+N");

    cleanup();
    setPlatform("Win32");
    renderHome();
    expect(screen.getByRole("button", { name: "New" })).toHaveAttribute("title", "New (Ctrl+N)");
    expect(screen.getByRole("button", { name: "Open" })).toHaveAttribute("title", "Open (Ctrl+O)");
    expect(screen.getByRole("button", { name: "Library" })).toHaveAttribute("title", "Library (Ctrl+L)");
    setPlatform("");
  });
});

describe("Home cloud shelf", () => {
  beforeEach(() => {
    cloud.providers = ["icloud"];
    cloud.accounts = { icloud: { status: "signedIn" } };
    recent.remove.mockClear();
  });

  // A cloud is connected in Settings. Until it is, Home shows nothing of it:
  // no shelf, no sign-in, and none of its diagrams in Recent.
  it.each([
    ["signed out", { icloud: { status: "signedOut" as const } }],
    ["unavailable", { icloud: { status: "unavailable" as const } }],
    ["not answered yet", {}],
  ])("shows nothing of a cloud that is %s", async (_state, accounts) => {
    cloud.accounts = accounts;
    recent.list = ["cloud:icloud:Wing:rec-1", "/Users/ada/tail.json"];
    recent.peek.mockResolvedValue(null);
    renderHome();

    expect(await screen.findByRole("button", { name: /tail\.json/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Wing/ })).toBeNull();
    expect(screen.queryByTestId("cloud-shelf-stub")).toBeNull();
    expect(screen.queryByRole("button", { name: /sign in/i })).toBeNull();
    // Hidden, not forgotten: it comes back when the cloud does.
    expect(recent.remove).not.toHaveBeenCalled();
  });

  it("shows the empty invitation when a signed-out cloud's diagrams are all Recent holds", async () => {
    cloud.accounts = { icloud: { status: "signedOut" } };
    recent.list = ["cloud:icloud:Wing:rec-1"];
    renderHome();
    expect(await screen.findByTestId("recent-empty")).toBeInTheDocument();
  });

  it("shows the shelf and the cloud's recent diagrams once it is connected", async () => {
    recent.list = ["cloud:icloud:Wing:rec-1"];
    recent.peek.mockResolvedValue(null);
    renderHome();
    expect(await screen.findByRole("button", { name: /Wing/ })).toBeInTheDocument();
    expect(screen.getByTestId("cloud-shelf-stub")).toBeInTheDocument();
  });

  it("drops a deleted cloud diagram from Recent, under whatever name Recent knew it by", async () => {
    const stale = "cloud:icloud:Old%20Wing:rec-1";
    recent.list = [stale, "/Users/ada/tail.json"];
    recent.peek.mockResolvedValue(null);
    cloud.deleted = "cloud:icloud:Wing:rec-1";
    renderHome();

    expect(await screen.findByRole("button", { name: /Old Wing/ })).toBeInTheDocument();
    await userEvent.click(screen.getByTestId("cloud-shelf-stub"));

    expect(recent.remove).toHaveBeenCalledWith(stale);
    expect(screen.queryByRole("button", { name: /Old Wing/ })).toBeNull();
    expect(screen.getByRole("button", { name: /tail\.json/ })).toBeInTheDocument();
  });

  it("leaves Recent alone when the deleted diagram is not on it", async () => {
    recent.list = ["/Users/ada/tail.json"];
    recent.peek.mockResolvedValue(null);
    cloud.deleted = "cloud:icloud:Wing:rec-9";
    renderHome();

    await userEvent.click(await screen.findByTestId("cloud-shelf-stub"));
    expect(recent.remove).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /tail\.json/ })).toBeInTheDocument();
  });
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
const diagram = JSON.stringify({ disciplines: [{ id: "loaded", name: "Loaded", type: "explicit" }] });
const recovered = {
  id: "old-session", version: 1, savedAt: "2026-10-01T12:00:00.000Z", filePath: "/d/recovered.json",
  diagram: { disciplines: [{ id: "recovered", name: "Recovered", type: "explicit" as const }] },
};

describe("Home operation guards", () => {
  it.each(["picker error", "invalid content"])("blocks all command paths during %s modal and restores availability on dismissal", async (failure) => {
    native.storage = true;
    recent.list = ["/d/recent.json"];
    recovery.list = [recovered];
    if (failure === "picker error") recent.open.mockRejectedValue(new Error("read denied"));
    else recent.open.mockResolvedValue({ path: "/d/bad.json", content: "not json" });
    renderHome();
    await screen.findByRole("button", { name: /recent.json/ });
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    await screen.findByTestId("error-dialog");
    for (const name of ["New", "Open", "Library", "Settings"]) expect(screen.getByRole("button", { name })).toBeDisabled();
    act(() => {
      for (const key of ["n", "o", "l", ","]) fireEvent.keyDown(document, { key, ctrlKey: true });
      fireEvent.click(screen.getByRole("button", { name: /recent.json/ }));
      fireEvent.click(screen.getByRole("button", { name: "Restore a copy" }));
      fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    });
    expect(recent.open).toHaveBeenCalledTimes(1);
    expect(recent.read).not.toHaveBeenCalled();
    expect(recovery.write).not.toHaveBeenCalled();
    expect(screen.queryByTestId("diagram-page")).toBeNull();
    expect(screen.getByTestId("error-dialog").closest("[data-testid=home-root]")).toBe(screen.getByTestId("home-root"));
    fireEvent.click(screen.getByTestId("error-dialog-dismiss"));
    await waitFor(() => expect(screen.getByRole("button", { name: "New" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "New" }));
    expect(screen.getByTestId("diagram-page")).toBeInTheDocument();
  });

  it("guards same-tick DOM and keyboard actions while a file dialog is pending", async () => {
    native.storage = true;
    const pending = deferred<null>();
    recent.open.mockReturnValue(pending.promise);
    renderHome();
    const open = screen.getByRole("button", { name: "Open" });
    act(() => {
      fireEvent.click(open);
      fireEvent.click(open);
      fireEvent.keyDown(document, { key: "n", ctrlKey: true });
      fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    });
    expect(recent.open).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "New" })).toBeDisabled();
    await act(async () => pending.resolve(null));
    expect(screen.getByRole("button", { name: "New" })).toBeEnabled();
  });

  it.each(["open", "recent"])("ignores late %s completion after leaving Home and returning to a fresh visit", async (kind) => {
    native.storage = true;
    const pending = deferred<{ path: string; content: string } | null>();
    recent.open.mockReturnValue(pending.promise);
    recent.read.mockReturnValue(pending.promise);
    recent.peek.mockReturnValue(pending.promise);
    recent.list = ["/d/recent.json"];
    recovery.list = [recovered];
    renderHome();
    await screen.findByRole("button", { name: /recent.json/ });
    if (kind === "open") fireEvent.click(screen.getByRole("button", { name: "Open" }));
    if (kind === "recent") fireEvent.click(await screen.findByRole("button", { name: /recent.json/ }));
    act(() => go("/library"));
    const documentBefore = new N2Data();
    act(() => {
      context.setN2Data(documentBefore);
      context.setFilePath("/d/current.json");
    });
    const revisionBefore = context.revision;
    act(() => go("/"));
    await screen.findByRole("button", { name: /recent.json/ });
    await act(async () => pending.resolve({ path: "/d/stale.json", content: diagram }));
    expect(screen.queryByTestId("diagram-page")).toBeNull();
    expect(context.n2Data).toBe(documentBefore);
    expect(context.filePath).toBe("/d/current.json");
    expect(context.revision).toBe(revisionBefore);
    expect(recovery.write).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    expect(screen.getByTestId("settings-page")).toBeInTheDocument();
  });

  it("ignores a browser FileReader completion after leaving Home", async () => {
    renderHome();
    let reader: FileReader | undefined;
    const read = vi.spyOn(FileReader.prototype, "readAsText").mockImplementation(function (this: FileReader) { reader = this; });
    fireEvent.change(screen.getByTestId("file-input"), { target: { files: [new File([diagram], "stale.json")] } });
    const before = context.n2Data;
    act(() => go("/library"));
    Object.defineProperty(reader!, "result", { value: diagram });
    act(() => reader!.onload!(new ProgressEvent("load") as ProgressEvent<FileReader>));
    expect(screen.getByTestId("library-page")).toBeInTheDocument();
    expect(context.n2Data).toBe(before);
    read.mockRestore();
  });

  it.each([
    { key: ",", metaKey: true, shiftKey: true },
    { key: ",", ctrlKey: true, altKey: true },
    { key: "n", ctrlKey: true, repeat: true },
    { key: "n", metaKey: true, isComposing: true },
  ])("preserves standard keyboard checks for %j", (event) => {
    renderHome();
    fireEvent.keyDown(document, event);
    expect(screen.getByTestId("home-root")).toBeInTheDocument();
  });
});

describe("Home on first launch", () => {
  beforeEach(() => localStorage.clear());

  it("starts the first-run tutorial by itself, offering Skip, and only once", async () => {
    renderHome(() => {});
    expect(await screen.findByTestId("diagram-page")).toBeInTheDocument();
    expect(currentTour()).toEqual({ id: "start", automatic: true });
    expect(context.isTutorial).toBe(true);
    expect(firstRunTutorialSeen()).toBe(true);
    cleanup();
    requestTour("editor");
    renderHome();
    await screen.findByTestId("recent-empty");
    // Visiting Home again ends the request and starts nothing
    expect(currentTour()).toBeNull();
    expect(screen.queryByTestId("diagram-page")).toBeNull();
  });

  it("waits while unsaved changes from an earlier session are offered", async () => {
    recovery.list = [{
      id: "old-session",
      version: 1,
      savedAt: "2026-10-01T12:00:00.000Z",
      filePath: null,
      diagram: { disciplines: [{ id: "aero", name: "Aero", type: "explicit" as const }] },
    }];
    renderHome();
    await screen.findByTestId("recovered-diagram");
    expect(currentTour()).toBeNull();
    expect(firstRunTutorialSeen()).toBe(false);
  });
});
