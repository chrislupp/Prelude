// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, it, expect, afterEach } from "vitest";
import {
  actionKeyLabel,
  ariaKeyShortcut,
  formatActionShortcut,
  formatKey,
  formatShiftKey,
  isActionChord,
} from "./shortcuts";

/**
 * jsdom reports an empty platform, so each case says which keyboard it is
 * asking about rather than relying on the environment to be one or the other.
 */
function setPlatform(platform: string) {
  Object.defineProperty(navigator, "platform", { value: platform, configurable: true });
}

afterEach(() => setPlatform(""));

describe("actionKeyLabel", () => {
  it("is the command symbol on Apple platforms", () => {
    setPlatform("MacIntel");
    expect(actionKeyLabel()).toBe("⌘");
    setPlatform("iPad");
    expect(actionKeyLabel()).toBe("⌘");
  });

  it("is Ctrl elsewhere", () => {
    setPlatform("Win32");
    expect(actionKeyLabel()).toBe("Ctrl");
    setPlatform("Linux x86_64");
    expect(actionKeyLabel()).toBe("Ctrl");
  });
});

describe("formatKey", () => {
  it("names the keys whose caps differ between the two conventions", () => {
    setPlatform("MacIntel");
    expect(formatKey("Enter")).toBe("⏎");
    expect(formatKey("Backspace")).toBe("⌫");
    expect(formatKey("Escape")).toBe("⎋");
    setPlatform("Win32");
    expect(formatKey("Enter")).toBe("Enter");
    expect(formatKey("Backspace")).toBe("Backspace");
    expect(formatKey("Escape")).toBe("Esc");
  });

  it("prints a letter as its keycap either way", () => {
    setPlatform("MacIntel");
    expect(formatKey("g")).toBe("G");
    setPlatform("Win32");
    expect(formatKey("g")).toBe("G");
  });
});

describe("formatActionShortcut", () => {
  it("joins with a plus only where the platform writes it that way", () => {
    setPlatform("MacIntel");
    expect(formatActionShortcut("n")).toBe("⌘N");
    setPlatform("Win32");
    expect(formatActionShortcut("n")).toBe("Ctrl+N");
  });

  it("orders the extra modifiers the way each platform writes them", () => {
    setPlatform("MacIntel");
    expect(formatActionShortcut("z", { shift: true })).toBe("⇧⌘Z");
    expect(formatActionShortcut("z", { shift: true, alt: true })).toBe("⌥⇧⌘Z");
    setPlatform("Win32");
    expect(formatActionShortcut("z", { shift: true })).toBe("Ctrl+Shift+Z");
    expect(formatActionShortcut("z", { shift: true, alt: true })).toBe("Ctrl+Alt+Shift+Z");
  });
});

describe("ariaKeyShortcut", () => {
  it("names the modifier the user will actually press", () => {
    setPlatform("MacIntel");
    expect(ariaKeyShortcut("n")).toBe("Meta+N");
    expect(ariaKeyShortcut("h", { shift: true })).toBe("Meta+Shift+H");
    setPlatform("Win32");
    expect(ariaKeyShortcut("n")).toBe("Control+N");
  });
});

describe("isActionChord", () => {
  const event = (init: Partial<KeyboardEvent>) => ({ key: "n", ...init }) as KeyboardEvent;

  it("accepts either modifier, so one handler serves both keyboards", () => {
    expect(isActionChord(event({ metaKey: true }), "n")).toBe(true);
    expect(isActionChord(event({ ctrlKey: true }), "n")).toBe(true);
  });

  it("ignores the bare key", () => {
    expect(isActionChord(event({}), "n")).toBe(false);
  });

  it("ignores a different key", () => {
    expect(isActionChord(event({ key: "o", metaKey: true }), "n")).toBe(false);
  });

  it("matches whatever case the key arrives in", () => {
    expect(isActionChord(event({ key: "N", metaKey: true }), "n")).toBe(true);
  });

  it("leaves the Shift and Alt combinations to their own owners", () => {
    expect(isActionChord(event({ metaKey: true, shiftKey: true }), "n")).toBe(false);
    expect(isActionChord(event({ metaKey: true, altKey: true }), "n")).toBe(false);
  });

  // ⌘H and ⇧⌘H are different shortcuts, so asking for one must not accept the
  // other in either direction.
  it("matches an asked-for modifier exactly", () => {
    expect(isActionChord(event({ key: "H", metaKey: true, shiftKey: true }), "h", { shift: true })).toBe(true);
    expect(isActionChord(event({ metaKey: true }), "h", { shift: true })).toBe(false);
    expect(isActionChord(event({ key: "H", metaKey: true, shiftKey: true, altKey: true }), "h", { shift: true })).toBe(false);
  });
});

describe("formatShiftKey", () => {
  it("writes a Shift chord the way each keyboard does", () => {
    setPlatform("MacIntel");
    expect(formatShiftKey("1")).toBe("⇧1");
    expect(formatShiftKey("minus")).toBe("⇧−");
    setPlatform("Win32");
    expect(formatShiftKey("1")).toBe("Shift+1");
    expect(formatShiftKey("plus")).toBe("Shift+Plus");
  });
});
