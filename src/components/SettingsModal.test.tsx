import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "../context/ThemeContext";
import SettingsModal from "./SettingsModal";

function renderModal(onClose = vi.fn()) {
  render(
    <ThemeProvider>
      <SettingsModal onClose={onClose} />
    </ThemeProvider>,
  );
  return onClose;
}

describe("SettingsModal", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove("light");
  });

  it("shows dark selected by default", () => {
    renderModal();
    expect(screen.getByTestId("theme-dark-btn")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("theme-light-btn")).toHaveAttribute("aria-pressed", "false");
  });

  it("clicking Light switches theme and persists it", async () => {
    renderModal();
    await userEvent.click(screen.getByTestId("theme-light-btn"));
    expect(screen.getByTestId("theme-light-btn")).toHaveAttribute("aria-pressed", "true");
    expect(document.documentElement.classList.contains("light")).toBe(true);
    expect(localStorage.getItem("prelude-theme")).toBe("light");
  });

  it("Done button calls onClose", async () => {
    const onClose = renderModal();
    await userEvent.click(screen.getByTestId("settings-close-btn"));
    expect(onClose).toHaveBeenCalled();
  });

  it("clicking the backdrop calls onClose, clicking the modal does not", async () => {
    const onClose = renderModal();
    await userEvent.click(screen.getByTestId("settings-modal"));
    expect(onClose).not.toHaveBeenCalled();
    await userEvent.click(screen.getByTestId("settings-backdrop"));
    expect(onClose).toHaveBeenCalled();
  });

  it("Escape calls onClose", async () => {
    const onClose = renderModal();
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalled();
  });
});
