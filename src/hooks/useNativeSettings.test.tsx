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
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SettingsTestProviders } from "../context/settingsTestUtils";
import { useSettingsController } from "../context/SettingsContext";
import { useNavigation } from "../context/NavigationContext";
import type { SettingsController, SettingsSnapshot } from "../application/settings";
import type { NavigationService } from "../application/navigation";
import type { NativeSettingsCallbacks, NativeSettingsSession } from "../platform/preludeSettingsContract";
import { NativeSettingsProvider } from "./useNativeSettings";
import Settings from "../pages/Settings";
const native = vi.hoisted(() => ({ capable: vi.fn(), mount: vi.fn() }));
vi.mock("../utils/desktop", async original => ({ ...await original<typeof import("../utils/desktop")>(), canMountSettings: native.capable, mountSettings: native.mount }));
let controller: SettingsController, navigation: NavigationService;
function Fixture() { controller = useSettingsController(); navigation = useNavigation(); return <NativeSettingsProvider><Settings /></NativeSettingsProvider>; }
function root() { return render(<SettingsTestProviders><Fixture /></SettingsTestProviders>); }
const ack = (active = true) => ({ ownerId: "11111111-1111-4111-8111-111111111111", revision: 1, active });
function session(active = true) { return { presentation: ack(active), update: vi.fn(async (_state: SettingsSnapshot) => ack(active)), dispose: vi.fn(async () => {}) }; }
const callbacks = (i = 0): NativeSettingsCallbacks => native.mount.mock.calls[i][1];
function deferred<T>() { let resolve!: (v: T) => void; const promise = new Promise<T>(yes => { resolve = yes; }); return { resolve, promise }; }
beforeEach(() => { localStorage.clear(); native.capable.mockReset().mockReturnValue(true); native.mount.mockReset().mockResolvedValue(session()); });
describe("root native Settings owner", () => {
  it("hides DOM only after active acknowledgement and retains root controller/draft guards", async () => {
    const pending = deferred<NativeSettingsSession | null>(); native.mount.mockReturnValue(pending.promise); const view = root(); const owned = controller;
    expect(screen.getByTestId("settings-back-btn")).toBeInTheDocument(); await act(async () => pending.resolve(session())); expect(screen.queryByTestId("settings-back-btn")).toBeNull();
    await act(async () => { await callbacks().onCommand({ kind: "begin-color", field: "explicit" }); }); expect(controller).toBe(owned); expect(controller.getSnapshot().modal?.kind).toBe("color");
    act(() => callbacks().onPresentation(ack(false))); expect(screen.getByTestId("settings-back-btn")).toBeInTheDocument(); view.unmount();
  });
  it("keeps fallback for browser, old plugin, inactive ack and update errors", async () => {
    native.capable.mockReturnValue(false); const a = root(); expect(native.mount).not.toHaveBeenCalled(); a.unmount();
    native.capable.mockReturnValue(true); native.mount.mockResolvedValue(null); const b = root(); await act(async () => {}); expect(screen.getByTestId("settings-back-btn")).toBeInTheDocument(); b.unmount();
    native.mount.mockResolvedValue(session(false)); const c = root(); await act(async () => {}); expect(screen.getByTestId("settings-back-btn")).toBeInTheDocument(); c.unmount();
    const owned = session(); native.mount.mockResolvedValue(owned); const d = root(); await waitFor(() => expect(screen.queryByTestId("settings-back-btn")).toBeNull()); owned.update.mockRejectedValueOnce(new Error("native lost"));
    await act(async () => { await controller.dispatch({ kind: "set-appearance", mode: "light" }); }); await waitFor(() => expect(screen.getByTestId("settings-back-btn")).toBeInTheDocument()); expect(owned.dispose).toHaveBeenCalled(); d.unmount();
  });
  it("uses authoritative draft revisions, rejects stale edits and preserves topmost cancel ownership", async () => {
    const view = root(); await waitFor(() => expect(screen.queryByTestId("settings-back-btn")).toBeNull());
    const run = async (c: Parameters<NativeSettingsCallbacks["onCommand"]>[0]) => { let r!: Awaited<ReturnType<NativeSettingsCallbacks["onCommand"]>>; await act(async () => { r = await callbacks().onCommand(c); }); return r; };
    await run({ kind: "begin-preset" }); let d = controller.getSnapshot().modal!;
    await run({ kind: "set-preset-name", draftId: d.id, revision: d.revision, name: "Rapid" }); expect((await run({ kind: "set-preset-name", draftId: d.id, revision: d.revision, name: "Old" })).outcome.status).toBe("stale");
    await run({ kind: "begin-color", field: "explicit" }); d = controller.getSnapshot().modal!;
    await run({ kind: "preview-color", draftId: d.id, revision: d.revision, color: { space: "hex", value: "#ff0001" } }); d = controller.getSnapshot().modal!;
    await run({ kind: "cancel-color", draftId: d.id, revision: d.revision }); expect(controller.getSnapshot().modal?.kind).toBe("preset"); expect(controller.getSnapshot().presetDraft?.name).toBe("Rapid"); view.unmount();
  });
  it("disposes acquisitions after unmount and prevents old visit callbacks changing a new visit", async () => {
    const pending = deferred<NativeSettingsSession | null>(); native.mount.mockReturnValueOnce(pending.promise); const view = root(), old = callbacks();
    await act(async () => { await navigation.request({ kind: "back" }); }); const owned = session(); await act(async () => pending.resolve(owned)); expect(owned.dispose).toHaveBeenCalledTimes(1);
    await act(async () => { await navigation.request({ kind: "route", to: "/settings" }); }); expect((await old.onCommand({ kind: "begin-preset" })).outcome.status).toBe("stale"); expect(controller.getSnapshot().presetDraft).toBeNull(); view.unmount();
  });
});
