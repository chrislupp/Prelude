// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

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
