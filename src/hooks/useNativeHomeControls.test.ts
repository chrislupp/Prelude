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

import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NativeHomeControlsCallbacks, NativeHomeControlsSession, NativeHomeControlsState, NativeHomePresentation } from "../utils/desktop";
import { useNativeHomeControls } from "./useNativeHomeControls";

const native = vi.hoisted(() => ({ capable: vi.fn(), mount: vi.fn() }));
vi.mock("../utils/desktop", () => ({ canMountHomeControls: native.capable, mountHomeControls: native.mount }));

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
const inactive: NativeHomePresentation = { active: false, insets: { top: 0, right: 0, bottom: 0, left: 0 } };
const active: NativeHomePresentation = { active: true, insets: { top: 20, right: 50, bottom: 12, left: 0 } };
const initial: NativeHomeControlsState = { enabled: ["new", "open", "library", "settings"], appearance: "system" };
function session(presentation = active) {
  return { presentation, update: vi.fn(async () => presentation), dispose: vi.fn(async () => {}) };
}
function callbacks(index = 0): NativeHomeControlsCallbacks { return native.mount.mock.calls[index][1]; }

beforeEach(() => {
  native.capable.mockReset().mockReturnValue(true);
  native.mount.mockReset().mockResolvedValue(session());
});

describe("useNativeHomeControls", () => {
  it("keeps fallback without the capability or a supported session", async () => {
    native.capable.mockReturnValue(false);
    const first = renderHook(() => useNativeHomeControls(initial, vi.fn()));
    expect(first.result.current.active).toBe(false);
    expect(native.mount).not.toHaveBeenCalled();
    first.unmount();
    native.capable.mockReturnValue(true);
    native.mount.mockResolvedValue(null);
    const second = renderHook(() => useNativeHomeControls(initial, vi.fn()));
    await act(async () => {});
    expect(second.result.current).toEqual(inactive);
  });

  it("waits for an acknowledgement and keeps inactive sessions live for layout events", async () => {
    const pending = deferred<NativeHomeControlsSession | null>();
    const owned = session(inactive);
    native.mount.mockReturnValue(pending.promise);
    const command = vi.fn();
    const { result } = renderHook(() => useNativeHomeControls(initial, command));
    act(() => callbacks().onCommand("new"));
    expect(command).not.toHaveBeenCalled();
    expect(result.current.active).toBe(false);
    await act(async () => pending.resolve(owned));
    expect(owned.dispose).not.toHaveBeenCalled();
    act(() => callbacks().onPresentation(active));
    expect(result.current).toEqual(active);
    act(() => callbacks().onCommand("new"));
    expect(command).toHaveBeenCalledWith("new");
    act(() => callbacks().onPresentation(inactive));
    expect(result.current).toEqual(inactive);
  });

  it("disposes late acquisitions and ignores their callbacks", async () => {
    const pending = deferred<NativeHomeControlsSession | null>();
    const owned = session();
    native.mount.mockReturnValue(pending.promise);
    const command = vi.fn();
    const { unmount } = renderHook(() => useNativeHomeControls(initial, command));
    unmount();
    await act(async () => pending.resolve(owned));
    callbacks().onCommand("open");
    callbacks().onPresentation(active);
    expect(command).not.toHaveBeenCalled();
    expect(owned.dispose).toHaveBeenCalledTimes(1);
  });

  it("keeps an event delivered ahead of the acquisition promise newer than its initial snapshot", async () => {
    const pending = deferred<NativeHomeControlsSession | null>();
    native.mount.mockReturnValue(pending.promise);
    const { result } = renderHook(() => useNativeHomeControls(initial, vi.fn()));
    act(() => callbacks().onPresentation(active));
    expect(result.current.active).toBe(false);
    await act(async () => pending.resolve(session(inactive)));
    expect(result.current).toEqual(active);
  });

  it("ignores a retired visit's pending update and events after a fresh mount", async () => {
    const pending = deferred<NativeHomePresentation>();
    const old = session();
    old.update.mockReturnValue(pending.promise);
    native.mount.mockResolvedValue(old);
    const visit = renderHook(({ state }) => useNativeHomeControls(state, vi.fn()), { initialProps: { state: initial } });
    await waitFor(() => expect(visit.result.current.active).toBe(true));
    visit.rerender({ state: { ...initial, appearance: "light" } });
    visit.unmount();
    const current = session(inactive);
    native.mount.mockResolvedValue(current);
    const next = renderHook(() => useNativeHomeControls(initial, vi.fn()));
    await act(async () => {});
    await act(async () => {
      callbacks(0).onPresentation(active);
      pending.resolve(active);
    });
    expect(next.result.current).toEqual(inactive);
    expect(old.dispose).toHaveBeenCalledTimes(1);
    expect(current.dispose).not.toHaveBeenCalled();
  });

  it("uses the latest callback and state after delayed acquisition without reacquiring", async () => {
    const pending = deferred<NativeHomeControlsSession | null>();
    const owned = session();
    native.mount.mockReturnValue(pending.promise);
    const first = vi.fn();
    const latest = vi.fn();
    const next: NativeHomeControlsState = { enabled: [], appearance: "light" };
    const { rerender } = renderHook(({ state, command }) => useNativeHomeControls(state, command), {
      initialProps: { state: initial, command: first },
    });
    rerender({ state: next, command: latest });
    await act(async () => pending.resolve(owned));
    expect(owned.update).toHaveBeenCalledWith(next);
    act(() => callbacks().onCommand("new"));
    expect(latest).toHaveBeenCalledWith("new");
    expect(first).not.toHaveBeenCalled();
    rerender({ state: { ...next, enabled: [] }, command: first });
    expect(native.mount).toHaveBeenCalledTimes(1);
    expect(owned.update).toHaveBeenCalledTimes(1);
  });

  it.each(["light", "dark", "system"] as const)("updates appearance preference to %s using update results", async (appearance) => {
    const owned = session();
    const nextPresentation = { active: true, insets: { top: 65, right: 0, bottom: 44, left: 0 } };
    owned.update.mockResolvedValue(nextPresentation);
    native.mount.mockResolvedValue(owned);
    const start = { ...initial, appearance: appearance === "system" ? "light" as const : "system" as const };
    const { result, rerender } = renderHook(({ state }) => useNativeHomeControls(state, vi.fn()), { initialProps: { state: start as NativeHomeControlsState } });
    await waitFor(() => expect(result.current.active).toBe(true));
    rerender({ state: { ...initial, appearance } });
    await waitFor(() => expect(result.current).toEqual(nextPresentation));
    expect(owned.update).toHaveBeenCalledWith({ ...initial, appearance });
    expect(owned.presentation).toEqual(active);
  });

  it("does not let a stale update completion override a newer presentation callback", async () => {
    const pending = deferred<NativeHomePresentation>();
    const owned = session();
    owned.update.mockReturnValue(pending.promise);
    native.mount.mockResolvedValue(owned);
    const { result, rerender } = renderHook(({ state }) => useNativeHomeControls(state, vi.fn()), { initialProps: { state: initial } });
    await waitFor(() => expect(result.current.active).toBe(true));
    rerender({ state: { ...initial, enabled: [] } });
    const rotated = { ...active, insets: { top: 0, right: 76.5, bottom: 0, left: 22 } };
    act(() => callbacks().onPresentation(rotated));
    await act(async () => pending.resolve(active));
    expect(result.current).toEqual(rotated);
  });

  it("ignores an older update result when a later update has completed", async () => {
    const pending = deferred<NativeHomePresentation>();
    const owned = session();
    owned.update.mockReturnValueOnce(pending.promise).mockResolvedValueOnce(inactive);
    native.mount.mockResolvedValue(owned);
    const { result, rerender } = renderHook(({ state }) => useNativeHomeControls(state, vi.fn()), { initialProps: { state: initial } });
    await waitFor(() => expect(result.current.active).toBe(true));
    rerender({ state: { ...initial, appearance: "light" } });
    rerender({ state: { ...initial, appearance: "dark" } });
    await waitFor(() => expect(result.current.active).toBe(false));
    await act(async () => pending.resolve(active));
    expect(result.current).toEqual(inactive);
  });

  it("restores fallback on failed updates, retires callbacks, and cleans up once", async () => {
    const owned = session();
    owned.update.mockRejectedValue(new Error("update failed"));
    owned.dispose.mockRejectedValue(new Error("cleanup failed"));
    native.mount.mockResolvedValue(owned);
    const command = vi.fn();
    const { result, rerender, unmount } = renderHook(({ state }) => useNativeHomeControls(state, command), { initialProps: { state: initial } });
    await waitFor(() => expect(result.current.active).toBe(true));
    rerender({ state: { ...initial, enabled: [] } });
    await waitFor(() => expect(result.current).toEqual(inactive));
    act(() => { callbacks().onPresentation(active); callbacks().onCommand("new"); });
    expect(result.current.active).toBe(false);
    expect(command).not.toHaveBeenCalled();
    unmount();
    expect(owned.dispose).toHaveBeenCalledTimes(1);
  });

  it("falls back on rejected acquisition", async () => {
    native.mount.mockRejectedValue(new Error("old shell"));
    const { result } = renderHook(() => useNativeHomeControls(initial, vi.fn()));
    await act(async () => {});
    expect(result.current).toEqual(inactive);
  });

  it("says once whether the host took Home, so nothing starts by itself on a page the system draws", async () => {
    native.capable.mockReturnValue(false);
    const without = vi.fn();
    renderHook(() => useNativeHomeControls(initial, vi.fn(), without));
    expect(without.mock.calls).toEqual([[false]]);

    native.capable.mockReturnValue(true);
    const refused = vi.fn();
    native.mount.mockResolvedValue(null);
    renderHook(() => useNativeHomeControls(initial, vi.fn(), refused));
    await act(async () => {});
    expect(refused.mock.calls).toEqual([[false]]);

    // Taken while still saying inactive is taken: it can turn active later.
    // A later failure falls back without answering a second time.
    const taken = vi.fn();
    const owned = session(inactive);
    owned.update.mockRejectedValue(new Error("gone"));
    native.mount.mockResolvedValue(owned);
    const { rerender } = renderHook(({ state }) => useNativeHomeControls(state, vi.fn(), taken), { initialProps: { state: initial } });
    expect(taken).not.toHaveBeenCalled();
    await act(async () => {});
    rerender({ state: { ...initial, appearance: "dark" } });
    await act(async () => {});
    expect(owned.dispose).toHaveBeenCalled();
    expect(taken.mock.calls).toEqual([[true]]);
  });

  it("isolates StrictMode setup/cleanup and fast route re-entry from late old sessions", async () => {
    const first = deferred<NativeHomeControlsSession | null>();
    const retired = session();
    const current = session();
    native.mount.mockReturnValueOnce(first.promise).mockResolvedValueOnce(current);
    const command = vi.fn();
    const visit = renderHook(() => useNativeHomeControls(initial, command), { reactStrictMode: true });
    await waitFor(() => expect(visit.result.current.active).toBe(true));
    await act(async () => first.resolve(retired));
    act(() => callbacks(0).onCommand("new"));
    expect(command).not.toHaveBeenCalled();
    expect(retired.dispose).toHaveBeenCalledTimes(1);
    visit.unmount();
    const next = session(inactive);
    native.mount.mockResolvedValue(next);
    const reentry = renderHook(() => useNativeHomeControls(initial, command));
    await act(async () => {});
    act(() => callbacks(1).onPresentation(active));
    expect(reentry.result.current.active).toBe(false);
    expect(current.dispose).toHaveBeenCalledTimes(1);
    reentry.unmount();
    await act(async () => {});
    expect(next.dispose).toHaveBeenCalledTimes(1);
  });
});
