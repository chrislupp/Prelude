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

import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SettingsTestProviders } from "../context/settingsTestUtils";
import DiagramStylePanel from "./DiagramStylePanel";

const persistence = vi.hoisted(() => ({ save: vi.fn(), remove: vi.fn() }));
vi.mock("../utils/styleTemplates", async (importOriginal) => ({
  ...await importOriginal<typeof import("../utils/styleTemplates")>(),
  loadUserStyleTemplates: async () => [], saveUserStyleTemplate: persistence.save, deleteUserStyleTemplate: persistence.remove,
}));
// Actual D3 specimen and per-preset boundary behavior remains covered by Settings.test.
vi.mock("./StylePreview", () => ({ default: () => <span /> }));
beforeEach(() => { localStorage.clear(); vi.clearAllMocks(); persistence.save.mockResolvedValue(undefined); persistence.remove.mockResolvedValue(undefined); });
function mount() { render(<SettingsTestProviders><DiagramStylePanel /></SettingsTestProviders>); }

describe("Diagram Style through the shared controller", () => {
  it("shows the box controls without explanatory footnotes", () => {
    mount();
    expect(screen.getByTestId("style-padding-horizontal")).toBeInTheDocument();
    expect(screen.queryByText(/A box is its label|Changes apply to the open diagram/)).toBeNull();
  });

  it("names every hex input by its color role", () => {
    mount();
    const fields = screen.getAllByTestId(/^style-color-.*-hex$/);
    expect(fields.length).toBeGreaterThan(0);
    for (const field of fields) expect(field).toHaveAccessibleName();
  });

  it("validates the save form, reports write errors, retries and deletes the saved preset", async () => {
    mount(); await waitFor(() => expect(screen.getByTestId("style-template-save-btn")).toBeEnabled());
    fireEvent.change(screen.getByTestId("style-color-driver-hex"), { target: { value: "#123456" } });
    await userEvent.click(screen.getByTestId("style-template-save-btn"));
    await userEvent.click(screen.getByTestId("style-template-save-confirm-btn"));
    expect(screen.getByTestId("style-template-name-input")).toBeInvalid();
    expect(persistence.save).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId("style-template-name-input"), { target: { value: "  pReLuDe cLaSsIc  " } });
    await userEvent.click(screen.getByTestId("style-template-save-confirm-btn"));
    expect(screen.getByTestId("style-template-name-input")).toBeInvalid();
    expect(persistence.save).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId("style-template-name-input"), { target: { value: "My new style" } });
    persistence.save.mockRejectedValueOnce(Error("disk full"));
    await userEvent.click(screen.getByTestId("style-template-save-confirm-btn"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not save");
    expect(screen.getByTestId("style-template-name-input")).toHaveValue("My new style");
    await userEvent.click(screen.getByTestId("style-template-save-confirm-btn"));
    const written = persistence.save.mock.calls[1][0];
    expect(written.style.elements.driver.strokeColor).toBe("#123456");
    expect(await screen.findByTestId(`style-template-${written.id}-btn`)).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByTestId("style-template-name-input")).toBeNull();
    persistence.remove.mockRejectedValueOnce(Error("no permission"));
    await userEvent.click(screen.getByTestId(`style-template-${written.id}-delete-btn`));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not delete");
    await userEvent.click(screen.getByTestId(`style-template-${written.id}-delete-btn`));
    await waitFor(() => expect(screen.queryByTestId(`style-template-${written.id}-btn`)).toBeNull());
    expect(screen.getByTestId("style-color-driver-hex")).toHaveValue("#123456");
  });
  it("retains the name form under color editing, and the Settings chord does not close the color sheet", async () => {
    mount(); await waitFor(() => expect(screen.getByTestId("style-template-save-btn")).toBeEnabled());
    await userEvent.click(screen.getByTestId("style-template-save-btn"));
    fireEvent.change(screen.getByTestId("style-template-name-input"), { target: { value: "New style" } });
    const original = (screen.getByTestId("style-color-driver-hex") as HTMLInputElement).value;
    await userEvent.click(screen.getByTestId("style-color-driver"));
    fireEvent.change(screen.getByTestId("color-picker-hex"), { target: { value: "#123456" } });
    expect(screen.getByTestId("style-color-driver-hex")).toHaveValue("#123456");
    // The chord is swallowed while a sheet is up: Settings is already open, and
    // it is not a way to cancel.
    fireEvent.keyDown(document, { key: ",", ctrlKey: true });
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByTestId("style-color-driver-hex")).toHaveValue("#123456");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByTestId("style-color-driver-hex")).toHaveValue(original);
    expect(screen.getByTestId("style-template-name-input")).toHaveValue("New style");
  });
  it("explains adjusted values and lets users finish typing a multi-digit value", async () => {
    mount();
    const font = screen.getByTestId("style-font-size");
    fireEvent.change(font, { target: { value: "9999" } });
    expect(font).toHaveAccessibleDescription(/Applied 36/);
    fireEvent.blur(font);
    expect(font).toHaveValue(36);
    await userEvent.clear(font);
    await userEvent.type(font, "12");
    expect(font).toHaveValue(12);
    expect(font).toBeValid();
    expect(font).not.toHaveAttribute("aria-describedby");
    const color = screen.getByTestId("style-color-driver-hex");
    fireEvent.change(color, { target: { value: "oops" } });
    expect(color).toBeInvalid();
    expect(color).toHaveAccessibleDescription(/#2672af/);
    fireEvent.blur(color);
    expect(color).toHaveAccessibleDescription(/Color restored/);
  });

  it("retains a rejected font family and explains how to repair it", () => {
    mount();
    const font = screen.getByTestId("style-font-family");
    const name = "a".repeat(201);
    fireEvent.change(font, { target: { value: name } });
    expect(font).toHaveValue(name);
    expect(font).toHaveAccessibleDescription(/200 characters/);
    fireEvent.change(font, { target: { value: "Arial" } });
    expect(font).toBeValid();
    expect(font).not.toHaveAttribute("aria-describedby");
  });

  it("locks duplicate save submission while allowing newer style edits", async () => {
    let complete!: () => void;
    persistence.save.mockReturnValueOnce(new Promise<void>((resolve) => { complete = resolve; }));
    mount(); await waitFor(() => expect(screen.getByTestId("style-template-save-btn")).toBeEnabled());
    await userEvent.click(screen.getByTestId("style-template-save-btn"));
    fireEvent.change(screen.getByTestId("style-template-name-input"), { target: { value: "Captured" } });
    await userEvent.click(screen.getByTestId("style-template-save-confirm-btn"));
    expect(screen.getByTestId("style-template-save-confirm-btn")).toBeDisabled();
    fireEvent.change(screen.getByTestId("style-font-size"), { target: { value: "25" } });
    await act(async () => complete());
    expect(screen.getByTestId("style-font-size")).toHaveValue(25);
    expect(screen.getByTestId("style-edited-badge")).toBeInTheDocument();
    expect(persistence.save).toHaveBeenCalledOnce();
  });
});
