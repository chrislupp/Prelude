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

import { registerPlugin } from "@capacitor/core";
import type { PluginListenerHandle } from "@capacitor/core";
import type {
  HomeControlCommand,
  NativeHomeControlsCallbacks,
  NativeHomeControlsSession,
  NativeHomeControlsState,
  NativeHomePresentation,
  PlatformBridge,
} from "./types";

/** Exact JSON wire contract shared with Swift; see docs/plans/native-apple-controls.md. */
export interface HomeControlsMutation {
  /** A fresh UUID v4 per acquisition, opaque to native. */
  ownerId: string;
  /** Positive JS-safe integer; activate is 1, each update increments by one. */
  revision: number;
  state: NativeHomeControlsState;
}

export interface HomeControlsDeactivation {
  ownerId: string;
}

/** Both mutation replies and presentation events have this exact envelope. */
export interface HomeControlsPresentation extends NativeHomePresentation {
  ownerId: string;
  revision: number;
}

export interface HomeControlsCommand {
  ownerId: string;
  id: HomeControlCommand;
}

export interface PreludeHomeControlsPlugin {
  activate(options: HomeControlsMutation): Promise<HomeControlsPresentation>;
  update(options: HomeControlsMutation): Promise<HomeControlsPresentation>;
  deactivate(options: HomeControlsDeactivation): Promise<void>;
  addListener(event: "command", listener: (event: HomeControlsCommand) => void): Promise<PluginListenerHandle>;
  addListener(event: "presentation", listener: (event: HomeControlsPresentation) => void): Promise<PluginListenerHandle>;
}

export const PreludeHomeControls = registerPlugin<PreludeHomeControlsPlugin>("PreludeHomeControls");

const commands: readonly HomeControlCommand[] = ["new", "open", "library", "settings"];
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const inactive = (): NativeHomePresentation => ({ active: false, insets: { top: 0, right: 0, bottom: 0, left: 0 } });
const copyPresentation = (value: NativeHomePresentation): NativeHomePresentation => ({
  active: value.active,
  insets: { ...value.insets },
});

function objectWithKeys(value: unknown, keys: string[]): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    && Object.keys(value).length === keys.length && keys.every((key) => Object.prototype.hasOwnProperty.call(value, key));
}

function isCommand(value: unknown): value is HomeControlCommand {
  return typeof value === "string" && commands.includes(value as HomeControlCommand);
}

/** Validate before queueing and copy, so caller mutations cannot alter a queued request. */
function copyState(value: NativeHomeControlsState): NativeHomeControlsState {
  if (!objectWithKeys(value, ["enabled", "appearance"]) || !Array.isArray(value.enabled)
    || value.enabled.length > commands.length || !Array.from(value.enabled).every(isCommand)
    || new Set(value.enabled).size !== value.enabled.length
    || !["light", "dark", "system"].includes(value.appearance as string)) {
    throw new TypeError("Invalid native Home controls state");
  }
  return { enabled: [...value.enabled], appearance: value.appearance as NativeHomeControlsState["appearance"] };
}

function isPresentation(value: unknown): value is HomeControlsPresentation {
  return objectWithKeys(value, ["ownerId", "revision", "active", "insets"])
    && typeof value.ownerId === "string" && uuid.test(value.ownerId)
    && Number.isSafeInteger(value.revision) && (value.revision as number) > 0
    && typeof value.active === "boolean"
    && objectWithKeys(value.insets, ["top", "right", "bottom", "left"])
    && Object.values(value.insets).every((n) => typeof n === "number" && Number.isFinite(n) && n >= 0);
}

function samePresentation(a: NativeHomePresentation, b: NativeHomePresentation): boolean {
  return a.active === b.active && a.insets.top === b.insets.top && a.insets.right === b.insets.right
    && a.insets.bottom === b.insets.bottom && a.insets.left === b.insets.left;
}

function unsupported(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error
    && (error.code === "UNIMPLEMENTED" || error.code === "UNAVAILABLE");
}

/** Consumer exceptions must not interrupt native ownership or listener cleanup. */
function notify(callback: () => void): void {
  try { callback(); } catch { /* The consumer owns its callback errors. */ }
}

/**
 * One transport per bridge/controller. All mutations (including owner replacement)
 * share a queue. Never race an activation against a timeout: it may still show bars.
 */
export function createHomeControlsTransport(
  plugin: PreludeHomeControlsPlugin = PreludeHomeControls,
): NonNullable<PlatformBridge["mountHomeControls"]> {
  let tail = Promise.resolve();
  let latest: { dispose(): Promise<void> } | null = null;
  function enqueue<T>(work: () => Promise<T>): Promise<T> {
    const result = tail.then(work);
    tail = result.then(() => {}, () => {});
    return result;
  }

  return async (input: NativeHomeControlsState, callbacks: NativeHomeControlsCallbacks) => {
    const initialState = copyState(input);
    if (typeof crypto.randomUUID !== "function") return null;
    const ownerId = crypto.randomUUID();
    // Retire the old owner synchronously, before any asynchronous listener setup.
    const previousCleanup = latest?.dispose();
    let closed = false;
    let ready = false;
    let attemptedActivation = false;
    let unavailableActivation = false;
    let revision = 1;
    let enabled = initialState.enabled;
    let pendingUpdates = 0;
    let mutating = true;
    let current = inactive();
    let buffered: NativeHomePresentation | null = null;
    const handles: PluginListenerHandle[] = [];
    let cleanupResult: Promise<void> | undefined;
    let disposal: Promise<void> | undefined;

    // Called only inside the queue, after all pending listener/activation work.
    function cleanup(): Promise<void> {
      if (!cleanupResult) cleanupResult = (async () => {
        closed = true;
        ready = false;
        if (latest === owner) latest = null;
        const failures: unknown[] = [];
        if (attemptedActivation) {
          try { await plugin.deactivate({ ownerId }); }
          catch (error) { if (!unavailableActivation || !unsupported(error)) failures.push(error); }
        }
        // Attempt every removal even if native deactivation or one removal fails.
        const removals = await Promise.allSettled(handles.map(async (handle) => handle.remove()));
        for (const removal of removals) if (removal.status === "rejected") failures.push(removal.reason);
        if (failures.length) throw Object.assign(new Error("Native Home controls cleanup failed"), { cause: failures });
      })();
      return cleanupResult;
    }

    const owner = {
      dispose(): Promise<void> {
        closed = true;
        ready = false;
        if (latest === owner) latest = null;
        if (!disposal) disposal = enqueue(cleanup);
        return disposal;
      },
    };
    latest = owner;

    function publish(value: NativeHomePresentation): void {
      const changed = !samePresentation(current, value);
      current = copyPresentation(value);
      if (changed && ready) notify(() => callbacks.onPresentation(copyPresentation(current)));
    }

    function acknowledge(value: unknown): NativeHomePresentation {
      if (!isPresentation(value) || value.ownerId !== ownerId || value.revision !== revision) {
        throw new TypeError("Invalid native Home controls acknowledgement");
      }
      // A layout event for this revision delivered during the call is newer than
      // its acknowledgement sample. Native must discard obsolete layout probes.
      const result = buffered ?? copyPresentation(value);
      buffered = null;
      return result;
    }

    return enqueue(async () => {
      try { await previousCleanup; }
      catch (error) {
        await cleanup();
        throw error;
      }
      try {
        if (closed) return await cleanup().then(() => null);
        handles.push(await plugin.addListener("command", (event: unknown) => {
          if (closed || !ready || mutating || pendingUpdates || !current.active
            || !objectWithKeys(event, ["ownerId", "id"]) || event.ownerId !== ownerId
            || !isCommand(event.id) || !enabled.includes(event.id)) return;
          const id = event.id;
          notify(() => callbacks.onCommand(id));
        }));
        if (closed) return await cleanup().then(() => null);
        handles.push(await plugin.addListener("presentation", (event: unknown) => {
          if (closed || !isPresentation(event) || event.ownerId !== ownerId || event.revision !== revision) return;
          if (mutating) buffered = copyPresentation(event);
          else publish(event);
        }));
        if (closed) return await cleanup().then(() => null);
        attemptedActivation = true;
        let reply: HomeControlsPresentation;
        try { reply = await plugin.activate({ ownerId, revision, state: initialState }); }
        catch (error) {
          unavailableActivation = unsupported(error);
          throw error;
        }
        if (closed) return await cleanup().then(() => null);
        current = copyPresentation(acknowledge(reply));
        mutating = false;
        ready = true;

        return {
          presentation: copyPresentation(current),
          update(input: NativeHomeControlsState): Promise<NativeHomePresentation> {
            if (closed) return Promise.reject(new Error("Native Home controls session is disposed"));
            let state: NativeHomeControlsState;
            try { state = copyState(input); } catch (error) { return Promise.reject(error); }
            pendingUpdates++;
            return enqueue(async () => {
              try {
                if (closed) throw new Error("Native Home controls session is disposed");
                if (!Number.isSafeInteger(revision + 1)) throw new Error("Native Home controls revision exhausted");
                revision++;
                mutating = true;
                buffered = null;
                enabled = state.enabled;
                const reply = await plugin.update({ ownerId, revision, state });
                if (closed) throw new Error("Native Home controls session is disposed");
                publish(acknowledge(reply));
                return copyPresentation(current);
              } catch (error) {
                // Consumers must restore fallback on a failed update, even if
                // they only subscribe to presentation changes.
                if (!closed) notify(() => callbacks.onPresentation(inactive()));
                await cleanup();
                throw error;
              } finally {
                pendingUpdates--;
                mutating = false;
              }
            });
          },
          dispose: owner.dispose,
        } satisfies NativeHomeControlsSession;
      } catch {
        await cleanup();
        return null;
      }
    });
  };
}
