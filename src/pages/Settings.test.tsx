// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { ThemeProvider } from "../context/ThemeContext";
import { DiagramStyleProvider } from "../context/DiagramStyleContext";
import { UpdateProvider } from "../context/UpdateContext";
import { findPalette } from "../theme/palette";
import Settings from "./Settings";

/**
 * Mounts the page at /settings with the two screens it can be reached from
 * standing in as landing marks, so "the way out" is testable as a destination
 * rather than as a mocked call.
 */
function renderSettings(state?: { from: string }) {
  render(
    <MemoryRouter initialEntries={[{ pathname: "/settings", state }]}>
      <ThemeProvider>
        <UpdateProvider>
          <DiagramStyleProvider>
            <Routes>
              <Route path="/settings" element={<Settings />} />
              <Route path="/" element={<p>home screen</p>} />
              <Route path="/diagram" element={<p>diagram screen</p>} />
            </Routes>
          </DiagramStyleProvider>
        </UpdateProvider>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

function storedStyle() {
  return JSON.parse(localStorage.getItem("prelude-diagram-style")!);
}

describe("Settings", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove("light");
    document.documentElement.removeAttribute("style");
    delete document.documentElement.dataset.palette;
  });

  async function openDiagramStyle() {
    renderSettings();
    await userEvent.click(screen.getByTestId("settings-section-diagram-style"));
  }

  it("is a page with a heading, not a dialog over one", () => {
    renderSettings();
    expect(screen.getByRole("heading", { name: "Settings" })).toBeInTheDocument();
    expect(document.querySelector("[data-testid='settings-backdrop']")).toBeNull();
  });

  it("opens Appearance first and lists Diagram Style below it", () => {
    renderSettings();
    expect(screen.getByTestId("theme-dark-btn")).toBeInTheDocument();
    expect(
      screen
        .getAllByRole("button", { name: /^(Appearance|Diagram Style|Updates)$/ })
        .map((button) => button.textContent),
    ).toEqual(["Appearance", "Diagram Style", "Updates"]);
  });

  it("puts the way out at the top of the rail, above the page's own name", () => {
    renderSettings();
    const rail = screen.getByRole("navigation", { name: "Settings sections" });
    const back = screen.getByTestId("settings-back-btn");
    expect(rail).toContainElement(back);
    // Document order is the reading order: leave, then the title, then sections.
    expect(
      back.compareDocumentPosition(screen.getByRole("heading", { name: "Settings" })) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(back.querySelector("svg")).not.toBeNull();
  });

  describe("leaving", () => {
    it("returns to the home screen by default", async () => {
      renderSettings();
      await userEvent.click(screen.getByTestId("settings-back-btn"));
      expect(screen.getByText("home screen")).toBeInTheDocument();
    });

    it("returns to the diagram when it was opened from one", async () => {
      renderSettings({ from: "/diagram" });
      expect(screen.getByTestId("settings-back-btn")).toHaveTextContent("Back to Diagram");
      await userEvent.click(screen.getByTestId("settings-back-btn"));
      expect(screen.getByText("diagram screen")).toBeInTheDocument();
    });

    it("Escape leaves the same way the button does", async () => {
      renderSettings({ from: "/diagram" });
      await userEvent.keyboard("{Escape}");
      expect(screen.getByText("diagram screen")).toBeInTheDocument();
    });

    it("the shortcut that opens settings also closes it", async () => {
      renderSettings();
      await userEvent.keyboard("{Meta>},{/Meta}");
      expect(screen.getByText("home screen")).toBeInTheDocument();
    });
  });

  describe("Appearance section", () => {
    it("shows dark selected by default", () => {
      renderSettings();
      expect(screen.getByTestId("theme-dark-btn")).toHaveAttribute("aria-pressed", "true");
      expect(screen.getByTestId("theme-light-btn")).toHaveAttribute("aria-pressed", "false");
    });

    it("clicking Light switches theme and persists it", async () => {
      renderSettings();
      await userEvent.click(screen.getByTestId("theme-light-btn"));
      expect(screen.getByTestId("theme-light-btn")).toHaveAttribute("aria-pressed", "true");
      expect(document.documentElement.classList.contains("light")).toBe(true);
      expect(localStorage.getItem("prelude-theme")).toBe("light");
    });

    it("offers System alongside Light and Dark", async () => {
      renderSettings();
      await userEvent.click(screen.getByTestId("theme-system-btn"));
      expect(screen.getByTestId("theme-system-btn")).toHaveAttribute("aria-pressed", "true");
      expect(screen.getByTestId("theme-dark-btn")).toHaveAttribute("aria-pressed", "false");
      expect(localStorage.getItem("prelude-theme")).toBe("system");
    });

    it("lists Prelude and the T3 Code themes, with Prelude selected by default", () => {
      renderSettings();
      for (const id of ["prelude", "t3-chat", "grove", "ocean", "ember", "iris"]) {
        expect(screen.getByTestId(`palette-${id}-btn`)).toBeInTheDocument();
      }
      expect(screen.getByTestId("palette-prelude-btn")).toHaveAttribute("aria-pressed", "true");
    });

    it("choosing a theme restyles the app and persists the choice", async () => {
      renderSettings();
      await userEvent.click(screen.getByTestId("palette-grove-btn"));
      expect(screen.getByTestId("palette-grove-btn")).toHaveAttribute("aria-pressed", "true");
      expect(screen.getByTestId("palette-prelude-btn")).toHaveAttribute("aria-pressed", "false");
      expect(document.documentElement.dataset.palette).toBe("grove");
      expect(document.documentElement.style.getPropertyValue("--color-chrome-950")).toBe(
        findPalette("grove").modes.dark.chrome[950],
      );
      expect(localStorage.getItem("prelude-palette")).toBe("grove");
    });
  });

  it("offers an Updates section showing the current version", async () => {
    renderSettings();
    await userEvent.click(screen.getByTestId("settings-section-updates"));
    expect(screen.getByTestId("update-current-version")).toBeInTheDocument();
  });

  describe("Diagram Style section", () => {
    it("shows the template cards and color controls", async () => {
      await openDiagramStyle();
      expect(screen.getByTestId("style-template-classic-btn")).toBeInTheDocument();
      expect(screen.getByTestId("style-color-explicit")).toBeInTheDocument();
      expect(screen.getByTestId("style-color-boundary")).toBeInTheDocument();
    });

    it("applying a built-in template persists its style", async () => {
      await openDiagramStyle();
      await userEvent.click(screen.getByTestId("style-template-ink-btn"));
      const stored = storedStyle();
      expect(stored.baseId).toBe("ink");
      expect(stored.custom).toBe(false);
      expect(stored.style.elements.explicit.strokeColor).toBe("#1f2933");
      expect(screen.getByTestId("style-template-ink-btn")).toHaveAttribute("aria-pressed", "true");
      expect(screen.getByTestId("style-template-classic-btn")).toHaveAttribute("aria-pressed", "false");
    });

    it("editing a color marks the style as custom and persists the override", async () => {
      await openDiagramStyle();
      fireEvent.change(screen.getByTestId("style-color-driver-hex"), { target: { value: "#ff0000" } });
      const stored = storedStyle();
      expect(stored.custom).toBe(true);
      expect(stored.style.elements.driver.strokeColor).toBe("#ff0000");
      expect(screen.getByTestId("style-edited-badge")).toBeInTheDocument();
    });

    it("pasting a hex code into the text field applies the color", async () => {
      await openDiagramStyle();
      fireEvent.change(screen.getByTestId("style-color-driver-hex"), { target: { value: "#ff6347" } });
      expect(storedStyle().style.elements.driver.strokeColor).toBe("#ff6347");
    });

    it("offers one notation in the table and the rest in the picker", async () => {
      await openDiagramStyle();
      expect(screen.getByTestId("style-color-driver-hex")).toBeInTheDocument();
      // RGB and HSL used to sit beside the hex in every row; they moved into
      // the picker, where there is room to state a color properly.
      expect(screen.queryByTestId("style-color-driver-rgb")).toBeNull();
      expect(screen.queryByTestId("style-color-driver-hsl")).toBeNull();
    });

    it("opens the picker from a row's swatch, on the color that row holds", async () => {
      await openDiagramStyle();
      await userEvent.click(screen.getByTestId("style-color-driver"));
      expect(screen.getByRole("dialog", { name: "Driver color" })).toBeInTheDocument();
      expect((screen.getByTestId("color-picker-hex") as HTMLInputElement).value).toBe("702082");
    });

    it("a color chosen in the picker persists, and Cancel puts the old one back", async () => {
      await openDiagramStyle();
      await userEvent.click(screen.getByTestId("style-color-driver"));
      fireEvent.change(screen.getByTestId("color-picker-r"), { target: { value: "255" } });
      await userEvent.click(screen.getByTestId("color-picker-done"));
      expect(storedStyle().style.elements.driver.strokeColor).toBe("#ff2082");
      expect((screen.getByTestId("style-color-driver-hex") as HTMLInputElement).value).toBe("#ff2082");

      await userEvent.click(screen.getByTestId("style-color-driver"));
      fireEvent.change(screen.getByTestId("color-picker-hex"), { target: { value: "#000000" } });
      await userEvent.click(screen.getByTestId("color-picker-cancel"));
      expect(storedStyle().style.elements.driver.strokeColor).toBe("#ff2082");
    });

    it("the picker's Escape closes it without leaving the settings screen", async () => {
      await openDiagramStyle();
      await userEvent.click(screen.getByTestId("style-color-boundary"));
      await userEvent.keyboard("{Escape}");
      expect(screen.queryByTestId("color-picker")).toBeNull();
      expect(screen.getByTestId("style-live-preview")).toBeInTheDocument();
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
      fireEvent.change(screen.getByTestId("style-color-driver-hex"), { target: { value: "#ff0000" } });
      await userEvent.click(screen.getByTestId("style-reset-btn"));
      const stored = storedStyle();
      expect(stored.custom).toBe(false);
      expect(stored.style.elements?.driver).toBeUndefined();
      expect(screen.queryByTestId("style-edited-badge")).toBeNull();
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
      expect((screen.getByTestId("style-color-solver-hex") as HTMLInputElement).value).toBe("#112233");
    });

    describe("previews", () => {
      const previewSvg = (testId: string) =>
        decodeURIComponent(screen.getByTestId(testId).querySelector("img")!.getAttribute("src")!);

      it("draws a specimen carrying every element type", async () => {
        await openDiagramStyle();
        const svg = previewSvg("style-live-preview");
        // One element per type, plus the marks only a drawing can show: both
        // container boundaries, coupling points, and a process line.
        for (const id of ["opt", "mda", "aero", "struct", "sweep", "post", "perf", "consts", "cycle"]) {
          expect(svg, id).toContain(`id="${id}"`);
        }
        expect(svg).toContain('id="coupling"');
        expect(svg).toContain('id="processes"');
      });

      it("redraws the live preview when the style changes", async () => {
        await openDiagramStyle();
        const before = previewSvg("style-live-preview");
        // A colour already light enough for the dark canvas, so it reaches the
        // drawing unchanged. Under the dark appearance the preview runs the
        // same recolouring the canvas does, so a darker value would legitimately
        // arrive as a lifted tint.
        fireEvent.change(screen.getByTestId("style-color-boundary-hex"), { target: { value: "#ffb3b3" } });
        const after = previewSvg("style-live-preview");
        expect(after).not.toBe(before);
        expect(after).toContain("#ffb3b3");
      });

      it("draws every template card in the style that card offers", async () => {
        await openDiagramStyle();
        const card = (id: string) => previewSvg(`style-template-${id}-btn`);

        // Each card carries its own template's boundary and connection colors
        // while another template is the applied one, so a card is drawing what
        // choosing it would do rather than what is already in force.
        expect(card("vivid")).toContain("#93c5fd");
        expect(card("vivid")).toContain("#cbd5e1");
        expect(card("ink")).toContain("#9aa5b1");
        expect(card("ink")).not.toContain("#93c5fd");
      });

      it("leaves the applied boundary style alone after drawing other styles", async () => {
        await openDiagramStyle();
        // The container boundary lives in a module singleton the cards borrow.
        // Ink's must not leak out of its card into the live preview.
        expect(previewSvg("style-live-preview")).toContain("#a9c7e8");
      });

      it("follows the appearance, on white under a light one", async () => {
        await openDiagramStyle();
        // Dark: the canvas's own surface, with element colours lifted to the
        // tints the editor would draw them in — so #702082 is not on screen.
        const onDark = previewSvg("style-live-preview");
        expect(onDark).toContain(findPalette("prelude").modes.dark.chrome[950]);
        expect(onDark).not.toContain("#702082");

        await userEvent.click(screen.getByTestId("settings-section-appearance"));
        await userEvent.click(screen.getByTestId("theme-light-btn"));
        await userEvent.click(screen.getByTestId("settings-section-diagram-style"));

        // Light: a white sheet rather than the light canvas's pale grey, and
        // the style's colours as set, since nothing is lifted on white.
        const onLight = previewSvg("style-live-preview");
        expect(onLight).not.toBe(onDark);
        expect(onLight).toContain("#ffffff");
        expect(onLight).not.toContain(findPalette("prelude").modes.light.chrome[950]);
        expect(onLight).toContain("#702082");
      });
    });
  });
});
