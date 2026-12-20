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
import { act, render, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { N2Data, N2Template } from "mdo-n2";
import { NavigationProvider } from "../context/NavigationContext";
import { ThemeProvider } from "../context/ThemeContext";
import NativeDiagramTypes from "./TypeEditor";
import { setTemplateMetadata, templateMetadata } from "../utils/templateMetadata";
import type { MountNativeTypes, NativeTypesSession, NativeTypesState, TypesAction } from "../platform/preludeTypesContract";

const native = vi.hoisted(() => ({ capable: vi.fn(() => true), mount: vi.fn() }));
vi.mock("../utils/desktop", async (original) => ({
  ...(await original<typeof import("../utils/desktop")>()),
  canMountTypes: native.capable,
  mountTypes: native.mount,
}));

const mockAddTemplate = vi.fn((): string => "new_id");
const mockUpdateTemplate = vi.fn();
const mockRemoveTemplate = vi.fn();
let mockN2Data: N2Data | null = null;
let mockRevision = 1;
vi.mock("../context/DiagramContext", () => ({
  useDiagram: () => ({
    n2Data: mockN2Data,
    documentId: "test-document",
    getDocumentState: () => (mockN2Data ? { documentId: "test-document", revision: mockRevision, dirty: false, filePath: null, savedRevision: 1 } : null),
    getCurrentModel: () => mockN2Data,
    isDocumentCurrent: (version: { revision: number }) => version.revision === mockRevision,
    addTemplate: mockAddTemplate,
    updateTemplate: mockUpdateTemplate,
    removeTemplate: mockRemoveTemplate,
  }),
}));

const mockExecute = vi.fn(async (_command: unknown) => ({ status: "written", entity: null, error: null }));
vi.mock("../application/libraryMutations", () => ({ libraryMutations: { execute: (command: unknown) => mockExecute(command) } }));
vi.mock("../utils/savedTemplates", () => ({ loadSavedTemplates: async () => [] }));

const ack = (s: NativeTypesState, active = true) => ({
  ownerId: "11111111-1111-4111-8111-111111111111",
  revision: 1,
  surfaceId: s.surfaceId,
  active,
  insets: { top: 0, right: 0, bottom: 0, left: 0 },
});
let published: NativeTypesState;
function session(s: NativeTypesState): NativeTypesSession {
  published = s;
  return { presentation: ack(s), update: vi.fn(async (next: NativeTypesState) => { published = next; return ack(next); }), dispose: vi.fn(async () => {}) };
}
const callbacks = (): Parameters<MountNativeTypes>[1] => native.mount.mock.calls.slice(-1)[0]![1];
const command = (action: TypesAction) =>
  act(() => callbacks().onCommand({ surfaceId: "test-document", revision: published.revision, document: { documentId: "test-document", revision: mockRevision }, action }));

const onActiveChange = vi.fn();
function renderController() {
  return render(
    <MemoryRouter><NavigationProvider>
      <ThemeProvider><NativeDiagramTypes onActiveChange={onActiveChange} /></ThemeProvider>
    </NavigationProvider></MemoryRouter>,
  );
}

/** A type that records where it comes from, which the native screen never sees. */
function aero() {
  const t = new N2Template("aero", "Aero", "explicit");
  t.inputs = ["alpha"];
  t.outputs = ["CL"];
  setTemplateMetadata(t, { origin: "github.com/org/aero", versions: ["1.0", "2.0"], defaultVersion: "1.0" });
  return t;
}

describe("the native diagram Types controller", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    native.capable.mockReturnValue(true);
    native.mount.mockImplementation(async (s: NativeTypesState) => session(s));
    mockN2Data = new N2Data();
    mockN2Data.templates = [aero()];
    mockRevision = 1;
  });

  it("draws nothing and reports when the native screen presents", async () => {
    const view = renderController();
    expect(view.container).toBeEmptyDOMElement();
    await waitFor(() => expect(onActiveChange).toHaveBeenLastCalledWith(true));
    act(() => callbacks().onPresentation(ack(published, false)));
    expect(onActiveChange).toHaveBeenLastCalledWith(false);
  });

  it("puts a type's name, kind and ports on the wire, and nothing of its provenance", async () => {
    renderController();
    await waitFor(() => expect(native.mount).toHaveBeenCalled());
    expect(published.templates).toEqual([{ id: "aero", name: "Aero", type: "explicit", inputs: ["alpha"], outputs: ["CL"], instances: 0, saved: false }]);
  });

  it("commits a native edit without touching the type's provenance and versions", async () => {
    renderController();
    await waitFor(() => expect(onActiveChange).toHaveBeenLastCalledWith(true));
    await command({ kind: "edit", id: "aero" });
    await waitFor(() => expect(published.form?.values).toEqual({ name: "Aero", type: "explicit", inputs: ["alpha"], outputs: ["CL"] }));
    await command({ kind: "setValues", values: { name: "Aerodynamics ", type: "explicit", inputs: ["alpha"], outputs: ["CL"] } });
    await waitFor(() => expect(published.form?.values.name).toBe("Aerodynamics "));
    await command({ kind: "commit" });
    // No metadata argument: the diagram keeps what the type records.
    expect(mockUpdateTemplate).toHaveBeenCalledWith("aero", "Aerodynamics", "explicit", ["alpha"], ["CL"]);
  });

  it("rejects a form whose document changed before commit and still allows Cancel", async () => {
    renderController();
    await waitFor(() => expect(onActiveChange).toHaveBeenLastCalledWith(true));
    await command({ kind: "edit", id: "aero" });
    await waitFor(() => expect(published.form).not.toBeNull());
    mockRevision++;
    const stale = await act(() => callbacks().onCommand({ surfaceId: "test-document", revision: published.revision, document: { documentId: "test-document", revision: 1 }, action: { kind: "commit" } }));
    expect(stale.status).toBe("stale");
    expect(mockUpdateTemplate).not.toHaveBeenCalled();
    expect((await command({ kind: "cancel" })).status).toBe("cancelled");
  });

  it("saves a type to the library through the write queue, with its provenance", async () => {
    renderController();
    await waitFor(() => expect(onActiveChange).toHaveBeenLastCalledWith(true));
    await command({ kind: "save", id: "aero" });
    expect(mockExecute).toHaveBeenCalledOnce();
    const sent = mockExecute.mock.calls[0]![0] as { kind: string; template: N2Template };
    expect(sent.kind).toBe("storeDiagramType");
    expect(sent.template).toMatchObject({ id: "aero", name: "Aero", origin: "github.com/org/aero", versions: ["1.0", "2.0"], defaultVersion: "1.0" });
    expect(templateMetadata(mockN2Data!.templates[0]!).origin).toBe("github.com/org/aero");
  });

  it("removes a type no element uses at once", async () => {
    renderController();
    await waitFor(() => expect(onActiveChange).toHaveBeenLastCalledWith(true));
    await command({ kind: "delete", id: "aero" });
    expect(mockRemoveTemplate).toHaveBeenCalledWith("aero");
  });

  it("stays out of the way where the host has no native Types screen", () => {
    native.capable.mockReturnValue(false);
    renderController();
    expect(native.mount).not.toHaveBeenCalled();
    expect(onActiveChange).not.toHaveBeenCalledWith(true);
  });
});
