// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import StoredFileModal from "./StoredFileModal";

function renderModal(overrides: Partial<Parameters<typeof StoredFileModal>[0]> = {}) {
  const props = {
    open: true,
    mode: "open" as const,
    files: ["alpha.json", "beta.json"],
    onCancel: vi.fn(),
    onConfirm: vi.fn(),
    ...overrides,
  };
  render(<StoredFileModal {...props} />);
  return props;
}

/**
 * Save mode selects the name a frame after opening, so Save As can be typed
 * straight over. Let that frame land before typing: if it arrives mid-keystroke
 * it selects what was typed and the next character replaces it.
 */
async function settle() {
  await act(async () => {
    await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
  });
}

describe("StoredFileModal", () => {
  it("renders nothing when closed", () => {
    renderModal({ open: false });
    expect(screen.queryByTestId("stored-file-modal")).not.toBeInTheDocument();
  });

  describe("open mode", () => {
    it("lists the stored diagrams", () => {
      renderModal();
      expect(screen.getByTestId("stored-file-alpha.json")).toBeInTheDocument();
      expect(screen.getByTestId("stored-file-beta.json")).toBeInTheDocument();
    });

    // Nothing is selected initially, so confirming would have no target.
    it("cannot confirm until a file is chosen", async () => {
      const props = renderModal();
      expect(screen.getByTestId("stored-file-confirm")).toBeDisabled();
      await userEvent.click(screen.getByTestId("stored-file-beta.json"));
      expect(screen.getByTestId("stored-file-confirm")).toBeEnabled();
      await userEvent.click(screen.getByTestId("stored-file-confirm"));
      expect(props.onConfirm).toHaveBeenCalledWith("beta.json");
    });

    it("explains the empty store rather than showing a blank list", () => {
      renderModal({ files: [] });
      expect(screen.getByTestId("stored-file-empty")).toBeInTheDocument();
    });
  });

  describe("save mode", () => {
    it("starts from the current file name", () => {
      renderModal({ mode: "save", initialName: "wing.json" });
      expect(screen.getByTestId("stored-file-name")).toHaveValue("wing.json");
    });

    it("appends .json so a bare name still saves as a diagram", async () => {
      const props = renderModal({ mode: "save", initialName: "" });
      await settle();
      await userEvent.type(screen.getByTestId("stored-file-name"), "wing");
      await userEvent.click(screen.getByTestId("stored-file-confirm"));
      expect(props.onConfirm).toHaveBeenCalledWith("wing.json");
    });

    it("does not double up an extension that is already there", async () => {
      const props = renderModal({ mode: "save", initialName: "wing.json" });
      await settle();
      await userEvent.click(screen.getByTestId("stored-file-confirm"));
      expect(props.onConfirm).toHaveBeenCalledWith("wing.json");
    });

    it("warns before replacing an existing file", async () => {
      renderModal({ mode: "save", initialName: "" });
      await settle();
      expect(screen.queryByTestId("stored-file-overwrite")).not.toBeInTheDocument();
      await userEvent.type(screen.getByTestId("stored-file-name"), "alpha");
      expect(screen.getByTestId("stored-file-overwrite")).toBeInTheDocument();
    });

    it("refuses a blank name", async () => {
      renderModal({ mode: "save", initialName: "x.json" });
      await settle();
      await userEvent.clear(screen.getByTestId("stored-file-name"));
      expect(screen.getByTestId("stored-file-confirm")).toBeDisabled();
    });

    it("tapping a listed file adopts its name", async () => {
      renderModal({ mode: "save", initialName: "untitled.json" });
      await settle();
      await userEvent.click(screen.getByTestId("stored-file-alpha.json"));
      expect(screen.getByTestId("stored-file-name")).toHaveValue("alpha.json");
    });
  });

  describe("dismissal", () => {
    it("closes on Escape", () => {
      const props = renderModal();
      fireEvent.keyDown(document, { key: "Escape" });
      expect(props.onCancel).toHaveBeenCalled();
    });

    // pointerdown, not mousedown: iOS does not reliably synthesize mouse
    // events for a tap.
    it("closes on a tap outside", () => {
      const props = renderModal();
      fireEvent.pointerDown(screen.getByTestId("stored-file-backdrop"));
      expect(props.onCancel).toHaveBeenCalled();
    });

    it("stays open when the tap lands inside", () => {
      const props = renderModal();
      fireEvent.pointerDown(screen.getByTestId("stored-file-modal"));
      expect(props.onCancel).not.toHaveBeenCalled();
    });
  });
});
