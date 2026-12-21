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

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, act } from "@testing-library/react";
import { ThemeProvider, useTheme } from "./ThemeContext";
import { findPalette } from "../theme/palette";

/** Stands in for the OS preference, with a handle on the registered listener. */
function stubMatchMedia(prefersDark: boolean) {
  const listeners = new Set<(event: MediaQueryListEvent) => void>();
  const query = {
    matches: prefersDark,
    addEventListener: (_: string, listener: (event: MediaQueryListEvent) => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: (event: MediaQueryListEvent) => void) => listeners.delete(listener),
  };
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => query),
  );
  return {
    /** Emits an OS appearance change the way a real MediaQueryList would. */
    change(nextPrefersDark: boolean) {
      query.matches = nextPrefersDark;
      for (const listener of listeners) listener({ matches: nextPrefersDark } as MediaQueryListEvent);
    },
    listenerCount: () => listeners.size,
  };
}

function ThemeProbe() {
  const { theme, setTheme, appearanceMode, setAppearanceMode, palette, setPaletteId, palettes } = useTheme();
  return (
    <div>
      <span data-testid="theme-value">{theme}</span>
      <span data-testid="mode-value">{appearanceMode}</span>
      <span data-testid="palette-value">{palette.id}</span>
      <span data-testid="palette-count">{palettes.length}</span>
      <button onClick={() => setTheme("light")}>go light</button>
      <button onClick={() => setTheme("dark")}>go dark</button>
      <button onClick={() => setAppearanceMode("system")}>go system</button>
      <button onClick={() => setPaletteId("ocean")}>go ocean</button>
      <button onClick={() => setPaletteId("no-such-palette")}>go nowhere</button>
    </div>
  );
}

function renderProbe() {
  render(
    <ThemeProvider>
      <ThemeProbe />
    </ThemeProvider>,
  );
}

const root = () => document.documentElement;
const cssVar = (name: string) => root().style.getPropertyValue(name);

describe("ThemeContext", () => {
  beforeEach(() => {
    localStorage.clear();
    root().classList.remove("light");
    root().removeAttribute("style");
    delete root().dataset.palette;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("defaults to dark on the Prelude palette", () => {
    renderProbe();
    expect(screen.getByTestId("theme-value").textContent).toBe("dark");
    expect(screen.getByTestId("mode-value").textContent).toBe("dark");
    expect(screen.getByTestId("palette-value").textContent).toBe("prelude");
    expect(root().classList.contains("light")).toBe(false);
  });

  it("offers every built-in palette", () => {
    renderProbe();
    expect(Number(screen.getByTestId("palette-count").textContent)).toBe(6);
  });

  it("loads light theme from localStorage", () => {
    localStorage.setItem("prelude-theme", "light");
    renderProbe();
    expect(screen.getByTestId("theme-value").textContent).toBe("light");
    expect(root().classList.contains("light")).toBe(true);
  });

  it("switching theme toggles the .light class and persists", async () => {
    renderProbe();
    await act(async () => screen.getByText("go light").click());
    expect(root().classList.contains("light")).toBe(true);
    expect(localStorage.getItem("prelude-theme")).toBe("light");

    await act(async () => screen.getByText("go dark").click());
    expect(root().classList.contains("light")).toBe(false);
    expect(localStorage.getItem("prelude-theme")).toBe("dark");
  });

  describe("palettes", () => {
    it("applies the palette's tokens as custom properties on <html>", () => {
      renderProbe();
      const prelude = findPalette("prelude").modes.dark;
      expect(cssVar("--color-chrome-950")).toBe(prelude.chrome[950]);
      expect(cssVar("--color-accent-500")).toBe(prelude.accent[500]);
      expect(root().dataset.palette).toBe("prelude");
    });

    it("switching palette rewrites the tokens and persists the choice", async () => {
      renderProbe();
      await act(async () => screen.getByText("go ocean").click());
      const ocean = findPalette("ocean").modes.dark;
      expect(screen.getByTestId("palette-value").textContent).toBe("ocean");
      expect(cssVar("--color-chrome-950")).toBe(ocean.chrome[950]);
      expect(cssVar("--color-accent-500")).toBe(ocean.accent[500]);
      expect(root().dataset.palette).toBe("ocean");
      expect(localStorage.getItem("prelude-palette")).toBe("ocean");
    });

    it("switching appearance re-applies the same palette's other half", async () => {
      renderProbe();
      await act(async () => screen.getByText("go ocean").click());
      await act(async () => screen.getByText("go light").click());
      expect(cssVar("--color-chrome-950")).toBe(findPalette("ocean").modes.light.chrome[950]);
    });

    it("restores a stored palette on a fresh mount", () => {
      localStorage.setItem("prelude-palette", "ember");
      renderProbe();
      expect(screen.getByTestId("palette-value").textContent).toBe("ember");
    });

    // A stored id can name a palette this build no longer ships.
    it("falls back to Prelude for an unknown stored palette and rewrites the key", async () => {
      localStorage.setItem("prelude-palette", "gone");
      renderProbe();
      expect(screen.getByTestId("palette-value").textContent).toBe("prelude");
      expect(localStorage.getItem("prelude-palette")).toBe("prelude");

      await act(async () => screen.getByText("go nowhere").click());
      expect(screen.getByTestId("palette-value").textContent).toBe("prelude");
    });
  });

  describe("system appearance", () => {
    it("resolves from the OS preference", async () => {
      stubMatchMedia(false);
      renderProbe();
      await act(async () => screen.getByText("go system").click());
      expect(screen.getByTestId("mode-value").textContent).toBe("system");
      expect(screen.getByTestId("theme-value").textContent).toBe("light");
      expect(localStorage.getItem("prelude-theme")).toBe("system");
    });

    it("follows the OS switching appearance while system is selected", async () => {
      const media = stubMatchMedia(false);
      renderProbe();
      await act(async () => screen.getByText("go system").click());
      await act(async () => media.change(true));
      expect(screen.getByTestId("theme-value").textContent).toBe("dark");
      expect(root().classList.contains("light")).toBe(false);
    });

    // Pinning an appearance has to win over the OS, so the listener goes away.
    it("stops listening once an appearance is pinned", async () => {
      const media = stubMatchMedia(false);
      renderProbe();
      await act(async () => screen.getByText("go system").click());
      expect(media.listenerCount()).toBe(1);
      await act(async () => screen.getByText("go dark").click());
      expect(media.listenerCount()).toBe(0);
      await act(async () => media.change(false));
      expect(screen.getByTestId("theme-value").textContent).toBe("dark");
    });

    // Older webviews have no matchMedia; dark is the app's own default, so an
    // unanswerable query lands where a fresh install would.
    it("resolves to dark where the host cannot report a preference", async () => {
      vi.stubGlobal("matchMedia", undefined);
      renderProbe();
      await act(async () => screen.getByText("go system").click());
      expect(screen.getByTestId("theme-value").textContent).toBe("dark");
    });
  });

  it("useTheme throws outside a provider", () => {
    expect(() => render(<ThemeProbe />)).toThrow("useTheme must be used within a ThemeProvider");
  });
});
