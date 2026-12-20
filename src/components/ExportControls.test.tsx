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

import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ExportControls from "./ExportControls";

function renderControls(overrides: Partial<React.ComponentProps<typeof ExportControls>> = {}) {
  const handlers = {
    onSizeChange: vi.fn(),
    onUnitChange: vi.fn(),
    onFormatChange: vi.fn(),
    onScaleChange: vi.fn(),
    onFontSizeChange: vi.fn(),
    onLinkChange: vi.fn(),
    onAlignH: vi.fn(),
    onAlignV: vi.fn(),
    onExport: vi.fn(),
    onCancel: vi.fn(),
  };
  const props = {
    figureWidth: 6.5,
    figureHeight: 4.5,
    unit: "in" as const,
    format: "svg" as const,
    diagramScale: 1,
    fontSize: 14,
    linkFontToScale: true,
    ...handlers,
    ...overrides,
  };
  render(<ExportControls {...props} />);
  return handlers;
}

describe("ExportControls font/scale chain", () => {
  it.each([[5.9, "Very small text"], [6, "Small text"], [7.9, "Small text"], [8, null]] as const)(
    "reports effective print size at %s pt", (fontSize, message) => {
      renderControls({ fontSize });
      const notice = screen.queryByText(/Check readability/);
      if (message) expect(notice).toHaveTextContent(message);
      else expect(notice).toBeNull();
    },
  );

  it("shows the chain as pressed when linked and unlinks on click", async () => {
    const handlers = renderControls({ linkFontToScale: true });
    const chain = screen.getByLabelText("Link font size to scale");
    expect(chain).toHaveAttribute("aria-pressed", "true");

    await userEvent.click(chain);
    expect(handlers.onLinkChange).toHaveBeenCalledWith(false);
  });

  it("shows the chain as unpressed when unlinked and links on click", async () => {
    const handlers = renderControls({ linkFontToScale: false });
    const chain = screen.getByLabelText("Link font size to scale");
    expect(chain).toHaveAttribute("aria-pressed", "false");

    await userEvent.click(chain);
    expect(handlers.onLinkChange).toHaveBeenCalledWith(true);
  });

  it("displays whatever effective font size the parent passes", () => {
    renderControls({ fontSize: 22 });
    expect(screen.getByLabelText("Font size")).toHaveValue(22);
  });

  it("shows a fractional effective size so the user sees non-integer scaling", () => {
    renderControls({ fontSize: 22.4 });
    expect(screen.getByLabelText("Font size")).toHaveValue(22.4);
  });

  it("reports fractional font edits up", () => {
    const handlers = renderControls({ fontSize: 14 });
    fireEvent.change(screen.getByLabelText("Font size"), { target: { value: "12.5" } });
    expect(handlers.onFontSizeChange).toHaveBeenCalledWith(12.5);
  });

  it("reports the typed value up on font change", () => {
    const handlers = renderControls({ fontSize: 14 });
    fireEvent.change(screen.getByLabelText("Font size"), { target: { value: "28" } });
    expect(handlers.onFontSizeChange).toHaveBeenCalledWith(28);
  });
});


describe("export completion and unit ownership", () => {
  it("retains invalid quantities, focuses the first error and exports only after correction", async () => {
    const handlers = renderControls({ format: "pdf" });
    expect(screen.getByRole("button", { name: "PDF", pressed: true })).toBeInTheDocument();
    const width = screen.getByLabelText("Figure width");
    const font = screen.getByLabelText("Font size");
    await userEvent.clear(width);
    fireEvent.change(font, { target: { value: "0" } });
    await userEvent.click(screen.getByTestId("export-btn"));
    expect(handlers.onExport).not.toHaveBeenCalled();
    expect(width).toHaveFocus();
    expect(font).toHaveAccessibleDescription(/at least 1 pt/);
    fireEvent.change(width, { target: { value: "5" } });
    fireEvent.change(font, { target: { value: "12" } });
    await userEvent.click(screen.getByTestId("export-btn"));
    expect(handlers.onExport).toHaveBeenCalledOnce();
  });

  it("identifies values the scale or unlinked font cannot apply", async () => {
    const handlers = renderControls({ baseFontSize: 14 });
    const font = screen.getByLabelText("Font size");
    fireEvent.change(font, { target: { value: "29" } });
    await userEvent.click(screen.getByTestId("export-btn"));
    expect(font).toHaveFocus();
    expect(font).toHaveAccessibleDescription(/at most 28 pt/);
    expect(handlers.onFontSizeChange).not.toHaveBeenCalled();
    expect(handlers.onExport).not.toHaveBeenCalled();
  });

  it("keeps converted dimensions valid and flags sizes below the unlinked minimum", async () => {
    const handlers = renderControls({ figureWidth: 165, figureHeight: 114.3, unit: "mm", linkFontToScale: false });
    expect(screen.getByLabelText("Figure width")).toBeValid();
    expect(screen.getByLabelText("Figure height")).toBeValid();
    fireEvent.keyDown(screen.getByLabelText("Figure height"), { key: "ArrowUp" });
    expect(handlers.onSizeChange).toHaveBeenCalledWith(165, 115.3);
    const font = screen.getByLabelText("Font size");
    fireEvent.change(font, { target: { value: "2" } });
    await userEvent.click(screen.getByTestId("export-btn"));
    expect(font).toHaveAccessibleDescription(/at least 4 pt/);
    expect(handlers.onFontSizeChange).not.toHaveBeenCalled();
    expect(handlers.onExport).not.toHaveBeenCalled();
  });

  it("changes units through one atomic parent callback", () => {
    const handlers = renderControls();
    fireEvent.change(screen.getByLabelText("Unit"), { target: { value: "mm" } });
    expect(handlers.onUnitChange).toHaveBeenCalledExactlyOnceWith("mm");
    expect(handlers.onSizeChange).not.toHaveBeenCalled();
  });
  it("disables all export controls while writing and displays errors", () => {
    renderControls({ busy: true, error: "Could not export" });
    expect(screen.getByLabelText("Figure width")).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent("Exporting");
    expect(screen.getByRole("alert")).toHaveTextContent("Could not export");
  });
});
