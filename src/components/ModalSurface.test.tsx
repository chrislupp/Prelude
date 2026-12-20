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

import { expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ConfirmDialog from "./ConfirmDialog";

it("keeps keyboard focus in the confirmation and returns it on dismissal", async () => {
  const cancel = vi.fn();
  const confirm = vi.fn();
  const host = render(<button>Remove</button>);
  const trigger = screen.getByRole("button");
  trigger.focus();
  const dialog = render(<ConfirmDialog title="Remove type?" message="This affects the library."
    onConfirm={confirm} onCancel={cancel} confirmLabel="Remove" backdropTestId="backdrop" confirmTestId="confirm" />);
  expect(screen.getByRole("dialog", { name: "Remove type?" })).toHaveAccessibleDescription("This affects the library.");
  const safe = screen.getByRole("button", { name: "Cancel" });
  const destructive = screen.getByTestId("confirm");
  for (const button of [safe, destructive]) button.getClientRects = () => [{}] as unknown as DOMRectList;
  expect(safe).toHaveFocus();
  await userEvent.tab({ shift: true });
  expect(destructive).toHaveFocus();
  await userEvent.tab();
  expect(safe).toHaveFocus();
  await userEvent.keyboard("{Escape}");
  expect(cancel).toHaveBeenCalledOnce();
  expect(confirm).not.toHaveBeenCalled();
  dialog.unmount();
  expect(trigger).toHaveFocus();
  host.unmount();
});
