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
import { hardwareKeyboardSeen, installInputKind, lastPointerIsTouch, markReplayedKey, onInputKindChange, resetInputKind } from "./inputKind";

function pointer(type: string, pointerType: string) {
  // jsdom has no PointerEvent; the listener only reads pointerType.
  const event = new MouseEvent(type, { bubbles: true });
  Object.defineProperty(event, "pointerType", { value: pointerType });
  return event;
}

describe("inputKind", () => {
  it("follows the pointer that last did something, and tells the stylesheet", () => {
    installInputKind();
    document.body.dispatchEvent(pointer("pointerdown", "touch"));
    expect(lastPointerIsTouch()).toBe(true);
    expect(document.documentElement.dataset.pointer).toBe("touch");

    // A trackpad beside the screen: the same device, a moment later.
    document.body.dispatchEvent(pointer("pointermove", "mouse"));
    expect(lastPointerIsTouch()).toBe(false);
    expect(document.documentElement.dataset.pointer).toBe("mouse");
  });

  it("treats a pen as a finger", () => {
    installInputKind();
    document.body.dispatchEvent(pointer("pointerdown", "pen"));
    expect(lastPointerIsTouch()).toBe(true);
  });

  it("notifies only when the answer changes", () => {
    installInputKind();
    const listener = vi.fn();
    const stop = onInputKindChange(listener);
    document.body.dispatchEvent(pointer("pointermove", "mouse"));
    expect(listener).not.toHaveBeenCalled();
    document.body.dispatchEvent(pointer("pointerdown", "touch"));
    document.body.dispatchEvent(pointer("pointermove", "touch"));
    expect(listener).toHaveBeenCalledTimes(1);
    stop();
  });

  describe("hardware keyboard", () => {
    const key = (target: Element, init: KeyboardEventInit) => {
      target.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, ...init }));
    };

    it("is not assumed on a tablet until a key is pressed outside a text field", () => {
      installInputKind();
      resetInputKind("touch", false);
      const field = document.createElement("input");
      document.body.append(field);

      // The on-screen keyboard types into a field.
      key(field, { key: "a" });
      expect(hardwareKeyboardSeen()).toBe(false);

      // A key with nothing to type into came from a real keyboard.
      key(document.body, { key: "v" });
      expect(hardwareKeyboardSeen()).toBe(true);
      field.remove();
    });

    it("counts a ⌘ chord even from inside a field", () => {
      installInputKind();
      resetInputKind("touch", false);
      const field = document.createElement("input");
      document.body.append(field);
      key(field, { key: "s", metaKey: true });
      expect(hardwareKeyboardSeen()).toBe(true);
      field.remove();
    });

    it("ignores a menu command replayed as a key press", () => {
      installInputKind();
      resetInputKind("touch", false);
      const event = new KeyboardEvent("keydown", { key: "v", bubbles: true });
      markReplayedKey(event);
      document.body.dispatchEvent(event);
      expect(hardwareKeyboardSeen()).toBe(false);
    });
  });
});
