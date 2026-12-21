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

import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { strFromU8, unzipSync } from "fflate";
import { saveDialog, writeBinaryFile } from "../utils/desktop";
import DesktopHelp from "./DesktopHelp";
import { FEEDBACK_URL } from "../utils/appMenu";

vi.mock("../utils/desktop", () => ({
  saveDialog: vi.fn(),
  writeBinaryFile: vi.fn(),
}));

beforeAll(() => {
  // jsdom does not open modal dialogs.
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value() { this.open = true; } },
    close: { configurable: true, value() { this.open = false; } },
  });
});

afterEach(() => vi.unstubAllGlobals());

it("copies the public feedback address and warns about sharing sensitive information", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  render(<DesktopHelp topic="feedback" onClose={() => {}} />);
  expect(screen.getByText(/Reports are public/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
  expect(await screen.findByText("Link copied.")).toBeInTheDocument();
  expect(writeText).toHaveBeenCalledWith(FEEDBACK_URL);
});

it("selects the address for manual copying if the clipboard is unavailable", async () => {
  vi.stubGlobal("navigator", {});
  render(<DesktopHelp topic="feedback" onClose={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
  expect(await screen.findByText(/Link selected/)).toBeInTheDocument();
  const field = screen.getByRole("textbox") as HTMLInputElement;
  expect(field.value.slice(field.selectionStart!, field.selectionEnd!)).toBe(FEEDBACK_URL);
});

it("saves the installable report source only at the chosen location", async () => {
  vi.mocked(saveDialog).mockResolvedValueOnce(null).mockResolvedValueOnce("C:\\reports\\plugin.zip");
  vi.mocked(writeBinaryFile).mockResolvedValueOnce(undefined);
  render(<DesktopHelp topic="openmdao" onClose={() => {}} />);
  const button = screen.getByRole("button", { name: "Save Plugin…" });
  fireEvent.click(button);
  await waitFor(() => expect(button).toBeEnabled());
  expect(writeBinaryFile).not.toHaveBeenCalled();
  expect(screen.queryByRole("status")).toBeNull();
  fireEvent.click(button);
  expect(await screen.findByRole("status")).toHaveTextContent("Saved plugin.zip");
  const [[path, bytes]] = vi.mocked(writeBinaryFile).mock.calls;
  expect(path).toBe("C:\\reports\\plugin.zip");
  const files = unzipSync(bytes);
  expect(strFromU8(files["pyproject.toml"])).toContain('prelude = "prelude_report:register"');
  expect(strFromU8(files["prelude_report.py"])).toContain("def register():");
  expect(strFromU8(files.LICENSE)).toContain("Apache License");
});

it("shows a failed save and allows another attempt", async () => {
  vi.mocked(saveDialog).mockResolvedValueOnce("/reports/plugin.zip");
  vi.mocked(writeBinaryFile).mockRejectedValueOnce(new Error("Disk full"));
  render(<DesktopHelp topic="openmdao" onClose={() => {}} />);
  const button = screen.getByRole("button", { name: "Save Plugin…" });
  fireEvent.click(button);
  expect(await screen.findByRole("alert")).toHaveTextContent("Disk full");
  expect(button).toBeEnabled();
  expect(screen.queryByRole("status")).toBeNull();
});
