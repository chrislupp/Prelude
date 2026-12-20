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
import { ThemeProvider, useTheme } from "../context/ThemeContext";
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

// The side strip an iPhone Duo keeps for its bars; null on every other host.
const bars = vi.hoisted(() => ({
  strip: null as null | { side: "left" | "right"; systemTop: number | null; systemBottom: number | null },
}));
vi.mock("../hooks/useBarStrip", () => ({ useBarStrip: () => bars.strip }));

const native = vi.hoisted(() => ({ capable: false, storage: false, mount: vi.fn(), dialog: false, ask: vi.fn() }));
vi.mock("../utils/desktop", async (importOriginal) => ({
  ...await importOriginal<typeof import("../utils/desktop")>(),
  cloudProviders: () => cloud.providers,
  canMountHomeControls: () => native.capable,
  mountHomeControls: native.mount,
  hasFileStorage: () => native.storage,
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
import type { NativeHomeControlsCallbacks, NativeHomeControlsSession, NativeHomePresentation } from "../utils/desktop";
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
let themeContext: ReturnType<typeof useTheme>;
let go: ReturnType<typeof useNavigate>;
function ContextProbe() {
  context = useDiagram();
  themeContext = useTheme();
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
  native.capable = false;
  native.storage = false;
  native.mount.mockReset();
  recent.open.mockReset();
  recent.read.mockReset();
  recent.remove.mockReset().mockResolvedValue(undefined);
  bars.strip = null;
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

  it("restores into the file it came from, with the changes still unsaved", async () => {
    recovery.list = [snapshot("/d/wing.json")];
    recent.peek.mockResolvedValue({ path: "/d/wing.json", content: "{}" });
    renderHome(() => {});
    await userEvent.click(await screen.findByRole("button", { name: "Restore" }));
    await screen.findByTestId("diagram-page");
    expect(pageDiagram!.filePath).toBe("/d/wing.json");
    expect(pageDiagram!.dirty).toBe(true);
    expect(pageDiagram!.n2Data!.disciplines.map((d) => d.id)).toEqual(["aero"]);
    // Carried into this session's snapshot before the old one goes.
    expect(recovery.write).toHaveBeenCalledWith(snapshot("/d/wing.json").diagram, "/d/wing.json");
    expect(recovery.discard).toHaveBeenCalledWith("old-session");
    expect(recovery.write.mock.invocationCallOrder[0]).toBeLessThan(recovery.discard.mock.invocationCallOrder[0]);
  });

  it("restores as untitled when the original file is gone", async () => {
    recovery.list = [snapshot("/d/wing.json")];
    recent.peek.mockResolvedValue(null);
    renderHome(() => {});
    await userEvent.click(await screen.findByRole("button", { name: "Restore" }));
    await screen.findByTestId("diagram-page");
    expect(pageDiagram!.filePath).toBeNull();
    expect(pageDiagram!.dirty).toBe(true);
  });

  it("installs the recovered document before source deletion starts and never replaces a later document", async () => {
    const entry = snapshot("/d/wing.json");
    const copies = new Map<string, DiagramJSON>([[entry.id, entry.diagram]]);
    const deletion = deferred<void>();
    const atDeletion: ReturnType<typeof context.captureDocumentSnapshot>[] = [];
    const dirtyAtDeletion: boolean[] = [];
    recovery.list = [entry];
    recent.peek.mockResolvedValue({ path: entry.filePath, content: "{}" });
    recovery.write.mockImplementation(async (diagram) => { copies.set("current-session", diagram); });
    recovery.discard.mockImplementation(async (id) => {
      // Context exposes synchronous snapshots even before React rerenders.
      atDeletion.push(context.captureDocumentSnapshot());
      dirtyAtDeletion.push(context.getDocumentState()!.dirty);
      await deletion.promise;
      copies.delete(id);
    });
    renderHome();
    fireEvent.click(await screen.findByRole("button", { name: "Restore" }));
    await waitFor(() => expect(recovery.discard).toHaveBeenCalledWith(entry.id));
    expect(atDeletion[0]).not.toBeNull();
    expect(JSON.parse(atDeletion[0]!.content).disciplines).toMatchObject(entry.diagram.disciplines);
    expect(atDeletion[0]!.filePath).toBe(entry.filePath);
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
    fireEvent.click(await screen.findByRole("button", { name: "Restore" }));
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
    fireEvent.click(await screen.findByRole("button", { name: "Restore" }));
    await screen.findByTestId("diagram-page");
    expect(pageDiagram!.n2Data!.disciplines.map((d) => d.id)).toEqual(["aero"]);
    expect(pageDiagram!.dirty).toBe(true);
    expect(recovery.discard).not.toHaveBeenCalled();
  });

  it("keeps the restored document when source deletion fails", async () => {
    recovery.list = [snapshot(null)];
    recovery.discard.mockRejectedValueOnce(new Error("removal failed"));
    renderHome(() => {});
    fireEvent.click(await screen.findByRole("button", { name: "Restore" }));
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
      fireEvent.click(await screen.findByRole("button", { name: "Restore" }));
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

  it("offers no tutorials in a phone's slim row", () => {
    bars.strip = { side: "right", systemTop: null, systemBottom: null };
    renderHome();
    expect(screen.queryByRole("group", { name: "Tutorials" })).toBeNull();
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

  it("uses one empty shelf message and describes the actions to screen readers", async () => {
    renderHome();
    const empty = await screen.findByTestId("recent-empty");
    expect(empty).toHaveTextContent(/^No recent diagrams$/);
    expect(screen.getByRole("button", { name: "New" })).toHaveAccessibleDescription("Start a blank diagram");
    expect(screen.getByRole("button", { name: "Open" })).toHaveAccessibleDescription("Open a saved diagram");
    expect(screen.queryByTestId("recent-files")).toBeNull();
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

// Folded, the iPhone Duo keeps a strip down one side for its bars
describe("Home in the system's side strip", () => {
  beforeEach(() => {
    bars.strip = null;
  });

  it("stands the actions in the strip as icons", async () => {
    bars.strip = { side: "right", systemTop: 150, systemBottom: 0 };
    renderHome();
    const top = screen.getByTestId("home-strip-top");
    expect(top.style.right).toBe("4px");
    expect(top.style.top).toBe("158px");
    expect(Array.from(top.querySelectorAll("button")).map((b) => b.getAttribute("aria-label"))).toEqual(["New", "Open", "Library"]);
    expect(top.textContent).toBe("");
    // The rail gives way to it, at any width
    expect(screen.getByRole("navigation").closest("aside")).toHaveClass("hidden");
    await userEvent.click(screen.getByTestId("home-strip-bottom").querySelector("button")!);
    expect(screen.getByTestId("settings-page")).toBeInTheDocument();
  });

  // The unfolded display in portrait has no strip of its own
  it("keeps the row where the app would only be drawing the strip itself", () => {
    bars.strip = { side: "right", systemTop: null, systemBottom: null };
    renderHome();
    expect(screen.queryByTestId("home-strip-top")).toBeNull();
    // One slim row below `md`: the actions side by side, without their hints
    expect(screen.getByRole("navigation")).toHaveClass("max-md:flex");
    expect(screen.getByText("Start a blank diagram")).toHaveClass("max-md:hidden");
    expect(screen.getByTestId("home-shelf")).toHaveClass("max-md:safe-pl", "md:safe-pt");
  });

  // Every other host: the column stacks above the page
  it("leaves the column as it is where no strip is reported", () => {
    renderHome();
    const nav = screen.getByRole("navigation");
    expect(nav).toHaveClass("grid", "grid-cols-1", "sm:grid-cols-3", "md:grid-cols-1");
    expect(nav.className).not.toContain("max-md:");
    expect(nav.closest("aside")).toHaveClass("ink", "safe-pt", "safe-pl");
    expect(nav.closest("aside")).not.toHaveClass("hidden");
    expect(screen.getByText("Start a blank diagram").className).not.toContain("max-md:");
    expect(screen.getByRole("button", { name: "Settings" }).className).not.toContain("max-md:");
    expect(screen.getByTestId("home-shelf").className).toBe("safe-pt safe-pb safe-pr h-full overflow-y-auto");
  });

  it("draws the strip's groups as opaque plates, with New as the solid key", () => {
    bars.strip = { side: "left", systemTop: 0, systemBottom: 40 };
    renderHome();
    for (const id of ["home-strip-top", "home-strip-bottom"]) {
      const plate = screen.getByTestId(id).firstElementChild!;
      expect(plate).toHaveClass("bg-chrome-900", "shadow-float");
      expect(plate.className).not.toMatch(/backdrop-blur|bg-chrome-900\/|shadow-2xl/);
    }
    expect(screen.getByTestId("home-strip-top").style.left).toBe("4px");
    expect(screen.getByTestId("home-strip-bottom").style.bottom).toBe("52px");
    expect(screen.getByTestId("home-strip-top").querySelector("button[aria-label=New]")).toHaveClass("bg-accent-solid", "text-accent-ink");
  });
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
const active: NativeHomePresentation = { active: true, insets: { top: 62, right: 0, bottom: 46, left: 0 } };
const inactive: NativeHomePresentation = { active: false, insets: { top: 0, right: 0, bottom: 0, left: 0 } };
const commands = ["new", "open", "library", "settings"];
const diagram = JSON.stringify({ disciplines: [{ id: "loaded", name: "Loaded", type: "explicit" }] });
const recovered = {
  id: "old-session", version: 1, savedAt: "2026-10-01T12:00:00.000Z", filePath: "/d/recovered.json",
  diagram: { disciplines: [{ id: "recovered", name: "Recovered", type: "explicit" as const }] },
};
function nativeSession(presentation = active) {
  const owned = { presentation, update: vi.fn(async () => presentation), dispose: vi.fn(async () => {}) };
  native.capable = true;
  native.mount.mockResolvedValue(owned);
  return owned;
}
function nativeCallbacks(index = 0): NativeHomeControlsCallbacks { return native.mount.mock.calls[index][1]; }
async function nativeReady() { await waitFor(() => expect(screen.queryByRole("button", { name: "New" })).toBeNull()); }

describe("Home native presentation", () => {
  it("keeps fallback during delayed acquisition and inactive acknowledgement, then follows live events", async () => {
    const owned = nativeSession(inactive);
    const pending = deferred<NativeHomeControlsSession | null>();
    native.mount.mockReturnValue(pending.promise);
    bars.strip = { side: "right", systemTop: 150, systemBottom: 0 };
    recent.list = ["/d/recent.json"];
    recovery.list = [recovered];
    renderHome();
    expect(await screen.findByTestId("recent-files")).toBeVisible();
    expect(screen.getByTestId("home-strip-top")).toBeInTheDocument();
    await act(async () => pending.resolve(owned));
    expect(screen.getByTestId("home-strip-top")).toBeInTheDocument();
    expect(owned.dispose).not.toHaveBeenCalled();
    act(() => nativeCallbacks().onPresentation(active));
    expect(screen.queryByRole("navigation")).toBeNull();
    expect(screen.queryByTestId("home-strip-top")).toBeNull();
    expect(screen.queryByTestId("home-strip-bottom")).toBeNull();
    for (const name of ["New", "Open", "Library", "Settings"]) {
      expect(screen.queryByRole("button", { name, hidden: true })).toBeNull();
    }
    expect(screen.getByTestId("recent-files")).toBeVisible();
    expect(screen.getByRole("button", { name: "Restore" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Discard" })).toBeVisible();
    const root = screen.getByTestId("home-root");
    expect(root.style.getPropertyValue("--safe-top")).toBe("62px");
    expect(root.style.getPropertyValue("--safe-bottom")).toBe("46px");
    expect(root.style.padding).toBe("");
    const shelf = screen.getByTestId("home-shelf");
    expect(shelf).toHaveClass("safe-pt", "safe-pr", "safe-pb", "safe-pl", "overflow-y-auto");
    expect(shelf.style.padding).toBe("");
    expect(document.documentElement.style.getPropertyValue("--safe-top")).toBe("");
    const rotated = { ...active, insets: { top: 0, right: 78.5, bottom: 0, left: 20 } };
    act(() => nativeCallbacks().onPresentation(rotated));
    expect(root.style.getPropertyValue("--safe-right")).toBe("78.5px");
    expect(root.style.getPropertyValue("--safe-top")).toBe("0px");
    act(() => nativeCallbacks().onPresentation(inactive));
    expect(root.style.getPropertyValue("--safe-top")).toBe("");
    expect(root.style.getPropertyValue("--safe-right")).toBe("");
    expect(screen.getByTestId("home-strip-top")).toBeInTheDocument();
  });

  it.each(["unsupported", "rejected"])("keeps the corrected fallback after %s acquisition", async (failure) => {
    native.capable = true;
    if (failure === "unsupported") native.mount.mockResolvedValue(null);
    else native.mount.mockRejectedValue(new Error("activation failed"));
    renderHome();
    await act(async () => {});
    expect(screen.getByRole("button", { name: "New" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Settings" })).toHaveAttribute("aria-keyshortcuts", "Control+,");
    expect(screen.getByTestId("home-root").style.getPropertyValue("--safe-top")).toBe("");
  });

  it("updates the chosen light/dark/system preference without reacquiring", async () => {
    const owned = nativeSession();
    localStorage.setItem("prelude-theme", "system");
    renderHome();
    await nativeReady();
    expect(native.mount.mock.calls[0][0]).toEqual({ enabled: commands, appearance: "system" });
    expect(themeContext.theme).toBe("dark");
    for (const appearance of ["light", "dark", "system"] as const) {
      act(() => themeContext.setAppearanceMode(appearance));
      await waitFor(() => expect(owned.update).toHaveBeenLastCalledWith({ enabled: commands, appearance }));
    }
    expect(native.mount).toHaveBeenCalledTimes(1);
  });

  it("restores fallback and removes native insets after an update failure", async () => {
    const owned = nativeSession();
    owned.update.mockRejectedValue(new Error("native update failed"));
    renderHome();
    await nativeReady();
    act(() => themeContext.setAppearanceMode("light"));
    await waitFor(() => expect(screen.getByRole("button", { name: "New" })).toBeEnabled());
    expect(screen.getByTestId("home-root").style.getPropertyValue("--safe-top")).toBe("");
    expect(owned.dispose).toHaveBeenCalledTimes(1);
    act(() => nativeCallbacks().onPresentation(active));
    expect(screen.getByRole("button", { name: "New" })).toBeEnabled();
  });

  it.each(["library", "settings"] as const)("dispatches native %s directly without synthesizing a key", async (command) => {
    nativeSession();
    renderHome();
    await nativeReady();
    const keyboard = vi.fn();
    document.addEventListener("keydown", keyboard);
    act(() => nativeCallbacks().onCommand(command));
    expect(screen.getByTestId(`${command}-page`)).toBeInTheDocument();
    expect(keyboard).not.toHaveBeenCalled();
    document.removeEventListener("keydown", keyboard);
  });

  it("accepts only the first same-tick New/navigation command", async () => {
    nativeSession();
    renderHome(() => {});
    await nativeReady();
    const revisionBefore = context.revision;
    act(() => {
      nativeCallbacks().onCommand("new");
      nativeCallbacks().onCommand("library");
      nativeCallbacks().onCommand("new");
      nativeCallbacks().onCommand("settings");
    });
    expect(screen.getByTestId("diagram-page")).toBeInTheDocument();
    expect(pageDiagram!.n2Data).not.toBeNull();
    expect(context.revision).toBe(revisionBefore + 1);
    const created = pageDiagram!.n2Data;
    act(() => nativeCallbacks().onCommand("new"));
    expect(context.n2Data).toBe(created);
  });

  it("retains keyboard/menu replay while native controls are active", async () => {
    nativeSession();
    renderHome();
    await nativeReady();
    fireEvent.keyDown(document, { key: "l", metaKey: true });
    expect(screen.getByTestId("library-page")).toBeInTheDocument();
  });
});

describe("Home operation guards", () => {
  it("blocks multiple native taps and keyboard actions until Open cancellation, then reenables", async () => {
    const owned = nativeSession();
    native.storage = true;
    const pending = deferred<null>();
    recent.open.mockReturnValue(pending.promise);
    renderHome();
    await nativeReady();
    act(() => {
      nativeCallbacks().onCommand("open");
      nativeCallbacks().onCommand("open");
      nativeCallbacks().onCommand("new");
      nativeCallbacks().onCommand("settings");
      fireEvent.keyDown(document, { key: "l", ctrlKey: true });
    });
    expect(recent.open).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("diagram-page")).toBeNull();
    expect(screen.queryByTestId("library-page")).toBeNull();
    await waitFor(() => expect(owned.update).toHaveBeenLastCalledWith({ enabled: [], appearance: "dark" }));
    await act(async () => pending.resolve(null));
    await waitFor(() => expect(owned.update).toHaveBeenLastCalledWith({ enabled: commands, appearance: "dark" }));
    act(() => nativeCallbacks().onCommand("settings"));
    expect(screen.getByTestId("settings-page")).toBeInTheDocument();
  });

  it("opens a native-selected file through the existing document/validation path", async () => {
    nativeSession();
    native.storage = true;
    recent.open.mockResolvedValue({ path: "/d/opened.json", content: diagram });
    renderHome(() => {});
    await nativeReady();
    act(() => nativeCallbacks().onCommand("open"));
    await screen.findByTestId("diagram-page");
    expect(pageDiagram!.filePath).toBe("/d/opened.json");
    expect(pageDiagram!.n2Data!.disciplines.map((d) => d.id)).toEqual(["loaded"]);
  });

  it.each(["picker error", "invalid content"])("blocks all command paths during %s modal and restores availability on dismissal", async (failure) => {
    const owned = nativeSession();
    native.storage = true;
    recent.list = ["/d/recent.json"];
    recovery.list = [recovered];
    if (failure === "picker error") recent.open.mockRejectedValue(new Error("read denied"));
    else recent.open.mockResolvedValue({ path: "/d/bad.json", content: "not json" });
    renderHome();
    await nativeReady();
    act(() => nativeCallbacks().onCommand("open"));
    await screen.findByTestId("error-dialog");
    await waitFor(() => expect(owned.update).toHaveBeenLastCalledWith({ enabled: [], appearance: "dark" }));
    act(() => {
      nativeCallbacks().onCommand("new");
      nativeCallbacks().onCommand("open");
      nativeCallbacks().onCommand("library");
      nativeCallbacks().onCommand("settings");
      fireEvent.keyDown(document, { key: "n", metaKey: true });
      fireEvent.click(screen.getByRole("button", { name: /recent.json/ }));
      fireEvent.click(screen.getByRole("button", { name: "Restore" }));
      fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    });
    expect(recent.open).toHaveBeenCalledTimes(1);
    expect(recent.read).not.toHaveBeenCalled();
    expect(recovery.write).not.toHaveBeenCalled();
    expect(screen.queryByTestId("diagram-page")).toBeNull();
    expect(screen.getByTestId("error-dialog").closest("[data-testid=home-root]")).toBe(screen.getByTestId("home-root"));
    fireEvent.click(screen.getByTestId("error-dialog-dismiss"));
    await waitFor(() => expect(owned.update).toHaveBeenLastCalledWith({ enabled: commands, appearance: "dark" }));
    act(() => nativeCallbacks().onCommand("new"));
    expect(screen.getByTestId("diagram-page")).toBeInTheDocument();
  });

  it("keeps DOM and native calls behind the same browser picker guard, including cancel", async () => {
    const owned = nativeSession(inactive);
    renderHome();
    await act(async () => {});
    const input = screen.getByTestId("file-input");
    const click = vi.spyOn(input as HTMLInputElement, "click");
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    await act(async () => {});
    owned.update.mockResolvedValue(active);
    act(() => nativeCallbacks().onPresentation(active));
    act(() => { nativeCallbacks().onCommand("open"); nativeCallbacks().onCommand("new"); });
    expect(click).toHaveBeenCalledTimes(1);
    fireEvent(input, new Event("cancel", { bubbles: true }));
    act(() => nativeCallbacks().onCommand("library"));
    expect(screen.getByTestId("library-page")).toBeInTheDocument();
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

  it("blocks native commands and competing shelf actions during recovery restore", async () => {
    const owned = nativeSession();
    const pending = deferred<{ path: string; content: string } | null>();
    recovery.list = [recovered];
    recent.list = ["/d/recent.json"];
    recent.peek.mockReturnValue(pending.promise);
    renderHome();
    await nativeReady();
    fireEvent.click(await screen.findByRole("button", { name: "Restore" }));
    act(() => {
      nativeCallbacks().onCommand("new");
      nativeCallbacks().onCommand("open");
      fireEvent.click(screen.getByRole("button", { name: "Restore" }));
      fireEvent.click(screen.getByRole("button", { name: "Discard" }));
      fireEvent.click(screen.getByRole("button", { name: /recent.json/ }));
    });
    expect(recent.peek.mock.calls.filter(([path]) => path === recovered.filePath)).toHaveLength(1);
    expect(recent.read).not.toHaveBeenCalled();
    expect(recovery.discard).not.toHaveBeenCalled();
    expect(owned.update).toHaveBeenLastCalledWith({ enabled: [], appearance: "dark" });
    await act(async () => pending.resolve(null));
    expect(screen.getByTestId("diagram-page")).toBeInTheDocument();
    expect(context.dirty).toBe(true);
  });

  it("guards native actions during recovery confirmation and releases on cancellation", async () => {
    nativeSession();
    recovery.list = [recovered];
    const confirm = vi.spyOn(window, "confirm").mockImplementation(() => {
      nativeCallbacks().onCommand("new");
      nativeCallbacks().onCommand("settings");
      return false;
    });
    renderHome();
    await nativeReady();
    fireEvent.click(await screen.findByRole("button", { name: "Discard" }));
    expect(screen.queryByTestId("diagram-page")).toBeNull();
    expect(recovery.discard).not.toHaveBeenCalled();
    act(() => nativeCallbacks().onCommand("library"));
    expect(screen.getByTestId("library-page")).toBeInTheDocument();
    confirm.mockRestore();
  });

  it.each(["open", "recent", "restore"])("ignores late %s completion after leaving Home and returning to a fresh visit", async (kind) => {
    nativeSession();
    native.storage = true;
    const pending = deferred<{ path: string; content: string } | null>();
    recent.open.mockReturnValue(pending.promise);
    recent.read.mockReturnValue(pending.promise);
    recent.peek.mockReturnValue(pending.promise);
    recent.list = ["/d/recent.json"];
    recovery.list = [recovered];
    renderHome();
    await nativeReady();
    if (kind === "open") act(() => nativeCallbacks().onCommand("open"));
    if (kind === "recent") fireEvent.click(await screen.findByRole("button", { name: /recent.json/ }));
    if (kind === "restore") fireEvent.click(await screen.findByRole("button", { name: "Restore" }));
    act(() => go("/library"));
    const documentBefore = new N2Data();
    act(() => {
      context.setN2Data(documentBefore);
      context.setFilePath("/d/current.json");
    });
    const revisionBefore = context.revision;
    act(() => go("/"));
    await nativeReady();
    await act(async () => pending.resolve({ path: "/d/stale.json", content: diagram }));
    expect(screen.queryByTestId("diagram-page")).toBeNull();
    expect(context.n2Data).toBe(documentBefore);
    expect(context.filePath).toBe("/d/current.json");
    expect(context.revision).toBe(revisionBefore);
    expect(recovery.write).not.toHaveBeenCalled();
    act(() => nativeCallbacks(1).onCommand("settings"));
    expect(screen.getByTestId("settings-page")).toBeInTheDocument();
  });

  it("ignores late errors after leaving Home", async () => {
    nativeSession();
    native.storage = true;
    const pending = deferred<null>();
    recent.open.mockReturnValue(pending.promise);
    renderHome();
    await nativeReady();
    act(() => nativeCallbacks().onCommand("open"));
    act(() => go("/settings"));
    await act(async () => pending.reject(new Error("late error")));
    expect(screen.getByTestId("settings-page")).toBeInTheDocument();
    expect(screen.queryByTestId("error-dialog")).toBeNull();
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

  it("does not start in a phone's slim row", async () => {
    bars.strip = { side: "right", systemTop: null, systemBottom: null };
    renderHome();
    await screen.findByTestId("recent-empty");
    expect(currentTour()).toBeNull();
  });

  it("waits for the system to say whether it draws Home, and stays out of the way if it does", async () => {
    native.capable = true;
    let answer!: (session: NativeHomeControlsSession | null) => void;
    native.mount.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    renderHome();
    await screen.findByTestId("recent-empty");
    expect(currentTour()).toBeNull();
    await act(async () => answer(null));
    // It does not: Home is the page's own, and the tour starts
    expect(await screen.findByTestId("diagram-page")).toBeInTheDocument();
    expect(currentTour()?.automatic).toBe(true);
  });
});
