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

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act, fireEvent } from "@testing-library/react";
import TooltipLayer, { TOOLTIP_DELAY_MS } from "./TooltipLayer";

function setup() {
  return render(
    <>
      <button title="Apply the fix" data-testid="wand">
        <svg data-testid="icon">
          <line x1="0" y1="0" x2="1" y2="1" data-testid="stroke" />
        </svg>
      </button>
      <button title="Close" data-testid="close">
        x
      </button>
      <TooltipLayer />
    </>,
  );
}

const pointerOver = (el: Element, pointerType = "mouse") => {
  const event = new Event("pointerover", { bubbles: true });
  Object.defineProperty(event, "pointerType", { value: pointerType });
  act(() => {
    el.dispatchEvent(event);
  });
};
const pointerOut = (el: Element, to: Element | null) => {
  const event = new Event("pointerout", { bubbles: true });
  Object.defineProperty(event, "relatedTarget", { value: to });
  act(() => {
    el.dispatchEvent(event);
  });
};
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

describe("TooltipLayer", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("shows a button's title after a short rest, even from its icon", () => {
    setup();
    // The pointer lands on the icon's stroke, not the button itself
    pointerOver(screen.getByTestId("stroke"));
    expect(screen.queryByTestId("tooltip")).toBeNull();
    wait(TOOLTIP_DELAY_MS);
    expect(screen.getByRole("tooltip")).toHaveTextContent("Apply the fix");
  });

  it("lifts the title while the tip is up, so the host shows no second one, and puts it back after", () => {
    setup();
    const wand = screen.getByTestId("wand");
    pointerOver(wand);
    expect(wand).not.toHaveAttribute("title");
    wait(TOOLTIP_DELAY_MS);
    pointerOut(wand, document.body);
    expect(screen.queryByTestId("tooltip")).toBeNull();
    expect(wand).toHaveAttribute("title", "Apply the fix");
  });

  it("stays up while the pointer moves within the button", () => {
    setup();
    const wand = screen.getByTestId("wand");
    pointerOver(wand);
    wait(TOOLTIP_DELAY_MS);
    pointerOut(wand, screen.getByTestId("icon"));
    expect(screen.getByRole("tooltip")).toHaveTextContent("Apply the fix");
  });

  it("moves to the next button the pointer rests on", () => {
    setup();
    pointerOver(screen.getByTestId("wand"));
    wait(TOOLTIP_DELAY_MS);
    pointerOver(screen.getByTestId("close"));
    expect(screen.queryByTestId("tooltip")).toBeNull();
    expect(screen.getByTestId("wand")).toHaveAttribute("title", "Apply the fix");
    wait(TOOLTIP_DELAY_MS);
    expect(screen.getByRole("tooltip")).toHaveTextContent("Close");
  });

  it("opens to the side where a container asks for it", () => {
    render(
      <>
        <div data-tooltip-side="right">
          <button title="Save" data-testid="save">
            s
          </button>
        </div>
        <TooltipLayer />
      </>,
    );
    const save = screen.getByTestId("save");
    vi.spyOn(save, "getBoundingClientRect").mockReturnValue(new DOMRect(10, 100, 36, 36));
    pointerOver(save);
    wait(TOOLTIP_DELAY_MS);
    // Past the button's right edge, not under it
    expect(parseFloat(screen.getByRole("tooltip").style.left)).toBeGreaterThanOrEqual(46);
  });

  it("goes away when the button is pressed", () => {
    setup();
    const wand = screen.getByTestId("wand");
    pointerOver(wand);
    wait(TOOLTIP_DELAY_MS);
    fireEvent.pointerDown(wand);
    expect(screen.queryByTestId("tooltip")).toBeNull();
  });

  it("stays out of the way of a finger", () => {
    setup();
    pointerOver(screen.getByTestId("wand"), "touch");
    wait(TOOLTIP_DELAY_MS);
    expect(screen.queryByTestId("tooltip")).toBeNull();
    expect(screen.getByTestId("wand")).toHaveAttribute("title", "Apply the fix");
  });

  it("names a button reached with the keyboard", () => {
    setup();
    const close = screen.getByTestId("close");
    const matches = close.matches.bind(close);
    // jsdom doesn't track :focus-visible; a Tab would set it
    vi.spyOn(close, "matches").mockImplementation((selector: string) => selector === ":focus-visible" || matches(selector));
    act(() => close.focus());
    wait(0);
    expect(screen.getByRole("tooltip")).toHaveTextContent("Close");
    act(() => close.blur());
    expect(screen.queryByTestId("tooltip")).toBeNull();
  });
});
