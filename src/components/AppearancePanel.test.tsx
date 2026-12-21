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
import { SettingsTestProviders } from "../context/settingsTestUtils";
import AppearancePanel from "./AppearancePanel";

const desktop = vi.hoisted(() => ({
  scope: "running" as "none" | "running" | "installed",
  getAppIcon: vi.fn(),
  setAppIcon: vi.fn(),
}));

vi.mock("../utils/desktop", async (importOriginal) => ({
  ...await importOriginal<typeof import("../utils/desktop")>(),
  appIconScope: () => desktop.scope,
  getAppIcon: desktop.getAppIcon,
  setAppIcon: desktop.setAppIcon,
}));

function renderPanel() {
  render(
    <SettingsTestProviders>
      <AppearancePanel />
    </SettingsTestProviders>,
  );
}

const pressed = (icon: string) => screen.getByTestId(`app-icon-${icon}-btn`).getAttribute("aria-pressed");

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  desktop.scope = "running";
  desktop.getAppIcon.mockResolvedValue("light");
  desktop.setAppIcon.mockImplementation(async (icon: string) => icon);
});

it("keeps tool labels off by default and remembers the choice", async () => {
  renderPanel();
  const labels = screen.getByLabelText("Show labels under toolbar icons");
  expect(labels).not.toBeChecked();
  await userEvent.click(labels);
  expect(labels).toBeChecked();
  expect(localStorage.getItem("prelude-toolbar-labels")).toBe("true");
});

describe("App Icon", () => {
  it("is not offered where the host cannot change its icon", () => {
    desktop.scope = "none";
    renderPanel();
    expect(screen.queryByTestId("app-icon-light-btn")).toBeNull();
    // Asking would reject: the web bridge treats reaching it as a bug.
    expect(desktop.getAppIcon).not.toHaveBeenCalled();
  });

  it("marks the icon the host reports, not a default", async () => {
    desktop.getAppIcon.mockResolvedValue("dark");
    renderPanel();
    await waitFor(() => expect(pressed("dark")).toBe("true"));
    expect(pressed("light")).toBe("false");
  });

  it("shows each icon it offers", () => {
    renderPanel();
    for (const icon of ["light", "dark"]) {
      expect(screen.getByTestId(`app-icon-${icon}-btn`).querySelector("img")).not.toBeNull();
    }
  });

  it("hands a choice to the host and marks it", async () => {
    renderPanel();
    await waitFor(() => expect(pressed("light")).toBe("true"));
    await userEvent.click(screen.getByTestId("app-icon-dark-btn"));
    expect(desktop.setAppIcon).toHaveBeenCalledWith("dark");
    expect(pressed("dark")).toBe("true");
  });

  it("does not ask again for the icon already in place", async () => {
    renderPanel();
    await waitFor(() => expect(pressed("light")).toBe("true"));
    await userEvent.click(screen.getByTestId("app-icon-light-btn"));
    expect(desktop.setAppIcon).not.toHaveBeenCalled();
  });

  it("puts the selection back when the host refuses", async () => {
    desktop.setAppIcon.mockRejectedValue(new Error("This device cannot change the app icon"));
    renderPanel();
    await waitFor(() => expect(pressed("light")).toBe("true"));
    await userEvent.click(screen.getByTestId("app-icon-dark-btn"));
    await waitFor(() => expect(pressed("light")).toBe("true"));
    expect(pressed("dark")).toBe("false");
  });

  it.each(["running", "installed"] as const)("keeps %s icon options free of explanatory notes", (scope) => {
    desktop.scope = scope;
    renderPanel();
    expect(screen.queryByTestId("app-icon-note")).toBeNull();
    expect(screen.queryByText(/Your choice is saved as the default/)).toBeNull();
    const suffix = scope === "running" ? " while Prelude is open" : "";
    expect(screen.getByTestId("app-icon-dark-btn")).toHaveAttribute("title", `Use the dark app icon${suffix}`);
  });
});
