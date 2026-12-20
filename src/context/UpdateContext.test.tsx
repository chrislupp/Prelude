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
import { render, renderHook, screen, waitFor, act } from "@testing-library/react";
import type { UpdateSettings, UpdateState } from "../utils/desktop";
import { UpdateProvider, useUpdates } from "./UpdateContext";

let canAutoUpdateValue = true;
let pushState: ((state: UpdateState) => void) | null = null;
const unsubscribe = vi.fn();

const desktopMocks = vi.hoisted(() => ({
  getUpdateState: vi.fn(),
  getUpdateSettings: vi.fn(),
  checkForUpdates: vi.fn(async () => undefined),
  downloadUpdate: vi.fn(async () => undefined),
  installUpdate: vi.fn(async () => undefined),
  setUpdateSettings: vi.fn(),
  openReleasePage: vi.fn(async () => undefined),
  onUpdateState: vi.fn(),
  getAppVersion: vi.fn(async () => "0.2.0"),
}));

vi.mock("../utils/desktop", () => ({
  canAutoUpdate: () => canAutoUpdateValue,
  ...desktopMocks,
}));

function stateFixture(patch: Partial<UpdateState> = {}): UpdateState {
  return {
    status: "idle",
    currentVersion: "0.2.0",
    availableVersion: null,
    releaseName: null,
    releaseNotes: null,
    releaseDate: null,
    percent: 0,
    transferred: 0,
    total: 0,
    bytesPerSecond: 0,
    message: null,
    trigger: null,
    checkedAt: null,
    ...patch,
  };
}

function Probe() {
  const { state, settings, supported, visible } = useUpdates();
  return (
    <div>
      <span data-testid="status">{state.status}</span>
      <span data-testid="version">{state.currentVersion}</span>
      <span data-testid="supported">{String(supported)}</span>
      <span data-testid="visible">{String(visible)}</span>
      <span data-testid="auto-check">{String(settings.autoCheck)}</span>
    </div>
  );
}

function renderProvider() {
  return render(
    <UpdateProvider>
      <Probe />
    </UpdateProvider>,
  );
}

describe("UpdateContext", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    canAutoUpdateValue = true;
    pushState = null;
    desktopMocks.getUpdateState.mockResolvedValue(stateFixture());
    desktopMocks.getUpdateSettings.mockResolvedValue({ autoCheck: true, allowPrerelease: false });
    desktopMocks.setUpdateSettings.mockResolvedValue({ autoCheck: false, allowPrerelease: false });
    desktopMocks.onUpdateState.mockImplementation((listener: (state: UpdateState) => void) => {
      pushState = listener;
      return unsubscribe;
    });
  });

  it("hydrates from the main process on mount", async () => {
    desktopMocks.getUpdateState.mockResolvedValue(stateFixture({ status: "up-to-date", currentVersion: "9.9.9" }));
    renderProvider();
    await waitFor(() => expect(screen.getByTestId("version")).toHaveTextContent("9.9.9"));
    expect(screen.getByTestId("status")).toHaveTextContent("up-to-date");
  });

  it("applies pushed state from the main process", async () => {
    renderProvider();
    await waitFor(() => expect(pushState).not.toBeNull());
    act(() => pushState!(stateFixture({ status: "downloading", percent: 40 })));
    expect(screen.getByTestId("status")).toHaveTextContent("downloading");
  });

  it("unsubscribes on unmount", async () => {
    const { unmount } = renderProvider();
    await waitFor(() => expect(desktopMocks.onUpdateState).toHaveBeenCalled());
    unmount();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it("ignores a push that arrives after unmount", async () => {
    const { unmount } = renderProvider();
    await waitFor(() => expect(pushState).not.toBeNull());
    const push = pushState!;
    unmount();
    expect(() => act(() => push(stateFixture({ status: "downloaded" })))).not.toThrow();
  });

  it("never touches the bridge outside Electron", async () => {
    canAutoUpdateValue = false;
    renderProvider();
    await waitFor(() => expect(screen.getByTestId("supported")).toHaveTextContent("false"));
    expect(desktopMocks.getUpdateState).not.toHaveBeenCalled();
    expect(desktopMocks.getUpdateSettings).not.toHaveBeenCalled();
    expect(desktopMocks.onUpdateState).not.toHaveBeenCalled();
  });

  describe("notice visibility", () => {
    async function visibilityFor(patch: Partial<UpdateState>) {
      desktopMocks.getUpdateState.mockResolvedValue(stateFixture(patch));
      const { unmount } = renderProvider();
      await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent(patch.status!));
      const visible = screen.getByTestId("visible").textContent;
      // Cases below assert twice per test; clean up so queries stay unambiguous.
      unmount();
      return visible;
    }

    it("stays hidden for a failed automatic check", async () => {
      expect(await visibilityFor({ status: "error", trigger: "auto" })).toBe("false");
      expect(await visibilityFor({ status: "unavailable", trigger: "auto" })).toBe("false");
    });

    it("shows for a failed manual check", async () => {
      expect(await visibilityFor({ status: "error", trigger: "manual" })).toBe("true");
      expect(await visibilityFor({ status: "unavailable", trigger: "manual" })).toBe("true");
    });

    it("shows an available update regardless of trigger", async () => {
      expect(await visibilityFor({ status: "available", availableVersion: "0.3.0", trigger: "auto" })).toBe("true");
    });

    it("hides a version the user already dismissed", async () => {
      localStorage.setItem("prelude-update-dismissed", "0.3.0");
      expect(await visibilityFor({ status: "available", availableVersion: "0.3.0", trigger: "auto" })).toBe("false");
    });

    it("still shows a different version after an earlier dismissal", async () => {
      localStorage.setItem("prelude-update-dismissed", "0.3.0");
      expect(await visibilityFor({ status: "available", availableVersion: "0.4.0", trigger: "auto" })).toBe("true");
    });
  });

  it("persists a settings change through the bridge", async () => {
    function Toggle() {
      const { settings, updateSettings } = useUpdates();
      return (
        <button onClick={() => void updateSettings({ autoCheck: !settings.autoCheck })} data-testid="toggle">
          {String(settings.autoCheck)}
        </button>
      );
    }
    render(
      <UpdateProvider>
        <Toggle />
      </UpdateProvider>,
    );
    await waitFor(() => expect(screen.getByTestId("toggle")).toHaveTextContent("true"));
    await act(async () => {
      screen.getByTestId("toggle").click();
    });
    expect(desktopMocks.setUpdateSettings).toHaveBeenCalledWith({ autoCheck: false });
    await waitFor(() => expect(screen.getByTestId("toggle")).toHaveTextContent("false"));
  });

  it("does not let late hydration overwrite a pushed status or same-turn preference edit", async () => {
    let hydrate!: (state: UpdateState) => void;
    desktopMocks.getUpdateState.mockReturnValueOnce(new Promise<UpdateState>((resolve) => { hydrate = resolve; }));
    const { result } = renderHook(() => useUpdates(), { wrapper: UpdateProvider });
    await act(async () => {
      pushState!(stateFixture({ status: "available", availableVersion: "2.0.0" }));
      const pending = result.current.updateSettings({ autoCheck: false });
      expect(result.current.getCurrent!().settings.autoCheck).toBe(false);
      hydrate(stateFixture({ status: "idle" }));
      await pending;
    });
    expect(result.current.state.status).toBe("available");
    expect(result.current.settings.autoCheck).toBe(false);
  });

  it.each(["before", "after"])("restores persisted preferences when hydration arrives %s a failed startup edit", async (order) => {
    let hydrate!: (settings: UpdateSettings) => void;
    let rejectWrite!: (error: Error) => void;
    desktopMocks.getUpdateSettings.mockReturnValueOnce(new Promise<UpdateSettings>((resolve) => { hydrate = resolve; }));
    desktopMocks.setUpdateSettings.mockReturnValueOnce(new Promise<UpdateSettings>((_resolve, reject) => { rejectWrite = reject; }));
    const { result } = renderHook(() => useUpdates(), { wrapper: UpdateProvider });
    let edit!: Promise<void>;
    await act(async () => { edit = result.current.updateSettings({ autoCheck: false }).catch(() => {}); });
    const persisted = { autoCheck: false, allowPrerelease: true };
    if (order === "before") {
      await act(async () => { hydrate(persisted); });
      expect(result.current.settings).toEqual({ autoCheck: false, allowPrerelease: false });
    }
    await act(async () => { rejectWrite(Error("disk")); await edit; });
    if (order === "after") await act(async () => { hydrate(persisted); });
    expect(result.current.settings).toEqual(persisted);
    expect(result.current.getCurrent!().settings).toEqual(persisted);
  });

  it("does not replace a successful preference write with late startup preferences", async () => {
    let hydrate!: (settings: UpdateSettings) => void;
    desktopMocks.getUpdateSettings.mockReturnValueOnce(new Promise<UpdateSettings>((resolve) => { hydrate = resolve; }));
    const { result } = renderHook(() => useUpdates(), { wrapper: UpdateProvider });
    await act(async () => { await result.current.updateSettings({ autoCheck: false }); });
    await act(async () => { hydrate({ autoCheck: true, allowPrerelease: true }); });
    expect(result.current.settings).toEqual({ autoCheck: false, allowPrerelease: false });
    desktopMocks.setUpdateSettings.mockRejectedValueOnce(Error("disk"));
    await act(async () => { await result.current.updateSettings({ allowPrerelease: true }).catch(() => {}); });
    expect(result.current.settings).toEqual({ autoCheck: false, allowPrerelease: false });
  });

  it("serializes preference writes and rolls concurrent failures back to confirmed settings", async () => {
    const { result } = renderHook(() => useUpdates(), { wrapper: UpdateProvider });
    await act(async () => {});
    desktopMocks.setUpdateSettings.mockRejectedValueOnce(Error("first")).mockRejectedValueOnce(Error("second"));
    await act(async () => {
      const first = result.current.updateSettings({ autoCheck: false }).catch(() => {});
      const second = result.current.updateSettings({ allowPrerelease: true }).catch(() => {});
      expect(result.current.getCurrent!().settings).toEqual({ autoCheck: false, allowPrerelease: true });
      await Promise.all([first, second]);
    });
    expect(desktopMocks.setUpdateSettings.mock.calls).toEqual([[{ autoCheck: false }], [{ allowPrerelease: true }]]);
    expect(result.current.settings).toEqual({ autoCheck: true, allowPrerelease: false });
  });

});
