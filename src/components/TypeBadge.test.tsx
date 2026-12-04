// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, it, expect, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { ThemeProvider } from "../context/ThemeContext";
import { DiagramStyleProvider } from "../context/DiagramStyleContext";
import { DEFAULT_DIAGRAM_STYLE } from "../utils/diagramStyle";
import TypeBadge, { TypeName } from "./TypeBadge";

const swatch = () => screen.getByTestId("badge").querySelector("span") as HTMLElement;
const hex = (rgb: string) =>
  "#" + (rgb.match(/\d+/g) ?? []).slice(0, 3).map((n) => Number(n).toString(16).padStart(2, "0")).join("");

function renderBadge(type: string) {
  return render(
    <ThemeProvider>
      <DiagramStyleProvider>
        <TypeBadge type={type} testId="badge" />
      </DiagramStyleProvider>
    </ThemeProvider>,
  );
}

describe("TypeBadge", () => {
  beforeEach(() => localStorage.clear());

  // The swatch is the color the canvas draws that type in, so the notation's
  // palette is learned once.
  it("names the type with the paper's color in the light theme", () => {
    localStorage.setItem("prelude-theme", "light");
    renderBadge("driver");
    expect(screen.getByTestId("badge")).toHaveTextContent("Driver");
    expect(hex(swatch().style.backgroundColor)).toBe("#702082");
  });

  it("uses the dark canvas's tint in the dark theme", () => {
    localStorage.setItem("prelude-theme", "dark");
    renderBadge("implicit");
    expect(hex(swatch().style.backgroundColor)).toBe(DEFAULT_DIAGRAM_STYLE.dark.typeTints["#2f65a7"]);
  });

  it("falls back to the stock color outside the providers, and never relies on color alone", () => {
    render(<TypeBadge type="datablock" testId="badge" />);
    expect(screen.getByTestId("badge")).toHaveTextContent("Datablock");
    expect(hex(swatch().style.backgroundColor)).toBe("#9a3324");
    expect(swatch()).toHaveAttribute("aria-hidden", "true");
  });

  // The form a table cell takes: the same swatch and word, with no plate.
  describe("TypeName", () => {
    it("names the kind in plain text beside its swatch", () => {
      render(<TypeName type="solver" testId="name" />);
      const name = screen.getByTestId("name");
      expect(name).toHaveTextContent("Solver");
      expect(name.className).not.toMatch(/bg-|rounded/);
      expect(hex((name.firstElementChild as HTMLElement).style.backgroundColor)).toBe("#575294");
    });

    it("takes another label for the same kind", () => {
      render(<TypeName type="explicit" label="Explicit Discipline" testId="name" />);
      expect(screen.getByTestId("name")).toHaveTextContent("Explicit Discipline");
    });
  });
});
