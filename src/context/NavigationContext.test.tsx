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

import { useLayoutEffect } from "react";
import { act, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { N2Data } from "mdo-n2";
import { DiagramProvider, useDiagram } from "./DiagramContext";
import type { DiagramContextValue } from "./DiagramContext";
import { NavigationDocumentGuard, NavigationProvider, useNavigation } from "./NavigationContext";
import type { NavigationService } from "../application/navigation";
import { askNativeDialog, canAskNativeDialog } from "../utils/desktop";
import { saveDocumentSnapshot } from "../application/documentFiles";

vi.mock("../utils/desktop", async (original) => ({
  ...(await original<typeof import("../utils/desktop")>()),
  canAskNativeDialog: vi.fn(() => false),
  askNativeDialog: vi.fn(async () => null),
}));
vi.mock("../application/documentFiles", async (original) => ({
  ...(await original<typeof import("../application/documentFiles")>()),
  saveDocumentSnapshot: vi.fn(async () => "Specimen.json"),
}));

let navigation: NavigationService;
let document: DiagramContextValue;
let legacyNavigate: ReturnType<typeof useNavigate>;
function Probe() {
  navigation = useNavigation();
  document = useDiagram();
  legacyNavigate = useNavigate();
  useLayoutEffect(() => { document.setN2Data(new N2Data()); }, []);
  return null;
}
function mount(route = "/diagram") {
  return render(<MemoryRouter initialEntries={[route]}>
    <DiagramProvider><NavigationProvider>
      <NavigationDocumentGuard /><Probe />
      <Routes>
        <Route path="/diagram" element={<p>diagram</p>} />
        <Route path="/settings" element={<p>settings</p>} />
        <Route path="/types" element={<p>types</p>} />
        <Route path="/" element={<p>home</p>} />
      </Routes>
    </NavigationProvider></DiagramProvider>
  </MemoryRouter>);
}
afterEach(() => {
  vi.restoreAllMocks();
  vi.mocked(canAskNativeDialog).mockReset().mockReturnValue(false);
  vi.mocked(askNativeDialog).mockReset().mockResolvedValue(null);
  vi.mocked(saveDocumentSnapshot).mockReset().mockResolvedValue("Specimen.json");
});

describe("root navigation adapter", () => {
  it("keeps practice through Settings, then releases it on Home without a save or discard question", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    vi.mocked(canAskNativeDialog).mockReturnValue(true);
    mount();
    act(() => {
      document.openTutorial(new N2Data());
      document.addElement("Wing", "wing", "explicit");
    });
    await act(async () => { await legacyNavigate("/settings"); });
    await act(async () => { await navigation.request({ kind: "back" }); });
    expect(document.n2Data?.findElement("wing")).toBeTruthy();
    await act(async () => { await navigation.request({ kind: "back" }); });
    expect(screen.getByText("home")).toBeInTheDocument();
    expect(document.n2Data).toBeNull();
    expect(document.isTutorial).toBe(false);
    expect(askNativeDialog).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();
    expect(saveDocumentSnapshot).not.toHaveBeenCalled();
  });

  it("guards a dirty document without diagram DOM, using synchronous document metadata", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    mount();
    await act(async () => {
      document.markUnsaved();
      expect(await navigation.request({ kind: "back" })).toBe("cancelled");
    });
    expect(confirm).toHaveBeenCalledExactlyOnceWith("You have unsaved changes. Leave anyway?");
    expect(screen.getByText("diagram")).toBeInTheDocument();
    expect(document.getDocumentState()?.dirty).toBe(true);
    confirm.mockReturnValue(true);
    await act(async () => { await navigation.request({ kind: "back" }); });
    expect(screen.getByText("home")).toBeInTheDocument();
  });

  it("preserves explicit Settings origin and Types return through legacy and typed callers", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    mount();
    act(() => document.markUnsaved());
    await act(async () => { await legacyNavigate("/settings"); });
    expect(navigation.getSnapshot()).toMatchObject({ route: "/settings", settingsOrigin: "/diagram", returnRoute: "/diagram", busy: false });
    await act(async () => { await navigation.request({ kind: "back" }); });
    expect(screen.getByText("diagram")).toBeInTheDocument();
    await act(async () => { await legacyNavigate("/types"); });
    expect(screen.getByText("types")).toBeInTheDocument();
    await act(async () => { await navigation.request({ kind: "back" }); });
    expect(screen.getByText("diagram")).toBeInTheDocument();
    expect(confirm).not.toHaveBeenCalled();
  });

  it("a document replacement invalidates an outstanding feature confirmation before React renders", async () => {
    mount();
    let resolve!: (allowed: boolean) => void;
    navigation.registerGuard("feature", { revision: () => 1, decide: () => new Promise<boolean>((done) => { resolve = done; }) });
    let result;
    await act(async () => {
      result = navigation.request({ kind: "back" });
      document.setN2Data(new N2Data());
      resolve(true);
      expect(await result).toBe("stale");
    });
    expect(screen.getByText("diagram")).toBeInTheDocument();
  });

  it("reports an unsupported router path explicitly instead of claiming Home is active", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    mount("/unknown");
    expect(navigation.getSnapshot()).toMatchObject({ route: null, settingsOrigin: null, returnRoute: "/" });
    await act(async () => { await navigation.request({ kind: "back" }); });
    expect(screen.getByText("home")).toBeInTheDocument();
  });
});

describe("leaving unsaved changes on a shell with native alerts", () => {
  const native = (choice: "save" | "discard" | "cancel" | null) => {
    vi.mocked(canAskNativeDialog).mockReturnValue(true);
    vi.mocked(askNativeDialog).mockResolvedValue(choice);
  };

  it("never asks the native shell while it reports no alerts, and keeps the synchronous confirm", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    mount();
    act(() => document.markUnsaved());
    await act(async () => { expect(await navigation.request({ kind: "back" })).toBe("committed"); });
    expect(confirm).toHaveBeenCalledOnce();
    expect(askNativeDialog).not.toHaveBeenCalled();
  });

  it("asks Save / Discard / Cancel with the diagram's name, and Cancel stays", async () => {
    const confirm = vi.spyOn(window, "confirm");
    native("cancel");
    mount();
    act(() => { document.setFilePath("Documents/Aero Specimen.json"); document.markUnsaved(); });
    await act(async () => { expect(await navigation.request({ kind: "back" })).toBe("cancelled"); });
    expect(askNativeDialog).toHaveBeenCalledExactlyOnceWith({ kind: "unsavedChanges", name: "Aero Specimen" });
    expect(confirm).not.toHaveBeenCalled();
    expect(screen.getByText("diagram")).toBeInTheDocument();
    expect(document.getDocumentState()?.dirty).toBe(true);
  });

  it("Discard Changes leaves without saving", async () => {
    native("discard");
    mount();
    act(() => document.markUnsaved());
    await act(async () => { expect(await navigation.request({ kind: "back" })).toBe("committed"); });
    expect(screen.getByText("home")).toBeInTheDocument();
    expect(saveDocumentSnapshot).not.toHaveBeenCalled();
    expect(document.getDocumentState()).toBeNull();
    expect(document.dirty).toBe(false);
    expect(document.filePath).toBeNull();
  });

  it("keeps unsaved changes if a later guard vetoes discard", async () => {
    native("discard");
    mount();
    act(() => document.markUnsaved());
    navigation.registerGuard("veto", { revision: () => 0, decide: () => false });
    await act(async () => { expect(await navigation.request({ kind: "back" })).toBe("cancelled"); });
    expect(document.getDocumentState()?.dirty).toBe(true);
  });

  it("Save writes through the save queue, then leaves once the save has landed", async () => {
    native("save");
    mount();
    act(() => { document.setFilePath("Specimen.json"); document.markUnsaved(); });
    await act(async () => {
      await navigation.request({ kind: "back" });
      await new Promise((done) => setTimeout(done, 20));
    });
    expect(saveDocumentSnapshot).toHaveBeenCalledOnce();
    expect(document.getDocumentState()?.dirty).toBe(false);
    expect(screen.getByText("home")).toBeInTheDocument();
  });

  it("stays when the save is cancelled or fails", async () => {
    native("save");
    vi.mocked(saveDocumentSnapshot).mockResolvedValueOnce(null);
    mount();
    act(() => { document.setFilePath("Specimen.json"); document.markUnsaved(); });
    await act(async () => {
      await navigation.request({ kind: "back" });
      await new Promise((done) => setTimeout(done, 20));
    });
    expect(screen.getByText("diagram")).toBeInTheDocument();
    const alert = vi.spyOn(window, "alert").mockImplementation(() => {});
    vi.mocked(saveDocumentSnapshot).mockRejectedValueOnce(new Error("disk full"));
    await act(async () => {
      await navigation.request({ kind: "back" });
      await new Promise((done) => setTimeout(done, 20));
    });
    expect(alert).toHaveBeenCalledWith("Failed to save: disk full");
    expect(screen.getByText("diagram")).toBeInTheDocument();
    expect(document.getDocumentState()?.dirty).toBe(true);
  });

  it("falls back to the confirm when the shell could not present its alert", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    native(null);
    mount();
    act(() => document.markUnsaved());
    await act(async () => { expect(await navigation.request({ kind: "back" })).toBe("cancelled"); });
    expect(confirm).toHaveBeenCalledExactlyOnceWith("You have unsaved changes. Leave anyway?");
  });
});
