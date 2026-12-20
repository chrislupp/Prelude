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

import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SaveDiagramModal from "./SaveDiagramModal";

const clouds = [{ id: "icloud" as const, label: "iCloud" }];

function setup(overrides: Partial<React.ComponentProps<typeof SaveDiagramModal>> = {}) {
  const props = {
    open: true,
    initialName: "Wing Sizing",
    clouds,
    onSaveToCloud: vi.fn(async () => {}),
    onSaveToFile: vi.fn(async () => {}),
    onCancel: vi.fn(),
    ...overrides,
  };
  render(<SaveDiagramModal {...props} />);
  return props;
}

describe("SaveDiagramModal", () => {
  it("starts from the given name, selected so typing replaces it", () => {
    setup();
    const input = screen.getByTestId("save-diagram-name") as HTMLInputElement;
    expect(input.value).toBe("Wing Sizing");
    expect(document.activeElement).toBe(input);
    expect(input.selectionStart).toBe(0);
    expect(input.selectionEnd).toBe("Wing Sizing".length);
  });

  it("saves to the first cloud on Enter, under the trimmed name", async () => {
    const props = setup();
    const input = screen.getByTestId("save-diagram-name");
    await userEvent.clear(input);
    await userEvent.type(input, "  Aerostructures  {Enter}");
    expect(props.onSaveToCloud).toHaveBeenCalledWith("icloud", "Aerostructures");
  });

  it("passes the name on as the file name when saving to a file", async () => {
    const props = setup();
    await userEvent.click(screen.getByTestId("save-diagram-file"));
    expect(props.onSaveToFile).toHaveBeenCalledWith("Wing Sizing");
    expect(props.onSaveToCloud).not.toHaveBeenCalled();
  });

  it("will not save without a name", async () => {
    const props = setup();
    await userEvent.clear(screen.getByTestId("save-diagram-name"));
    await userEvent.click(screen.getByTestId("save-diagram-cloud-icloud"));
    expect(screen.getByTestId("save-diagram-name")).toHaveFocus();
    expect(screen.getByTestId("save-diagram-name")).toBeInvalid();
    await userEvent.click(screen.getByTestId("save-diagram-file"));
    expect(props.onSaveToFile).not.toHaveBeenCalled();
    await userEvent.keyboard("{Enter}");
    expect(props.onSaveToCloud).not.toHaveBeenCalled();
  });

  it("closes on Escape and shows the last error", async () => {
    const props = setup({ error: "You are signed out of iCloud." });
    expect(screen.getByTestId("save-diagram-error")).toHaveTextContent("signed out");
    await userEvent.keyboard("{Escape}");
    expect(props.onCancel).toHaveBeenCalled();
  });

  // The cloud was found signed out mid-save: the sheet stays to say so, and
  // the file is what is left to offer.
  it("offers only the file once no cloud is left, and Enter saves there", async () => {
    const props = setup({ clouds: [], error: "You’re signed out of iCloud." });
    expect(screen.getByTestId("save-diagram-error")).toHaveTextContent("signed out");
    expect(screen.queryByTestId("save-diagram-cloud-icloud")).toBeNull();
    await userEvent.keyboard("{Enter}");
    expect(props.onSaveToFile).toHaveBeenCalledWith("Wing Sizing");
    expect(props.onSaveToCloud).not.toHaveBeenCalled();
  });

  it("draws nothing while closed", () => {
    setup({ open: false });
    expect(screen.queryByTestId("save-diagram-backdrop")).toBeNull();
  });
});
