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

import { describe, expect, it, vi } from "vitest";
import fixtures from "../../docs/plans/fixtures/native-home-controls.json";
import { createHomeControlsTransport } from "./preludeHomeControls";
import type {
  HomeControlsMutation,
  HomeControlsPresentation,
  PreludeHomeControlsPlugin,
} from "./preludeHomeControls";
import type { NativeHomeControlsSession, NativeHomeControlsState } from "./types";

const state: NativeHomeControlsState = { enabled: ["new", "open", "library", "settings"], appearance: "system" };
const otherOwner = "22222222-2222-4222-8222-222222222222";
const insets = { top: 24, right: 84, bottom: 34, left: 0 };
const off = { active: false, insets: { top: 0, right: 0, bottom: 0, left: 0 } };

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function harness() {
  const listeners: Record<string, ((value: unknown) => void)[]> = { command: [], presentation: [] };
  const removals: ReturnType<typeof vi.fn>[] = [];
  const order: string[] = [];
  const reply = (request: HomeControlsMutation): HomeControlsPresentation => ({
    ownerId: request.ownerId, revision: request.revision, active: true, insets: { ...insets },
  });
  const plugin = {
    addListener: vi.fn(async (event: "command" | "presentation", listener: (value: unknown) => void) => {
      order.push(event);
      listeners[event].push(listener);
      const remove = vi.fn(async () => {});
      removals.push(remove);
      return { remove };
    }),
    activate: vi.fn(async (request: HomeControlsMutation) => { order.push("activate"); return reply(request); }),
    update: vi.fn(async (request: HomeControlsMutation) => { order.push("update"); return reply(request); }),
    deactivate: vi.fn(async (_request: { ownerId: string }) => { order.push("deactivate"); }),
  };
  const mount = createHomeControlsTransport(plugin as PreludeHomeControlsPlugin);
  const callbacks = { onCommand: vi.fn(), onPresentation: vi.fn() };
  const emit = (event: "command" | "presentation", value: unknown) => listeners[event].forEach((listener) => listener(value));
  const acquire = async () => {
    const session = await mount(state, callbacks);
    expect(session).not.toBeNull();
    return session as NativeHomeControlsSession;
  };
  return { plugin, callbacks, order, removals, listeners, mount, emit, reply, acquire };
}

describe("native Home controls transport", () => {
  it("leaves controls unacquired when the runtime cannot create owner UUIDs", async () => {
    const h = harness();
    const randomUUID = vi.spyOn(crypto, "randomUUID");
    try {
      Object.defineProperty(crypto, "randomUUID", { configurable: true, value: undefined });
      await expect(h.mount(state, h.callbacks)).resolves.toBeNull();
      expect(h.plugin.addListener).not.toHaveBeenCalled();
    } finally { randomUUID.mockRestore(); }
  });

  it("registers both listeners before activating and filters disabled/unknown commands", async () => {
    const h = harness();
    const session = await h.mount({ enabled: ["settings"], appearance: "light" }, h.callbacks);
    const request = h.plugin.activate.mock.calls[0][0];
    expect(h.order).toEqual(["command", "presentation", "activate"]);
    expect(request).toEqual({ ownerId: expect.any(String), revision: 1, state: { enabled: ["settings"], appearance: "light" } });
    expect(request.ownerId).toMatch(/^[0-9a-f-]{36}$/);
    expect(session?.presentation).toEqual({ active: true, insets });
    expect(h.callbacks.onPresentation).not.toHaveBeenCalled();
    for (const event of [null, {}, { ownerId: request.ownerId, id: "open" },
      { ownerId: request.ownerId, id: "eval" }, { ownerId: otherOwner, id: "settings" },
      { ownerId: request.ownerId, id: "settings", script: "bad" }]) h.emit("command", event);
    h.emit("command", { ownerId: request.ownerId, id: "settings" });
    expect(h.callbacks.onCommand).toHaveBeenCalledExactlyOnceWith("settings");
    await session?.dispose();
  });

  it("keeps fallback after an inactive acknowledgement and can accept a later settled layout", async () => {
    const h = harness();
    h.plugin.activate.mockImplementation(async (request) => ({ ...h.reply(request), ...off }));
    const session = await h.acquire();
    const request = h.plugin.activate.mock.calls[0][0];
    expect(session.presentation).toEqual(off);
    h.emit("command", { ownerId: request.ownerId, id: "new" });
    expect(h.callbacks.onCommand).not.toHaveBeenCalled();
    h.emit("presentation", h.reply(request));
    h.emit("presentation", h.reply(request));
    expect(h.callbacks.onPresentation).toHaveBeenCalledExactlyOnceWith({ active: true, insets });
    h.emit("command", { ownerId: request.ownerId, id: "new" });
    expect(h.callbacks.onCommand).toHaveBeenCalledExactlyOnceWith("new");
    await session.dispose();
  });

  it("uses a layout event received during activation in preference to the reply sample", async () => {
    const h = harness();
    h.plugin.activate.mockImplementation(async (request) => {
      h.emit("command", { ownerId: request.ownerId, id: "new" });
      h.emit("presentation", { ...h.reply(request), insets: { ...insets, right: 12.5 } });
      return h.reply(request);
    });
    const session = await h.acquire();
    expect(session.presentation.insets.right).toBe(12.5);
    expect(h.callbacks.onCommand).not.toHaveBeenCalled();
    expect(h.callbacks.onPresentation).not.toHaveBeenCalled();
    await session.dispose();
  });

  it("waits for a delayed listener handle before activation and removes it when superseded", async () => {
    const h = harness();
    const handle = { remove: vi.fn(async () => {}) };
    const pending = deferred<typeof handle>();
    h.plugin.addListener.mockImplementationOnce(() => pending.promise);
    const first = h.mount(state, h.callbacks);
    await vi.waitFor(() => expect(h.plugin.addListener).toHaveBeenCalledTimes(1));
    const second = h.mount(state, h.callbacks);
    expect(h.plugin.activate).not.toHaveBeenCalled();
    pending.resolve(handle);
    await expect(first).resolves.toBeNull();
    const session = await second;
    expect(handle.remove).toHaveBeenCalledOnce();
    expect(h.plugin.activate).toHaveBeenCalledOnce();
    expect(h.plugin.deactivate).not.toHaveBeenCalled();
    await session?.dispose();
  });

  it("cleans partial subscriptions when either listener registration fails", async () => {
    for (const failureIndex of [0, 1]) {
      const h = harness();
      if (failureIndex === 1) h.plugin.addListener.mockImplementationOnce(async () => {
        const handle = { remove: vi.fn(async () => {}) };
        h.removals.push(handle.remove);
        return handle;
      });
      h.plugin.addListener.mockRejectedValueOnce(new Error("missing plugin"));
      await expect(h.mount(state, h.callbacks)).resolves.toBeNull();
      expect(h.plugin.activate).not.toHaveBeenCalled();
      h.removals.forEach((remove) => expect(remove).toHaveBeenCalledOnce());
    }
  });

  it("handles missing activate and deactivate methods in an older shell", async () => {
    const h = harness();
    const missing = { code: "UNIMPLEMENTED" };
    h.plugin.activate.mockRejectedValue(missing);
    h.plugin.deactivate.mockRejectedValue(missing);
    await expect(h.mount(state, h.callbacks)).resolves.toBeNull();
    expect(h.plugin.deactivate).toHaveBeenCalledOnce();
    h.removals.forEach((remove) => expect(remove).toHaveBeenCalledOnce());
  });

  it("deactivates even when activation rejects after possibly applying bars", async () => {
    const h = harness();
    h.plugin.activate.mockRejectedValue(new Error("layout failed"));
    await expect(h.mount(state, h.callbacks)).resolves.toBeNull();
    expect(h.order).toEqual(["command", "presentation", "deactivate"]);
    h.removals.forEach((remove) => expect(remove).toHaveBeenCalledOnce());
  });

  it("serializes owner replacement behind late activation and cleans it before activating again", async () => {
    const h = harness();
    const activation = deferred<HomeControlsPresentation>();
    h.plugin.activate.mockImplementationOnce(() => activation.promise);
    const first = h.mount(state, h.callbacks);
    await vi.waitFor(() => expect(h.plugin.activate).toHaveBeenCalledOnce());
    const firstRequest = h.plugin.activate.mock.calls[0][0];
    const secondCallbacks = { onCommand: vi.fn(), onPresentation: vi.fn() };
    const second = h.mount(state, secondCallbacks);
    h.emit("presentation", h.reply(firstRequest));
    h.emit("command", { ownerId: firstRequest.ownerId, id: "new" });
    expect(h.callbacks.onCommand).not.toHaveBeenCalled();
    expect(h.callbacks.onPresentation).not.toHaveBeenCalled();
    expect(h.plugin.deactivate).not.toHaveBeenCalled();
    activation.resolve(h.reply(firstRequest));
    await expect(first).resolves.toBeNull();
    const session = await second;
    expect(h.order).toEqual(["command", "presentation", "deactivate", "command", "presentation", "activate"]);
    expect(h.plugin.deactivate).toHaveBeenCalledExactlyOnceWith({ ownerId: firstRequest.ownerId });
    const secondRequest = h.plugin.activate.mock.calls[1][0];
    expect(secondRequest.ownerId).not.toBe(firstRequest.ownerId);
    h.emit("command", { ownerId: firstRequest.ownerId, id: "new" });
    h.emit("command", { ownerId: secondRequest.ownerId, id: "new" });
    expect(secondCallbacks.onCommand).toHaveBeenCalledExactlyOnceWith("new");
    await session?.dispose();
  });

  it("lets the React owner dispose immediately after a pending mount resolves", async () => {
    const h = harness();
    const activation = deferred<HomeControlsPresentation>();
    h.plugin.activate.mockImplementationOnce(() => activation.promise);
    const mounted = h.mount(state, h.callbacks).then(async (session) => {
      await session?.dispose();
      return session;
    });
    await vi.waitFor(() => expect(h.plugin.activate).toHaveBeenCalledOnce());
    const request = h.plugin.activate.mock.calls[0][0];
    activation.resolve(h.reply(request));
    const session = await mounted;
    h.emit("command", { ownerId: request.ownerId, id: "new" });
    expect(h.callbacks.onCommand).not.toHaveBeenCalled();
    expect(h.plugin.deactivate).toHaveBeenCalledExactlyOnceWith({ ownerId: request.ownerId });
    await session?.dispose();
    expect(h.plugin.deactivate).toHaveBeenCalledOnce();
  });

  it("serializes updates with monotonic revisions and blocks commands until all updates settle", async () => {
    const h = harness();
    const session = await h.acquire();
    const pending = deferred<HomeControlsPresentation>();
    h.plugin.update.mockImplementationOnce(() => pending.promise);
    const firstState: NativeHomeControlsState = { enabled: ["open"], appearance: "light" };
    const secondState: NativeHomeControlsState = { enabled: ["settings"], appearance: "dark" };
    const first = session.update(firstState);
    const second = session.update(secondState);
    firstState.enabled.push("new");
    secondState.enabled.length = 0;
    await vi.waitFor(() => expect(h.plugin.update).toHaveBeenCalledOnce());
    const request = h.plugin.update.mock.calls[0][0];
    expect(request.revision).toBe(2);
    expect(request.state).toEqual({ enabled: ["open"], appearance: "light" });
    h.emit("command", { ownerId: request.ownerId, id: "open" });
    expect(h.callbacks.onCommand).not.toHaveBeenCalled();
    h.emit("presentation", { ...h.reply(request), insets: { ...insets, top: 30 } });
    pending.resolve(h.reply(request));
    await expect(first).resolves.toEqual({ active: true, insets: { ...insets, top: 30 } });
    await expect(second).resolves.toEqual({ active: true, insets });
    expect(h.plugin.update.mock.calls[1][0]).toEqual({
      ownerId: request.ownerId, revision: 3, state: { enabled: ["settings"], appearance: "dark" },
    });
    h.callbacks.onPresentation.mockClear();
    // The old revision and a future revision must not overwrite current layout.
    h.emit("presentation", { ...h.reply(request), insets: { ...insets, top: 99 } });
    h.emit("presentation", { ...h.reply(request), revision: 4 });
    expect(h.callbacks.onPresentation).not.toHaveBeenCalled();
    h.emit("command", { ownerId: request.ownerId, id: "open" });
    h.emit("command", { ownerId: request.ownerId, id: "settings" });
    expect(h.callbacks.onCommand).toHaveBeenCalledExactlyOnceWith("settings");
    await session.dispose();
  });

  it("stops callbacks synchronously on disposal, waits for an in-flight update, and skips queued updates", async () => {
    const h = harness();
    const session = await h.acquire();
    const pending = deferred<HomeControlsPresentation>();
    h.plugin.update.mockImplementationOnce(() => pending.promise);
    const first = session.update(state);
    const second = session.update(state);
    // Attach rejection handlers before resolving the pending native mutation.
    const updates = Promise.allSettled([first, second]);
    await vi.waitFor(() => expect(h.plugin.update).toHaveBeenCalledOnce());
    const request = h.plugin.update.mock.calls[0][0];
    const disposal = session.dispose();
    expect(session.dispose()).toBe(disposal);
    h.emit("command", { ownerId: request.ownerId, id: "new" });
    h.emit("presentation", h.reply(request));
    expect(h.plugin.deactivate).not.toHaveBeenCalled();
    pending.resolve(h.reply(request));
    expect((await updates).map((value) => value.status)).toEqual(["rejected", "rejected"]);
    await disposal;
    expect(h.plugin.update).toHaveBeenCalledOnce();
    expect(h.plugin.deactivate).toHaveBeenCalledOnce();
    expect(h.callbacks.onCommand).not.toHaveBeenCalled();
    expect(h.callbacks.onPresentation).not.toHaveBeenCalled();
    await expect(session.update(state)).rejects.toThrow("disposed");
  });

  it("an old session's cleanup cannot deactivate its replacement", async () => {
    const h = harness();
    const first = await h.acquire();
    const second = await h.acquire();
    const firstOwner = h.plugin.activate.mock.calls[0][0].ownerId;
    await first.dispose();
    expect(h.plugin.deactivate).toHaveBeenCalledExactlyOnceWith({ ownerId: firstOwner });
    await expect(first.update(state)).rejects.toThrow("disposed");
    await second.dispose();
    expect(h.plugin.deactivate).toHaveBeenCalledTimes(2);
  });

  it.each([
    null, {}, { enabled: [], appearance: "blue" }, { enabled: ["eval"], appearance: "system" },
    { enabled: ["new", "new"], appearance: "dark" }, { enabled: new Array(1), appearance: "light" },
    { enabled: [], appearance: "system", script: "bad" }, { enabled: "new", appearance: "dark" },
  ])("rejects invalid state before acquisition or update: %j", async (invalid) => {
    const h = harness();
    await expect(h.mount(invalid as NativeHomeControlsState, h.callbacks)).rejects.toThrow("Invalid");
    expect(h.plugin.addListener).not.toHaveBeenCalled();
    const session = await h.acquire();
    await expect(session.update(invalid as NativeHomeControlsState)).rejects.toThrow("Invalid");
    expect(h.plugin.update).not.toHaveBeenCalled();
    const request = h.plugin.activate.mock.calls[0][0];
    h.emit("command", { ownerId: request.ownerId, id: "new" });
    expect(h.callbacks.onCommand).toHaveBeenCalledOnce();
    await session.dispose();
  });

  it.each([NaN, Infinity, -Infinity, -1, "24", null, undefined])("rejects nonfinite/negative/nonnumeric insets: %j", async (invalid) => {
    const h = harness();
    h.plugin.activate.mockImplementationOnce(async (request) => ({
      ...h.reply(request), insets: { ...insets, top: invalid as number },
    }));
    await expect(h.mount(state, h.callbacks)).resolves.toBeNull();
    expect(h.plugin.deactivate).toHaveBeenCalledOnce();
    const session = await h.acquire();
    const request = h.plugin.activate.mock.calls[1][0];
    h.emit("presentation", { ...h.reply(request), insets: { ...insets, top: invalid } });
    expect(h.callbacks.onPresentation).not.toHaveBeenCalled();
    await session.dispose();
  });

  it.each([
    { ownerId: otherOwner }, { revision: 0 }, { revision: -1 }, { revision: 2 },
    { revision: NaN }, { revision: Infinity }, { revision: Number.MAX_SAFE_INTEGER + 1 },
    { revision: 1.5 }, { active: "true" }, { insets: {} }, { insets: null }, { script: "bad" },
  ])("rejects malformed/mismatched acknowledgements and events: %j", async (invalid) => {
    const h = harness();
    h.plugin.activate.mockImplementationOnce(async (request) => ({ ...h.reply(request), ...invalid } as HomeControlsPresentation));
    await expect(h.mount(state, h.callbacks)).resolves.toBeNull();
    expect(h.plugin.deactivate).toHaveBeenCalledOnce();
    h.removals.forEach((remove) => expect(remove).toHaveBeenCalledOnce());
    const session = await h.acquire();
    const request = h.plugin.activate.mock.calls[1][0];
    h.emit("presentation", { ...h.reply(request), ...invalid });
    expect(h.callbacks.onPresentation).not.toHaveBeenCalled();
    await session.dispose();
  });

  it.each(["rejection", "stale", "invalid"])("retires a failed update (%s) and notifies fallback", async (failure) => {
    const h = harness();
    const session = await h.acquire();
    h.plugin.update.mockImplementationOnce(async (request) => {
      if (failure === "rejection") throw new Error("update failed");
      return { ...h.reply(request), ...(failure === "stale" ? { revision: request.revision - 1 } : { active: 1 }) } as HomeControlsPresentation;
    });
    await expect(session.update(state)).rejects.toThrow();
    expect(h.callbacks.onPresentation).toHaveBeenCalledExactlyOnceWith(off);
    expect(h.plugin.deactivate).toHaveBeenCalledOnce();
    h.removals.forEach((remove) => expect(remove).toHaveBeenCalledOnce());
    await session.dispose();
    await expect(session.update(state)).rejects.toThrow("disposed");
  });

  it("attempts every cleanup step on acquisition failure and exposes cleanup failure", async () => {
    const h = harness();
    h.plugin.activate.mockRejectedValue(new Error("failed activation"));
    h.plugin.deactivate.mockRejectedValue(new Error("failed deactivation"));
    await expect(h.mount(state, h.callbacks)).rejects.toThrow("cleanup failed");
    h.removals.forEach((remove) => expect(remove).toHaveBeenCalledOnce());
  });

  it("does not suppress a missing deactivate after successful activation", async () => {
    const h = harness();
    const session = await h.acquire();
    h.plugin.deactivate.mockRejectedValue({ code: "UNIMPLEMENTED" });
    await expect(session.dispose()).rejects.toThrow("cleanup failed");
    h.removals.forEach((remove) => expect(remove).toHaveBeenCalledOnce());
  });

  it("blocks the immediate replacement when the preceding owner's cleanup fails", async () => {
    const h = harness();
    await h.acquire();
    h.plugin.deactivate.mockRejectedValueOnce(new Error("native failed to clear bars"));
    await expect(h.mount(state, h.callbacks)).rejects.toThrow("cleanup failed");
    expect(h.plugin.activate).toHaveBeenCalledOnce();
    expect(h.plugin.addListener).toHaveBeenCalledTimes(2);
    h.removals.forEach((remove) => expect(remove).toHaveBeenCalledOnce());
    const session = await h.acquire();
    await session.dispose();
  });

  it("removes both handles even if one removal fails, and never calls consumers after disposal", async () => {
    const h = harness();
    const session = await h.acquire();
    const request = h.plugin.activate.mock.calls[0][0];
    h.removals[0].mockRejectedValue(new Error("remove failed"));
    await expect(session.dispose()).rejects.toThrow("cleanup failed");
    h.removals.forEach((remove) => expect(remove).toHaveBeenCalledOnce());
    h.emit("presentation", h.reply(request));
    h.emit("command", { ownerId: request.ownerId, id: "new" });
    expect(h.callbacks.onPresentation).not.toHaveBeenCalled();
    expect(h.callbacks.onCommand).not.toHaveBeenCalled();
  });

  it("isolates caller mutations and callback errors from transport state", async () => {
    const h = harness();
    h.callbacks.onCommand.mockImplementation(() => { throw new Error("consumer failed"); });
    h.callbacks.onPresentation.mockImplementation((presentation) => {
      presentation.insets.top = NaN;
      throw new Error("consumer failed");
    });
    const session = await h.acquire();
    const request = h.plugin.activate.mock.calls[0][0];
    session.presentation.active = false;
    session.presentation.insets.top = NaN;
    h.emit("command", { ownerId: request.ownerId, id: "new" });
    expect(h.callbacks.onCommand).toHaveBeenCalledOnce();
    h.plugin.update.mockImplementationOnce(async (update) => ({ ...h.reply(update), insets: { ...insets, top: 40 } }));
    await expect(session.update(state)).resolves.toEqual({ active: true, insets: { ...insets, top: 40 } });
    await session.dispose();
  });

  it("round-trips the shared JSON fixture through the actual adapter", async () => {
    const h = harness();
    const randomUUID = vi.spyOn(crypto, "randomUUID").mockReturnValue(fixtures.activate.ownerId as `${string}-${string}-${string}-${string}-${string}`);
    try {
      h.plugin.activate.mockResolvedValue(fixtures.activationReply);
      const session = await h.mount(fixtures.activate.state as NativeHomeControlsState, h.callbacks);
      expect(h.plugin.activate).toHaveBeenCalledExactlyOnceWith(fixtures.activate);
      h.plugin.update.mockResolvedValue(fixtures.updateReply);
      await session?.update(fixtures.update.state as NativeHomeControlsState);
      expect(h.plugin.update).toHaveBeenCalledExactlyOnceWith(fixtures.update);
      h.emit("command", fixtures.command);
      expect(h.callbacks.onCommand).toHaveBeenCalledExactlyOnceWith("settings");
      h.emit("presentation", fixtures.presentation);
      expect(h.callbacks.onPresentation).toHaveBeenLastCalledWith({ active: true, insets: fixtures.presentation.insets });
      h.emit("presentation", fixtures.inactivePresentation);
      expect(h.callbacks.onPresentation).toHaveBeenLastCalledWith(off);
      await session?.dispose();
      expect(h.plugin.deactivate).toHaveBeenCalledExactlyOnceWith(fixtures.deactivate);
    } finally { randomUUID.mockRestore(); }
  });
});
