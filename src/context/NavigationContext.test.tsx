// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useLayoutEffect } from "react";
import { act, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { N2Data } from "mdo-n2";
import { DiagramProvider, useDiagram } from "./DiagramContext";
import type { DiagramContextValue } from "./DiagramContext";
import { NavigationDocumentGuard, NavigationProvider, useNavigation } from "./NavigationContext";
import type { NavigationService } from "../application/navigation";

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
afterEach(() => vi.restoreAllMocks());

describe("root navigation adapter", () => {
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
