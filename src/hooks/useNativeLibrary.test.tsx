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

import { act, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LibraryProvider } from "../application/libraryReact";
import { createLibraryCatalogs } from "../application/catalog";
import { createLibraryService } from "../application/library";
import type { LibraryService } from "../application/library";
import type { NavigationService } from "../application/navigation";
import { NavigationProvider, useNavigation } from "../context/NavigationContext";
import LibraryEditor from "../pages/LibraryEditor";
import { NativeLibraryProvider } from "./useNativeLibrary";
import type { NativeLibraryCallbacks, NativeLibrarySession, NativeLibraryState } from "../platform/preludeLibraryContract";
const native = vi.hoisted(() => ({ capable: vi.fn(), mount: vi.fn() }));
vi.mock("../utils/desktop", async original => ({ ...await original<typeof import("../utils/desktop")>(), canMountLibrary: native.capable, mountLibrary: native.mount }));
vi.mock("../context/ThemeContext", () => ({ useTheme: () => ({ appearanceMode: "system", theme: "light", tokens: { chrome: { 950: "#fff" } } }), useOptionalTheme: () => null }));
// The diagram tab's panel needs a DiagramProvider; only its presence matters here.
vi.mock("../components/DiagramTypesPanel", () => ({ default: () => <div data-testid="diagram-types-panel" /> }));
const style = { styleInput: {}, boundary: { groupStroke: "#333", groupDash: "" } };
vi.mock("../context/DiagramStyleContext", () => ({ useDiagramStyle: () => style, useOptionalDiagramStyle: () => null }));
function deferred<T>() { let resolve!: (v: T) => void; const promise = new Promise<T>(yes => { resolve = yes; }); return { resolve, promise }; }
let library: LibraryService, navigation: NavigationService;
function Fixture() {
  navigation = useNavigation();
  const [service] = useState(() => createLibraryService({ navigation, writable: () => true, catalogs: createLibraryCatalogs({ templates: async () => [], groups: async () => [], builtins: [] }) }));
  library = service;
  return <LibraryProvider service={service}><NativeLibraryProvider><Routes><Route path="/library" element={<LibraryEditor />} /><Route path="/" element={<p>Home route</p>} /></Routes></NativeLibraryProvider></LibraryProvider>;
}
function renderRoot(from?: "/diagram") {
  return render(<MemoryRouter initialEntries={[from ? { pathname: "/library", state: { from } } : "/library"]}><NavigationProvider><Fixture /></NavigationProvider></MemoryRouter>);
}
const ownerId = "11111111-1111-4111-8111-111111111111";
const presentation = (active = true) => ({ ownerId, revision: 1, active });
function session(active = true) { return { presentation: presentation(active), update: vi.fn(async (_state: NativeLibraryState) => presentation(active)), dispose: vi.fn(async () => {}) }; }
function callbacks(index = 0): NativeLibraryCallbacks { return native.mount.mock.calls[index][1]; }
beforeEach(() => { native.capable.mockReset().mockReturnValue(true); native.mount.mockReset().mockResolvedValue(session()); });
describe("root native Library presentation", () => {
  it("keeps the fallback when an older runtime cannot create acquisition IDs", async () => {
    const randomUUID = vi.spyOn(crypto, "randomUUID");
    try {
      Object.defineProperty(crypto, "randomUUID", { configurable: true, value: undefined });
      const view = renderRoot();
      expect(screen.getByTestId("library-list")).toBeInTheDocument(); expect(native.mount).not.toHaveBeenCalled(); view.unmount();
    } finally { randomUUID.mockRestore(); }
  });
  it("keeps DOM until explicit active ack and retains the same root service when DOM is omitted", async () => {
    const pending = deferred<NativeLibrarySession | null>(); native.mount.mockReturnValue(pending.promise);
    const view = renderRoot(); expect(screen.getByTestId("library-list")).toBeInTheDocument();
    const root = library; await act(async () => pending.resolve(session()));
    expect(screen.queryByTestId("library-list")).not.toBeInTheDocument();
    await act(async () => { await callbacks().onCommand({ kind: "newType", expectedRevision: library.getSnapshot().intentRevision }); });
    expect(library).toBe(root); expect(library.getSnapshot().typeDraft).not.toBeNull();
    act(() => callbacks().onPresentation(presentation(false))); expect(screen.getByTestId("library-list")).toBeInTheDocument(); view.unmount();
  });
  it("preserves browser, old-plugin and failed-update fallback", async () => {
    native.capable.mockReturnValue(false); const browser = renderRoot(); expect(screen.getByTestId("library-list")).toBeInTheDocument(); expect(native.mount).not.toHaveBeenCalled(); browser.unmount();
    native.capable.mockReturnValue(true); native.mount.mockResolvedValue(null); const old = renderRoot(); await act(async () => {}); expect(screen.getByTestId("library-list")).toBeInTheDocument(); old.unmount();
    const owned = session(); native.mount.mockResolvedValue(owned); const app = renderRoot(); await waitFor(() => expect(screen.queryByTestId("library-list")).toBeNull());
    owned.update.mockRejectedValueOnce(new Error("lost native")); await act(async () => { await callbacks(1).onCommand({ kind: "newType", expectedRevision: library.getSnapshot().intentRevision }); });
    await waitFor(() => expect(screen.getByTestId("library-list")).toBeInTheDocument()); app.unmount();
  });
  it("resolves native Back confirmation without removing root guard and reacquires on route reentry", async () => {
    const owned = session(); native.mount.mockResolvedValue(owned); const view = renderRoot(); await waitFor(() => expect(screen.queryByTestId("library-list")).toBeNull());
    await act(async () => { await callbacks().onCommand({ kind: "newType", expectedRevision: library.getSnapshot().intentRevision }); });
    const d = library.getSnapshot().typeDraft!;
    await act(async () => { await callbacks().onCommand({ kind: "editType", draftId: d.id, expectedRevision: d.revision, values: { name: "Unsaved", type: "explicit", inputs: [], outputs: [] } }); });
    let back!: Promise<unknown>; act(() => { back = callbacks().onCommand({ kind: "back" }); });
    expect(library.getSnapshot().decision?.kind).toBe("discard");
    await act(async () => { await callbacks().onCommand({ kind: "resolveDecision", decisionId: library.getSnapshot().decision!.id, approve: true }); await back; });
    expect(screen.getByText("Home route")).toBeInTheDocument(); expect(owned.dispose).toHaveBeenCalledTimes(1);
    const same = library;
    await act(async () => { await navigation.request({ kind: "route", to: "/library" }); });
    await waitFor(() => expect(native.mount).toHaveBeenCalledTimes(2)); expect(library).toBe(same); view.unmount();
  });
  it("leaves the Library opened from a diagram to the diagram-types screen", async () => {
    const view = renderRoot("/diagram"); await act(async () => {});
    expect(navigation.getSnapshot().libraryOrigin).toBe("/diagram");
    expect(native.mount).not.toHaveBeenCalled(); expect(screen.getByTestId("diagram-types-panel")).toBeInTheDocument(); view.unmount();
  });
  it("disposes late acquisitions and prevents retired callbacks from changing drafts on revisit", async () => {
    const pending = deferred<NativeLibrarySession | null>(); native.mount.mockReturnValueOnce(pending.promise);
    const view = renderRoot(); const oldCallback = callbacks();
    await act(async () => { await navigation.request({ kind: "back" }); });
    const owned = session(); await act(async () => pending.resolve(owned)); expect(owned.dispose).toHaveBeenCalledTimes(1);
    await act(async () => { await navigation.request({ kind: "route", to: "/library" }); });
    expect((await oldCallback.onCommand({ kind: "newType", expectedRevision: library.getSnapshot().intentRevision })).status).toBe("stale"); expect(library.getSnapshot().typeDraft).toBeNull(); view.unmount();
  });
});
