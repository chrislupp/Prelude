// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, act } from "@testing-library/react";
import { ThemeProvider, useTheme } from "./ThemeContext";

function ThemeProbe() {
  const { theme, setTheme } = useTheme();
  return (
    <div>
      <span data-testid="theme-value">{theme}</span>
      <button onClick={() => setTheme("light")}>go light</button>
      <button onClick={() => setTheme("dark")}>go dark</button>
    </div>
  );
}

describe("ThemeContext", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove("light");
  });

  it("defaults to dark", () => {
    render(
      <ThemeProvider>
        <ThemeProbe />
      </ThemeProvider>,
    );
    expect(screen.getByTestId("theme-value").textContent).toBe("dark");
    expect(document.documentElement.classList.contains("light")).toBe(false);
  });

  it("loads light theme from localStorage", () => {
    localStorage.setItem("prelude-theme", "light");
    render(
      <ThemeProvider>
        <ThemeProbe />
      </ThemeProvider>,
    );
    expect(screen.getByTestId("theme-value").textContent).toBe("light");
    expect(document.documentElement.classList.contains("light")).toBe(true);
  });

  it("switching theme toggles the .light class and persists", async () => {
    render(
      <ThemeProvider>
        <ThemeProbe />
      </ThemeProvider>,
    );
    await act(async () => {
      screen.getByText("go light").click();
    });
    expect(document.documentElement.classList.contains("light")).toBe(true);
    expect(localStorage.getItem("prelude-theme")).toBe("light");

    await act(async () => {
      screen.getByText("go dark").click();
    });
    expect(document.documentElement.classList.contains("light")).toBe(false);
    expect(localStorage.getItem("prelude-theme")).toBe("dark");
  });

  it("useTheme throws outside a provider", () => {
    expect(() => render(<ThemeProbe />)).toThrow(
      "useTheme must be used within a ThemeProvider",
    );
  });
});
