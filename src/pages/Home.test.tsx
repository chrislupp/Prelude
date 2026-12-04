// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route } from "react-router";
import { DiagramProvider, useDiagram } from "../context/DiagramContext";
import { DiagramStyleProvider } from "../context/DiagramStyleContext";
import { ThemeProvider } from "../context/ThemeContext";

// The recent list is host-backed and empty on the web bridge jsdom resolves to,
// so it is stood in for here. Everything else in the module stays real.
const recent = vi.hoisted(() => ({
  list: [] as string[],
  read: vi.fn(),
  remove: vi.fn(),
  peek: vi.fn(),
}));

const recovery = vi.hoisted(() => ({
  list: [] as unknown[],
  write: vi.fn(async () => {}),
  discard: vi.fn(async () => {}),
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
    loadRecentFiles: () => Promise.resolve(recent.list),
    readDiagramFile: (path: string) => recent.read(path),
    removeRecentFile: (path: string) => recent.remove(path),
    peekDiagramFile: (path: string) => recent.peek(path),
  };
});

// No host here reaches a cloud, so a test that needs a shelf names one, and the
// shelf itself is stood in for by a button that reports a deletion.
const cloud = vi.hoisted(() => ({ providers: [] as string[], deleted: "" }));

vi.mock("../utils/desktop", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../utils/desktop")>();
  return { ...actual, cloudProviders: () => cloud.providers };
});

vi.mock("../components/CloudShelf", () => ({
  default: ({ onDeleted }: { onDeleted?: (path: string) => void }) => (
    <button title="Delete from the cloud" onClick={() => onDeleted?.(cloud.deleted)} data-testid="cloud-shelf-stub">
      delete
    </button>
  ),
}));

import Home from "./Home";

// Helper to capture the context value on the diagram page
let pageDiagram: ReturnType<typeof useDiagram> | null = null;
function DiagramPageSpy({ onData }: { onData: (data: unknown) => void }) {
  const diagram = useDiagram();
  pageDiagram = diagram;
  const { n2Data } = diagram;
  onData(n2Data);
  return <div data-testid="diagram-page" />;
}

function renderHome(onData?: (data: unknown) => void) {
  return render(
    <MemoryRouter initialEntries={["/"]}>
      <ThemeProvider>
        <DiagramStyleProvider>
          <DiagramProvider>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/diagram" element={
                onData ? <DiagramPageSpy onData={onData} /> : <div data-testid="diagram-page" />
              } />
              <Route path="/library" element={<div data-testid="library-page" />} />
              <Route path="/settings" element={<div data-testid="settings-page" />} />
            </Routes>
          </DiagramProvider>
        </DiagramStyleProvider>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  recent.list = [];
  recovery.list = [];
  recovery.write.mockClear();
  recovery.discard.mockClear();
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

  it("names the actions to take when nothing has been opened yet", async () => {
    renderHome();
    const empty = await screen.findByTestId("recent-empty");
    // The invitation calls the controls by the names they carry in the rail,
    // so it reads as directions rather than as an apology for being empty.
    expect(empty).toHaveTextContent("New starts a blank diagram");
    expect(empty).toHaveTextContent("Open loads one you already have");
    expect(screen.queryByTestId("recent-files")).toBeNull();
  });

  it("clicking Open triggers file input", async () => {
    renderHome();
    const fileInput = screen.getByTestId("file-input") as HTMLInputElement;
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
              <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/diagram" element={<WarningsSpy />} />
              </Routes>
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
    expect(screen.getByRole("button", { name: "Library" })).toBeInTheDocument();
    expect(screen.getByText("Element types and saved groups")).toBeInTheDocument();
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
    recent.remove.mockClear();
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
