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
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { UpdateContextValue } from "../context/UpdateContext";
import type { UpdateSettings, UpdateState } from "../utils/desktop";
import { SettingsTestProviders } from "../context/settingsTestUtils";
import UpdatesPanel from "./UpdatesPanel";

const updates = vi.hoisted(() => ({ value: null as unknown as UpdateContextValue }));
let canAutoUpdateValue = true;

const desktopMocks = vi.hoisted(() => ({ getAppVersion: vi.fn(async () => "0.2.0") }));

vi.mock("../context/UpdateContext", async (importOriginal) => ({ ...await importOriginal<typeof import("../context/UpdateContext")>(), useUpdates: () => updates.value }));
vi.mock("../utils/desktop", async (importOriginal) => ({ ...await importOriginal<typeof import("../utils/desktop")>(), canAutoUpdate: () => canAutoUpdateValue, ...desktopMocks }));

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

const actions = {
  check: vi.fn(async () => undefined),
  download: vi.fn(async () => undefined),
  install: vi.fn(async () => undefined),
  dismiss: vi.fn(),
  updateSettings: vi.fn(async () => undefined),
  openReleasePage: vi.fn(async () => undefined),
};

function renderPanel(state: Partial<UpdateState> = {}, settings: UpdateSettings = { autoCheck: true, allowPrerelease: false }, supported = true) {
  updates.value = { getCurrent: () => ({ state: stateFixture(state), settings, supported }), state: stateFixture(state), settings, supported, visible: false, ...actions };
  return render(<SettingsTestProviders><UpdatesPanel /></SettingsTestProviders>);
}

describe("UpdatesPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    canAutoUpdateValue = true;
    desktopMocks.getAppVersion.mockResolvedValue("0.2.0");
  });

  it("shows the running version", async () => {
    desktopMocks.getAppVersion.mockResolvedValue("1.4.2");
    renderPanel();
    await waitFor(() => expect(screen.getByTestId("update-current-version")).toHaveTextContent("Prelude 1.4.2"));
  });

  it("reflects the persisted settings", () => {
    renderPanel({}, { autoCheck: false, allowPrerelease: true });
    expect(screen.getByTestId("update-auto-check")).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Include prerelease versions (may be unstable)" })).toBeChecked();
  });

  it("toggling auto-check persists just that key", async () => {
    renderPanel();
    await userEvent.click(screen.getByTestId("update-auto-check"));
    expect(actions.updateSettings).toHaveBeenCalledWith({ autoCheck: false });
  });

  it("toggling prereleases persists just that key", async () => {
    renderPanel();
    await userEvent.click(screen.getByTestId("update-allow-prerelease"));
    expect(actions.updateSettings).toHaveBeenCalledWith({ allowPrerelease: true });
  });

  it("Check now triggers a manual check", async () => {
    renderPanel();
    await userEvent.click(screen.getByTestId("update-check-btn"));
    expect(actions.check).toHaveBeenCalledTimes(1);
  });

  it("disables Check now while a check is already running", () => {
    renderPanel({ status: "checking" });
    expect(screen.getByTestId("update-check-btn")).toBeDisabled();
  });

  it("disables Check now while downloading", () => {
    renderPanel({ status: "downloading" });
    expect(screen.getByTestId("update-check-btn")).toBeDisabled();
  });

  it("offers a download once an update is available", async () => {
    renderPanel({ status: "available", availableVersion: "0.3.0" });
    await userEvent.click(screen.getByTestId("update-panel-download-btn"));
    expect(actions.download).toHaveBeenCalledTimes(1);
  });

  it("reports the calm message when no feed is reachable", () => {
    renderPanel({ status: "unavailable", message: "No updates are available right now." });
    expect(screen.getByTestId("update-status")).toHaveTextContent("No updates are available right now.");
  });

  describe("when updates are not supported", () => {
    it("explains why and disables the toggles", () => {
      renderPanel({ status: "unsupported", message: "Automatic updates only run in a packaged build." }, undefined, false);
      expect(screen.getByTestId("update-unsupported")).toHaveTextContent("only run in a packaged build");
      expect(screen.getByTestId("update-auto-check")).toBeDisabled();
      expect(screen.getByTestId("update-allow-prerelease")).toBeDisabled();
      expect(screen.queryByTestId("update-check-btn")).not.toBeInTheDocument();
    });

    it("offers a manual route to the releases page", async () => {
      renderPanel({ status: "unsupported" }, undefined, false);
      await userEvent.click(screen.getByTestId("update-releases-btn"));
      expect(actions.openReleasePage).toHaveBeenCalledTimes(1);
    });
  });
});
