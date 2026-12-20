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

import { StrictMode } from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router";
import { N2Data, N2Element } from "mdo-n2";
import { DiagramProvider, useDiagram } from "../context/DiagramContext";
import { NavigationProvider } from "../context/NavigationContext";
import { EditorProvider } from "../context/EditorContext";
import { EditorDraftProvider, useEditorDrafts } from "../context/EditorDraftContext";
import { ThemeProvider } from "../context/ThemeContext";
import AddElementModal from "../components/AddElementModal";
import { NativeEditorFormsProvider } from "./useNativeEditorForms";
import type { EditorFormsCallbacks, NativeEditorFormsSession, NativeEditorFormsState } from "../platform/preludeEditorFormsContract";
const native = vi.hoisted(() => ({ capable: vi.fn(), mount: vi.fn() }));
vi.mock("../utils/desktop", async original => ({ ...await original<typeof import("../utils/desktop")>(), canMountEditorForms: native.capable, mountEditorForms: native.mount }));
let diagram: ReturnType<typeof useDiagram>, drafts: ReturnType<typeof useEditorDrafts>;
const close = vi.fn(), committed = vi.fn();
function Fixture() { diagram = useDiagram(); drafts = useEditorDrafts(); return <AddElementModal controller={drafts.element} onClose={close} onCommitted={committed} />; }
function root() {
  const view = render(<StrictMode><ThemeProvider><DiagramProvider><MemoryRouter initialEntries={["/diagram"]}><NavigationProvider><EditorProvider><EditorDraftProvider><NativeEditorFormsProvider><Fixture /></NativeEditorFormsProvider></EditorDraftProvider></EditorProvider></NavigationProvider></MemoryRouter></DiagramProvider></ThemeProvider></StrictMode>);
  act(() => { const data = new N2Data(); data.disciplines = [new N2Element("A", "a", "explicit")]; diagram.setN2Data(data); drafts.element.begin({ elementId: "a" }); }); return view;
}
const callbacks = (): EditorFormsCallbacks => native.mount.mock.calls.slice(-1)[0]![1];
const ack = (s: NativeEditorFormsState, active = true) => ({ ownerId: "11111111-1111-4111-8111-111111111111", revision: 1, draftId: s.draft.draftId, active, sheet: 0 });
function session(s: NativeEditorFormsState): NativeEditorFormsSession { return { presentation: ack(s), update: vi.fn(async next => ack(next)), dispose: vi.fn(async () => {}) }; }
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>(r => { resolve = r; }); return { promise, resolve }; }
beforeEach(() => { localStorage.clear(); native.capable.mockReset().mockReturnValue(true); native.mount.mockReset().mockImplementation(async s => session(s)); close.mockReset(); committed.mockReset(); });
describe("native editor form root", () => {
  it("keeps DOM until matching acknowledgement, preserves controller, and restores fallback", async () => {
    const pending = deferred<NativeEditorFormsSession | null>(); native.mount.mockReturnValue(pending.promise); const view = root(); const owner = drafts;
    expect(screen.getByTestId("element-name-input")).toHaveValue("A");
    const state = native.mount.mock.calls.slice(-1)[0]![0]; await act(async () => pending.resolve(session(state)));
    expect(screen.queryByTestId("element-name-input")).toBeNull(); expect(drafts).toBe(owner);
    act(() => callbacks().onPresentation(ack(state, false))); expect(screen.getByTestId("element-name-input")).toHaveValue("A"); view.unmount();
  });
  it("dispatches exact revisions and delivers commit/camera callbacks once", async () => {
    const view = root(); await waitFor(() => expect(screen.queryByTestId("element-name-input")).toBeNull());
    const old = drafts.element.intent({ kind: "setName", value: "Renamed" });
    await act(async () => { expect((await callbacks().onCommand({ form: "element", intent: old })).status).toBe("applied"); });
    await act(async () => { expect((await callbacks().onCommand({ form: "element", intent: old })).status).toBe("stale"); });
    await act(async () => { await callbacks().onCommand({ form: "element", intent: drafts.element.intent({ kind: "commit" }) }); });
    expect(diagram.getCurrentModel()!.findElement("a")?.name).toBe("Renamed"); expect(close).toHaveBeenCalledTimes(1); expect(committed).toHaveBeenCalledExactlyOnceWith("a"); view.unmount();
  });
  it("disposes late acquisitions and does not mutate after unmount", async () => {
    const pending = deferred<NativeEditorFormsSession | null>(); native.mount.mockReturnValue(pending.promise); const view = root(); const stale = callbacks(), state = native.mount.mock.calls.slice(-1)[0]![0];
    const intent = drafts.element.intent({ kind: "setName", value: "Obsolete" }); view.unmount(); const acquired = session(state);
    await act(async () => pending.resolve(acquired)); expect(acquired.dispose).toHaveBeenCalledTimes(1);
    expect((await stale.onCommand({ form: "element", intent })).status).toBe("stale"); expect(close).not.toHaveBeenCalled();
  });
  it("keeps browser fallback and recovers from an update failure", async () => {
    native.capable.mockReturnValue(false); const web = root(); expect(native.mount).not.toHaveBeenCalled(); expect(screen.getByTestId("element-name-input")).toHaveValue("A"); web.unmount();
    native.capable.mockReturnValue(true); let acquired!: NativeEditorFormsSession;
    native.mount.mockImplementation(async s => { acquired = session(s); return acquired; }); const view = root(); await waitFor(() => expect(screen.queryByTestId("element-name-input")).toBeNull());
    vi.mocked(acquired.update).mockRejectedValueOnce(new Error("lost native"));
    act(() => { drafts.element.dispatch(drafts.element.intent({ kind: "setName", value: "Kept" })); });
    await waitFor(() => expect(screen.getByTestId("element-name-input")).toHaveValue("Kept")); expect(acquired.dispose).toHaveBeenCalledTimes(1); view.unmount();
  });
});
