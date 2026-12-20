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
import { useNativeHomeShelf } from "./useNativeHomeShelf";
import fixture from "../../docs/plans/fixtures/native-home-shelf.json";
import type { NativeHomeShelfState, NativeHomeShelfSession, MountNativeHomeShelf, HomeShelfCommand } from "../platform/preludeHomeShelfContract";
const native = vi.hoisted(() => ({ capable: vi.fn(), mount: vi.fn() }));
vi.mock("../utils/desktop", () => ({ canMountHomeShelf: native.capable, mountHomeShelf: native.mount }));
const state = fixture as NativeHomeShelfState;
const execute = vi.fn(async (_command: HomeShelfCommand) => ({ status: "applied" as const, error: null }));
const ack = (s: NativeHomeShelfState, active = true) => ({ ownerId: "11111111-1111-4111-8111-111111111111", revision: 1, surfaceId: s.surfaceId, active, insets: { top: 88, right: 0, bottom: 50, left: 0 } });
function session(s: NativeHomeShelfState): NativeHomeShelfSession { return { presentation: ack(s), update: vi.fn(async s => ack(s)), dispose: vi.fn(async () => {}) }; }
const callbacks = (): Parameters<MountNativeHomeShelf>[1] => native.mount.mock.calls.slice(-1)[0]![1];
function Fixture({ state: s = state }: { state?: NativeHomeShelfState }) {
  const result = useNativeHomeShelf(true, s, execute);
  return <output>{result.active ? `native:${result.insets.top}` : "fallback"}</output>;
}
const command = (revision = 1): HomeShelfCommand => ({ surfaceId: state.surfaceId, revision, action: { kind: "open", id: "recent-1" } });
beforeEach(() => { native.capable.mockReset().mockReturnValue(true); native.mount.mockReset().mockImplementation(async s => session(s)); execute.mockClear(); });
describe("native homeShelf acquisition", () => {
  it("keeps row actions current while preview images finish loading", async () => {
    const view = render(<Fixture />); await waitFor(() => expect(screen.getByText("native:88")).toBeInTheDocument());
    const old = callbacks();
    view.rerender(<Fixture state={{ ...state, recent: state.recent.map(row => ({ ...row, status: "ready", preview: "png" })) }} />);
    await act(async () => { expect((await old.onCommand(command())).status).toBe("applied"); });
    view.unmount();
  });
  it("keeps fallback until acknowledged and returns it on presentation loss", async () => {
    let resolve!: (s: NativeHomeShelfSession) => void;
    native.mount.mockReturnValue(new Promise<NativeHomeShelfSession>(r => { resolve = r; }));
    const view = render(<Fixture />); expect(screen.getByText("fallback")).toBeInTheDocument();
    await act(async () => resolve(session(state))); expect(screen.getByText("native:88")).toBeInTheDocument();
    act(() => callbacks().onPresentation(ack(state, false))); expect(screen.getByText("fallback")).toBeInTheDocument(); view.unmount();
  });
  it("rejects old surface revisions and releases late acquisitions", async () => {
    const view = render(<Fixture />); await waitFor(() => expect(screen.getByText("native:88")).toBeInTheDocument());
    const old = callbacks();
    await act(async () => { expect((await old.onCommand(command())).status).toBe("applied"); });
    view.rerender(<Fixture state={{ ...state, recent: [] }} />);
    await act(async () => { expect((await old.onCommand(command())).status).toBe("stale"); });
    expect(execute).toHaveBeenCalledTimes(1);
    view.unmount(); expect((await old.onCommand(command(2))).status).toBe("stale");
    let resolve!: (s: NativeHomeShelfSession) => void;
    native.mount.mockReturnValue(new Promise<NativeHomeShelfSession>(r => { resolve = r; }));
    const late = render(<Fixture />), acquired = session(state); late.unmount();
    await act(async () => resolve(acquired)); expect(acquired.dispose).toHaveBeenCalledTimes(1);
  });
  it("blocks overlapping command delivery even before React renders", async () => {
    let resolve!: (r: { status: "applied"; error: null }) => void;
    execute.mockImplementationOnce(() => new Promise(r => { resolve = r; }));
    const view = render(<Fixture />); await waitFor(() => expect(screen.getByText("native:88")).toBeInTheDocument());
    const first = callbacks().onCommand(command()); expect((await callbacks().onCommand(command())).status).toBe("stale");
    resolve({ status: "applied", error: null }); await first; expect(execute).toHaveBeenCalledTimes(1); view.unmount();
  });
});
