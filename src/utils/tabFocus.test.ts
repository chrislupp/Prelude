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

import { describe, it, expect, afterEach, beforeEach } from "vitest";
import { installTabFocus, nextTabStop } from "./tabFocus";

/** jsdom lays nothing out, so every element reports no client rects; give them one. */
function laidOut<T extends HTMLElement>(el: T): T {
  el.getClientRects = () => [{}] as unknown as DOMRectList;
  return el;
}

function button(label: string, attrs: Record<string, string> = {}) {
  const el = laidOut(document.createElement("button"));
  el.textContent = label;
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  document.body.append(el);
  return el;
}

describe("tabFocus", () => {
  let stop: () => void;
  beforeEach(() => {
    stop = installTabFocus();
  });
  afterEach(() => {
    stop();
    document.body.replaceChildren();
  });

  const tab = (init: KeyboardEventInit = {}) =>
    (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true, ...init }));

  it("steps through buttons, which Tab alone passes over on iPadOS", () => {
    const [a, b, c] = [button("A"), button("B"), button("C")];
    tab();
    expect(document.activeElement).toBe(a);
    tab();
    expect(document.activeElement).toBe(b);
    tab({ shiftKey: true });
    expect(document.activeElement).toBe(a);
    tab({ shiftKey: true });
    expect(document.activeElement).toBe(c);
  });

  it("skips what cannot take focus: disabled, hidden, pulled from the order", () => {
    const a = button("A");
    button("Disabled", { disabled: "" });
    button("Out of order", { tabindex: "-1" });
    const hidden = document.createElement("button");
    document.body.append(hidden); // no client rects: not laid out
    const b = button("B");
    a.focus();
    tab();
    expect(document.activeElement).toBe(b);
  });

  it("leaves ⌥Tab to the system and a handled Tab to whoever handled it", () => {
    const a = button("A");
    button("B");
    a.focus();
    tab({ altKey: true });
    expect(document.activeElement).toBe(a);

    const trap = (e: KeyboardEvent) => e.preventDefault();
    a.addEventListener("keydown", trap);
    tab();
    expect(document.activeElement).toBe(a);
  });

  it("carries on from where focus sits when that is not itself a stop", () => {
    const a = button("A");
    const plate = laidOut(document.createElement("div"));
    plate.tabIndex = -1;
    document.body.append(plate);
    const b = button("B");
    expect(nextTabStop([a, b], plate, false)).toBe(b);
    expect(nextTabStop([a, b], plate, true)).toBe(a);
  });
});
