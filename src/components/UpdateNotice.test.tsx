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
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { UpdateContextValue } from "../context/UpdateContext";
import type { UpdateState } from "../utils/desktop";
import UpdateNotice from "./UpdateNotice";

const updates = vi.hoisted(() => ({ value: null as unknown as UpdateContextValue }));
const diagram = vi.hoisted(() => ({ dirty: false }));

vi.mock("../context/UpdateContext", () => ({ useUpdates: () => updates.value }));
vi.mock("../context/DiagramContext", () => ({ useDiagram: () => diagram }));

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

function renderNotice(state: Partial<UpdateState>, visible = true) {
  updates.value = {
    state: stateFixture(state),
    settings: { autoCheck: true, allowPrerelease: false },
    supported: true,
    visible,
    ...actions,
  };
  return render(<UpdateNotice />);
}

describe("UpdateNotice", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    diagram.dirty = false;
  });

  it("renders nothing when the context says it is not visible", () => {
    renderNotice({ status: "available", availableVersion: "0.3.0" }, false);
    expect(screen.queryByTestId("update-notice")).not.toBeInTheDocument();
  });

  it("announces itself politely to assistive technology", () => {
    renderNotice({ status: "available", availableVersion: "0.3.0" });
    const notice = screen.getByTestId("update-notice");
    expect(notice).toHaveAttribute("role", "status");
    expect(notice).toHaveAttribute("aria-live", "polite");
  });

  it("shows the available version and its notes", () => {
    renderNotice({ status: "available", availableVersion: "0.3.0", releaseNotes: "Adds things" });
    expect(screen.getByTestId("update-notice")).toHaveTextContent("Prelude 0.3.0 is available");
    expect(screen.getByTestId("update-notice")).toHaveTextContent("Adds things");
  });

  it("renders release notes as text, never as markup", () => {
    renderNotice({
      status: "available",
      availableVersion: "0.3.0",
      releaseNotes: "<script>alert(1)</script><b>bold</b>",
    });
    const notice = screen.getByTestId("update-notice");
    expect(notice.querySelector("script")).toBeNull();
    expect(notice.querySelector("b")).toBeNull();
    expect(notice).toHaveTextContent("<script>alert(1)</script><b>bold</b>");
  });

  it("Download asks the main process to download", async () => {
    renderNotice({ status: "available", availableVersion: "0.3.0" });
    await userEvent.click(screen.getByTestId("update-download-btn"));
    expect(actions.download).toHaveBeenCalledTimes(1);
  });

  it("exposes download progress as a progressbar", () => {
    renderNotice({ status: "downloading", availableVersion: "0.3.0", percent: 42, transferred: 5e6, total: 12e6 });
    const bar = screen.getByTestId("update-progress");
    expect(bar).toHaveAttribute("role", "progressbar");
    expect(bar).toHaveAttribute("aria-valuenow", "42");
    expect(screen.getByTestId("update-notice")).toHaveTextContent("42%");
  });

  it("Restart Now installs when there is no unsaved work", async () => {
    renderNotice({ status: "downloaded", availableVersion: "0.3.0" });
    await userEvent.click(screen.getByTestId("update-restart-btn"));
    expect(actions.install).toHaveBeenCalledTimes(1);
  });

  it("does not install over unsaved work when the user cancels", async () => {
    // quitAndInstall() would close the window before the editor's own guard runs.
    diagram.dirty = true;
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(false);
    renderNotice({ status: "downloaded", availableVersion: "0.3.0" });
    await userEvent.click(screen.getByTestId("update-restart-btn"));
    expect(confirmSpy).toHaveBeenCalled();
    expect(actions.install).not.toHaveBeenCalled();
    confirmSpy.mockRestore();
  });

  it("installs over unsaved work once the user confirms", async () => {
    diagram.dirty = true;
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
    renderNotice({ status: "downloaded", availableVersion: "0.3.0" });
    await userEvent.click(screen.getByTestId("update-restart-btn"));
    expect(actions.install).toHaveBeenCalledTimes(1);
    confirmSpy.mockRestore();
  });

  it("labels Later so the install-on-quit behaviour is not a surprise", () => {
    renderNotice({ status: "downloaded", availableVersion: "0.3.0" });
    expect(screen.getByText("Later (installs when you quit)")).toBeInTheDocument();
  });

  it("shows the calm message for a manual check that found no feed", () => {
    renderNotice({ status: "unavailable", trigger: "manual", message: "No updates are available right now." });
    expect(screen.getByTestId("update-notice")).toHaveTextContent("No updates are available right now.");
  });

  it("dismiss hides the notice through the context", async () => {
    renderNotice({ status: "available", availableVersion: "0.3.0" });
    await userEvent.click(screen.getByTestId("update-dismiss-btn"));
    expect(actions.dismiss).toHaveBeenCalledTimes(1);
  });
});
