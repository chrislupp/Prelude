// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "../context/ThemeContext";
import { DiagramStyleProvider } from "../context/DiagramStyleContext";
import { UpdateProvider } from "../context/UpdateContext";
import { findPalette } from "../theme/palette";
import SettingsModal from "./SettingsModal";

function renderModal(onClose = vi.fn()) {
  render(
    <ThemeProvider>
      <UpdateProvider>
        <DiagramStyleProvider>
          <SettingsModal onClose={onClose} />
        </DiagramStyleProvider>
      </UpdateProvider>
    </ThemeProvider>,
  );
  return onClose;
}

function storedStyle() {
  return JSON.parse(localStorage.getItem("prelude-diagram-style")!);
}

describe("SettingsModal", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove("light");
    document.documentElement.removeAttribute("style");
    delete document.documentElement.dataset.palette;
  });

  async function openAppearance() {
    renderModal();
    await userEvent.click(screen.getByTestId("settings-section-appearance"));
  }

  it("opens Diagram Style first and lists Appearance last", () => {
    renderModal();
    expect(screen.getByTestId("style-template-select")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Diagram Style|Appearance/ }).map((button) => button.textContent)).toEqual([
      "Diagram Style",
      "Appearance",
    ]);
  });

  it("shows dark selected by default", async () => {
    await openAppearance();
    expect(screen.getByTestId("theme-dark-btn")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("theme-light-btn")).toHaveAttribute("aria-pressed", "false");
  });

  it("clicking Light switches theme and persists it", async () => {
    await openAppearance();
    await userEvent.click(screen.getByTestId("theme-light-btn"));
    expect(screen.getByTestId("theme-light-btn")).toHaveAttribute("aria-pressed", "true");
    expect(document.documentElement.classList.contains("light")).toBe(true);
    expect(localStorage.getItem("prelude-theme")).toBe("light");
  });

  it("offers System alongside Light and Dark", async () => {
    await openAppearance();
    await userEvent.click(screen.getByTestId("theme-system-btn"));
    expect(screen.getByTestId("theme-system-btn")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("theme-dark-btn")).toHaveAttribute("aria-pressed", "false");
    expect(localStorage.getItem("prelude-theme")).toBe("system");
  });

  it("lists Prelude and the T3 Code themes, with Prelude selected by default", async () => {
    await openAppearance();
    for (const id of ["prelude", "t3-chat", "grove", "ocean", "ember", "iris"]) {
      expect(screen.getByTestId(`palette-${id}-btn`)).toBeInTheDocument();
    }
    expect(screen.getByTestId("palette-prelude-btn")).toHaveAttribute("aria-pressed", "true");
  });

  it("choosing a theme restyles the app and persists the choice", async () => {
    await openAppearance();
    await userEvent.click(screen.getByTestId("palette-grove-btn"));
    expect(screen.getByTestId("palette-grove-btn")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("palette-prelude-btn")).toHaveAttribute("aria-pressed", "false");
    expect(document.documentElement.dataset.palette).toBe("grove");
    expect(document.documentElement.style.getPropertyValue("--color-chrome-950")).toBe(
      findPalette("grove").modes.dark.chrome[950],
    );
    expect(localStorage.getItem("prelude-palette")).toBe("grove");
  });

  it("offers an Updates section showing the current version", async () => {
    renderModal();
    await userEvent.click(screen.getByTestId("settings-section-updates"));
    expect(screen.getByTestId("update-current-version")).toBeInTheDocument();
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

  describe("Diagram Style section", () => {
    async function openDiagramStyle() {
      renderModal();
      await userEvent.click(screen.getByTestId("settings-section-diagram-style"));
    }

    it("shows the template picker and color controls", async () => {
      await openDiagramStyle();
      expect(screen.getByTestId("style-template-select")).toBeInTheDocument();
      expect(screen.getByTestId("style-color-explicit")).toBeInTheDocument();
      expect(screen.getByTestId("style-color-boundary")).toBeInTheDocument();
    });

    it("applying a built-in template persists its style", async () => {
      await openDiagramStyle();
      await userEvent.selectOptions(screen.getByTestId("style-template-select"), "ink");
      const stored = storedStyle();
      expect(stored.baseId).toBe("ink");
      expect(stored.custom).toBe(false);
      expect(stored.style.elements.explicit.strokeColor).toBe("#1f2933");
    });

    it("editing a color marks the style as custom and persists the override", async () => {
      await openDiagramStyle();
      fireEvent.change(screen.getByTestId("style-color-driver"), { target: { value: "#ff0000" } });
      const stored = storedStyle();
      expect(stored.custom).toBe(true);
      expect(stored.style.elements.driver.strokeColor).toBe("#ff0000");
      expect((screen.getByTestId("style-template-select") as HTMLSelectElement).value).toBe("__custom");
    });

    it("pasting a hex code into the text field applies the color", async () => {
      await openDiagramStyle();
      fireEvent.change(screen.getByTestId("style-color-driver-hex"), { target: { value: "#ff6347" } });
      expect(storedStyle().style.elements.driver.strokeColor).toBe("#ff6347");
    });

    it("accepts shorthand, bare hex, and named CSS colors", async () => {
      await openDiagramStyle();
      fireEvent.change(screen.getByTestId("style-color-explicit-hex"), { target: { value: "#0af" } });
      expect(storedStyle().style.elements.explicit.strokeColor).toBe("#00aaff");
      fireEvent.change(screen.getByTestId("style-color-solver-hex"), { target: { value: "1a2b3c" } });
      expect(storedStyle().style.elements.solver.strokeColor).toBe("#1a2b3c");
      fireEvent.change(screen.getByTestId("style-color-datablock-hex"), { target: { value: "tomato" } });
      expect(storedStyle().style.elements.datablock.strokeColor).toBe("#ff6347");
    });

    it("hex, RGB, and HSL fields stay in sync when any one is edited", async () => {
      await openDiagramStyle();
      const hexField = screen.getByTestId("style-color-driver-hex") as HTMLInputElement;
      const rgbField = screen.getByTestId("style-color-driver-rgb") as HTMLInputElement;
      const hslField = screen.getByTestId("style-color-driver-hsl") as HTMLInputElement;

      fireEvent.change(rgbField, { target: { value: "255, 0, 0" } });
      expect(storedStyle().style.elements.driver.strokeColor).toBe("#ff0000");
      expect(hexField.value).toBe("#ff0000");
      expect(hslField.value).toBe("0, 100%, 50%");

      fireEvent.change(hslField, { target: { value: "120, 100%, 25%" } });
      expect(storedStyle().style.elements.driver.strokeColor).toBe("#008000");
      expect(hexField.value).toBe("#008000");
      expect(rgbField.value).toBe("0, 128, 0");

      fireEvent.change(hexField, { target: { value: "#0000ff" } });
      expect(rgbField.value).toBe("0, 0, 255");
      expect(hslField.value).toBe("240, 100%, 50%");
    });

    it("ignores unparseable text and snaps the field back on blur", async () => {
      await openDiagramStyle();
      const field = screen.getByTestId("style-color-driver-hex") as HTMLInputElement;
      fireEvent.change(field, { target: { value: "not-a-color" } });
      expect(storedStyle().style.elements?.driver).toBeUndefined();
      expect(field.value).toBe("not-a-color");
      fireEvent.blur(field);
      expect(field.value).toBe("#702082");
    });

    it("editing a number control persists the override", async () => {
      await openDiagramStyle();
      fireEvent.change(screen.getByTestId("style-connection-width"), { target: { value: "16" } });
      expect(storedStyle().style.connection.lineWidth).toBe(16);
    });

    it("Revert edits restores the base template", async () => {
      await openDiagramStyle();
      fireEvent.change(screen.getByTestId("style-color-driver"), { target: { value: "#ff0000" } });
      await userEvent.click(screen.getByTestId("style-reset-btn"));
      const stored = storedStyle();
      expect(stored.custom).toBe(false);
      expect(stored.style.elements?.driver).toBeUndefined();
    });

    it("restores the persisted style on a fresh mount", async () => {
      localStorage.setItem(
        "prelude-diagram-style",
        JSON.stringify({
          baseId: "classic",
          custom: true,
          style: { elements: { solver: { strokeColor: "#112233" } } },
          boundary: { groupStroke: "#a9c7e8", groupDash: "10 10" },
        }),
      );
      await openDiagramStyle();
      expect((screen.getByTestId("style-color-solver") as HTMLInputElement).value).toBe("#112233");
    });
  });
});
