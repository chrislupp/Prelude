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
import { useState } from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ColorPickerModal from "./ColorPickerModal";

/**
 * The picker previews live, so it is only meaningful against a host that keeps
 * the color it is handed back. This stands in for the style panel.
 */
function Host({ initial = "#702082", onClose = vi.fn() }: { initial?: string; onClose?: () => void }) {
  const [color, setColor] = useState(initial);
  return (
    <>
      <span data-testid="host-color">{color}</span>
      <ColorPickerModal label="Driver" value={color} onChange={setColor} onClose={onClose} />
    </>
  );
}

const hostColor = () => screen.getByTestId("host-color").textContent;
const field = (id: string) => screen.getByTestId(id) as HTMLInputElement;

describe("ColorPickerModal", () => {
  it("names what is being colored and states it three ways", () => {
    render(<Host />);
    expect(screen.getByRole("dialog", { name: "Driver color" })).toBeInTheDocument();
    // The field holds the six digits; the "#" is chrome beside it, not text
    // anyone has to type or select around.
    expect(field("color-picker-hex").value).toBe("702082");
    expect([field("color-picker-r").value, field("color-picker-g").value, field("color-picker-b").value]).toEqual(
      ["112", "32", "130"],
    );
    expect([
      field("color-picker-c").value,
      field("color-picker-m").value,
      field("color-picker-y").value,
      field("color-picker-k").value,
    ]).toEqual(["14", "75", "0", "49"]);
  });

  it("describes color errors without changing field names, and announces keyboard adjustments", async () => {
    render(<Host />);
    const square = screen.getByTestId("color-picker-square");
    expect(square).toHaveFocus();
    expect(square).toHaveAccessibleDescription(/Left and right.*Saturation .*brightness/);
    const red = screen.getByRole("textbox", { name: "R – Red" });
    fireEvent.change(red, { target: { value: "no" } });
    expect(red).toBeInvalid();
    expect(red).toHaveAccessibleDescription(/0 to 255/);
    fireEvent.change(red, { target: { value: "42" } });
    expect(red).toBeValid();
    expect(red).not.toHaveAttribute("aria-describedby");
    const hex = field("color-picker-hex");
    await userEvent.click(hex);
    fireEvent.change(hex, { target: { value: "zzzz" } });
    expect(hex).toBeInvalid();
    expect(hex).toHaveAccessibleDescription(/2672af/);
    await userEvent.keyboard("{Enter}");
    expect(screen.getByRole("dialog")).toHaveFocus();
    expect(hex).toBeValid();
    expect(hex).toHaveAccessibleDescription(/restored/);
  });

  it("typing a hex updates the color and every other notation", () => {
    render(<Host />);
    fireEvent.change(field("color-picker-hex"), { target: { value: "#ff0000" } });
    expect(hostColor()).toBe("#ff0000");
    expect(field("color-picker-r").value).toBe("255");
    expect(field("color-picker-m").value).toBe("100");
  });

  it("takes shorthand, named colors, and a pasted # in the hex field", () => {
    render(<Host />);
    fireEvent.change(field("color-picker-hex"), { target: { value: "tomato" } });
    expect(hostColor()).toBe("#ff6347");
    fireEvent.change(field("color-picker-hex"), { target: { value: "0af" } });
    expect(hostColor()).toBe("#00aaff");
    // Pasting a full value over the digits still lands, gutter notwithstanding.
    fireEvent.change(field("color-picker-hex"), { target: { value: "#123456" } });
    expect(hostColor()).toBe("#123456");
    fireEvent.blur(field("color-picker-hex"));
    expect(field("color-picker-hex").value).toBe("123456");
  });

  it("typing an RGB channel sets the color", () => {
    render(<Host />);
    fireEvent.change(field("color-picker-r"), { target: { value: "0" } });
    expect(hostColor()).toBe("#002082");
    expect(field("color-picker-hex").value).toBe("002082");
  });

  it("typing a CMYK ink sets the color", () => {
    render(<Host initial="#ffffff" />);
    fireEvent.change(field("color-picker-m"), { target: { value: "100" } });
    expect(hostColor()).toBe("#ff00ff");
  });

  it("clamps a channel typed past its range instead of producing a broken color", () => {
    render(<Host />);
    fireEvent.change(field("color-picker-g"), { target: { value: "900" } });
    expect(hostColor()).toBe("#70ff82");
    fireEvent.change(field("color-picker-k"), { target: { value: "-40" } });
    expect(hostColor()).toMatch(/^#[0-9a-f]{6}$/);
  });

  it("leaves a half-typed channel alone rather than snapping it back mid-keystroke", () => {
    render(<Host />);
    const g = field("color-picker-g");
    fireEvent.change(g, { target: { value: "" } });
    expect(g.value).toBe("");
    // Nothing was committed from an empty field.
    expect(hostColor()).toBe("#702082");
    fireEvent.blur(g);
    expect(g.value).toBe("32");
  });

  it("moving the hue slider changes the color but keeps its saturation and value", () => {
    render(<Host />);
    fireEvent.change(screen.getByTestId("color-picker-hue"), { target: { value: "0" } });
    expect(hostColor()).toBe("#822020");
  });

  it("arrow keys nudge saturation and brightness on the square", () => {
    render(<Host />);
    const square = screen.getByTestId("color-picker-square");
    square.focus();
    fireEvent.keyDown(square, { key: "ArrowUp" });
    expect(hostColor()).not.toBe("#702082");
    // Brighter, not merely different.
    expect(parseInt(hostColor()!.slice(5, 7), 16)).toBeGreaterThan(0x82);
  });

  it("Done keeps the previewed color", async () => {
    const onClose = vi.fn();
    render(<Host onClose={onClose} />);
    fireEvent.change(field("color-picker-hex"), { target: { value: "#123456" } });
    await userEvent.click(screen.getByTestId("color-picker-done"));
    expect(onClose).toHaveBeenCalled();
    expect(hostColor()).toBe("#123456");
  });

  describe("backing out", () => {
    it("Cancel puts back the color the picker opened with", async () => {
      const onClose = vi.fn();
      render(<Host onClose={onClose} />);
      fireEvent.change(field("color-picker-hex"), { target: { value: "#123456" } });
      expect(hostColor()).toBe("#123456");
      await userEvent.click(screen.getByTestId("color-picker-cancel"));
      expect(hostColor()).toBe("#702082");
      expect(onClose).toHaveBeenCalled();
    });

    it("Escape backs out the same way, without reaching the page behind it", () => {
      const onClose = vi.fn();
      const pageEscape = vi.fn();
      document.addEventListener("keydown", pageEscape);
      render(<Host onClose={onClose} />);
      fireEvent.change(field("color-picker-hex"), { target: { value: "#123456" } });
      fireEvent.keyDown(document, { key: "Escape" });
      expect(hostColor()).toBe("#702082");
      expect(onClose).toHaveBeenCalled();
      // The settings page listens for Escape to leave the screen entirely.
      expect(pageEscape).not.toHaveBeenCalled();
      document.removeEventListener("keydown", pageEscape);
    });

    it("swallows the settings chord rather than letting it close the screen", () => {
      const pageChord = vi.fn();
      document.addEventListener("keydown", pageChord);
      render(<Host />);
      fireEvent.keyDown(document, { key: ",", metaKey: true });
      expect(pageChord).not.toHaveBeenCalled();
      document.removeEventListener("keydown", pageChord);
    });

    it("clicking the backdrop backs out, clicking the dialog does not", () => {
      const onClose = vi.fn();
      render(<Host onClose={onClose} />);
      fireEvent.change(field("color-picker-hex"), { target: { value: "#123456" } });
      fireEvent.pointerDown(screen.getByTestId("color-picker"));
      expect(onClose).not.toHaveBeenCalled();
      fireEvent.pointerDown(screen.getByTestId("color-picker-backdrop"));
      expect(hostColor()).toBe("#702082");
      expect(onClose).toHaveBeenCalled();
    });
  });

  it("shows the color it opened with beside the one being chosen", () => {
    render(<Host />);
    fireEvent.change(field("color-picker-hex"), { target: { value: "#123456" } });
    expect(screen.getByTestId("color-picker-original")).toHaveStyle({ background: "#702082" });
    expect(screen.getByTestId("color-picker-new")).toHaveStyle({ background: "#123456" });
  });
});
