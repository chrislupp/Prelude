// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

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
