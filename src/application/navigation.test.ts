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
import { createNavigationService } from "./navigation";
import type { NavigationLocation } from "./navigation";

const location = (route: NavigationLocation["route"], key = "initial", settingsOrigin: NavigationLocation["settingsOrigin"] = null): NavigationLocation =>
  ({ route, key, settingsOrigin });
const deferred = () => {
  let resolve!: (value: boolean) => void;
  const promise = new Promise<boolean>((done) => { resolve = done; });
  return { promise, resolve };
};

describe("navigation decisions", () => {
  it("commits synchronous decisions immediately and blocks same-tick/reentrant requests until router acknowledgment", async () => {
    const commit = vi.fn();
    const service = createNavigationService(location("/diagram"), commit);
    let reentrant;
    service.subscribe(() => {
      if (service.getSnapshot().busy) reentrant = service.request({ kind: "route", to: "/types" });
    });
    const first = service.request({ kind: "route", to: "/settings" });
    expect(commit).toHaveBeenCalledExactlyOnceWith("/settings", { from: "/diagram" });
    expect(await reentrant).toBe("blocked");
    expect(await service.request({ kind: "back" })).toBe("blocked");
    expect(await first).toBe("committed");
    // The provisional destination never replaces the actual router snapshot.
    expect(service.getSnapshot()).toMatchObject({ route: "/diagram", busy: true });
    service.observe(location("/settings", "settings", "/diagram"));
    expect(service.getSnapshot()).toMatchObject({ route: "/settings", busy: false, returnRoute: "/diagram" });
    expect(await service.request({ kind: "back" })).toBe("committed");
    expect(commit).toHaveBeenLastCalledWith("/diagram", null);
  });

  it.each([null, "/diagram"] as const)("Settings returns using the router's explicit origin %s", async (origin) => {
    const commit = vi.fn();
    const service = createNavigationService(location("/settings", "settings", origin), commit);
    await service.request({ kind: "back" });
    expect(commit).toHaveBeenCalledWith(origin ?? "/", null);
  });

  it("Types returns to diagram", async () => {
    const commit = vi.fn();
    const service = createNavigationService(location("/types"), commit);
    await service.request({ kind: "back" });
    expect(commit).toHaveBeenCalledWith("/diagram", null);
  });

  it("checks synchronous busy guards before opening any decision", async () => {
    const commit = vi.fn();
    const decide = vi.fn(() => true);
    const service = createNavigationService(location("/diagram"), commit);
    service.registerGuard("document", { revision: () => 1, decide });
    service.registerGuard("busy", { revision: () => 1, blocked: () => true });
    expect(await service.request({ kind: "back" })).toBe("blocked");
    expect(decide).not.toHaveBeenCalled();
    expect(commit).not.toHaveBeenCalled();
  });

  it("serializes reentrant busy checks and rejects a guard installed by a subscriber", async () => {
    const commit = vi.fn();
    const service = createNavigationService(location("/diagram"), commit);
    let nested;
    const remove = service.registerGuard("operation", {
      revision: () => 1,
      blocked: () => { nested = service.request({ kind: "back" }); return false; },
    });
    service.subscribe(() => {
      if (service.getSnapshot().busy) service.registerGuard("new-draft", { revision: () => 1, decide: () => false });
    });
    expect(await service.request({ kind: "back" })).toBe("stale");
    expect(await nested).toBe("blocked");
    remove();
    expect(commit).not.toHaveBeenCalled();
  });

  it("also rechecks a previously empty guard set after notifying subscribers", async () => {
    const commit = vi.fn();
    const service = createNavigationService(location("/diagram"), commit);
    service.subscribe(() => {
      if (service.getSnapshot().busy) service.registerGuard("new-draft", { revision: () => 1, decide: () => false });
    });
    expect(await service.request({ kind: "back" })).toBe("stale");
    expect(commit).not.toHaveBeenCalled();
  });

  it("preserves a cancelled dirty document and releases the transition", async () => {
    const commit = vi.fn();
    const service = createNavigationService(location("/diagram"), commit);
    service.registerGuard("document", { revision: () => "dirty:1", decide: () => false });
    expect(await service.request({ kind: "back" })).toBe("cancelled");
    expect(service.getSnapshot()).toMatchObject({ route: "/diagram", busy: false });
    expect(commit).not.toHaveBeenCalled();
  });

  it("rejects a confirmation/save result after document or draft revision changes", async () => {
    const pending = deferred();
    const commit = vi.fn();
    let revision = 1;
    const service = createNavigationService(location("/library"), commit);
    service.registerGuard("draft", { revision: () => revision, decide: () => pending.promise });
    const result = service.request({ kind: "back" });
    revision++;
    pending.resolve(true);
    expect(await result).toBe("stale");
    expect(commit).not.toHaveBeenCalled();
  });

  it("checks revisions even when a synchronous confirm callback changes the document", async () => {
    const commit = vi.fn();
    let revision = 1;
    const service = createNavigationService(location("/diagram"), commit);
    service.registerGuard("document", { revision: () => revision, decide: () => { revision++; return true; } });
    expect(await service.request({ kind: "back" })).toBe("stale");
    expect(commit).not.toHaveBeenCalled();
  });

  it("old cleanup cannot clear a newer guard, and replacement invalidates the old decision", async () => {
    const pending = deferred();
    const commit = vi.fn();
    const service = createNavigationService(location("/library"), commit);
    const cleanup = service.registerGuard("library", { revision: () => 1, decide: () => pending.promise });
    const result = service.request({ kind: "back" });
    service.registerGuard("library", { revision: () => 1, decide: () => false });
    cleanup();
    pending.resolve(true);
    expect(await result).toBe("stale");
    expect(await service.request({ kind: "back" })).toBe("cancelled");
    expect(commit).not.toHaveBeenCalled();
  });

  it("router changes invalidate old decisions without unlocking a newer transition", async () => {
    const old = deferred();
    const current = deferred();
    const commit = vi.fn();
    const service = createNavigationService(location("/library"), commit);
    const remove = service.registerGuard("library", { revision: () => 1, decide: () => old.promise });
    const result = service.request({ kind: "back" });
    service.observe(location("/settings", "external"));
    remove();
    service.registerGuard("settings", { revision: () => 1, decide: () => current.promise });
    const next = service.request({ kind: "back" });
    old.resolve(true);
    expect(await result).toBe("stale");
    expect(service.getSnapshot().busy).toBe(true);
    current.resolve(false);
    expect(await next).toBe("cancelled");
    expect(commit).not.toHaveBeenCalled();
  });

  it("rechecks operation guards after awaiting a decision and recovers from failure", async () => {
    const pending = deferred();
    let busy = false;
    const commit = vi.fn();
    const service = createNavigationService(location("/library"), commit);
    const remove = service.registerGuard("library", { revision: () => 1, blocked: () => busy, decide: () => pending.promise });
    const result = service.request({ kind: "back" });
    busy = true;
    pending.resolve(true);
    expect(await result).toBe("blocked");
    remove();
    service.registerGuard("failure", { revision: () => 1, decide: () => { throw new Error("unavailable"); } });
    expect(await service.request({ kind: "back" })).toBe("failed");
    expect(service.getSnapshot().busy).toBe(false);
    expect(commit).not.toHaveBeenCalled();
  });
});
