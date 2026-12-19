// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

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
