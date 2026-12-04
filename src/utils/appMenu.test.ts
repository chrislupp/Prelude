// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { describe, it, expect, vi, afterEach } from "vitest";
import {
  APP_MENU,
  commandShortcut,
  enabledCommands,
  isEditingText,
  menuChecked,
  menuRoute,
  nativeMenu,
  onMenuCheckedChange,
  runMenuCommand,
  setMenuChecked,
  singleKeyCommands,
} from "./appMenu";
import type { MenuCommand, MenuEntry } from "./appMenu";

const entries = (): MenuEntry[] => APP_MENU.flatMap((g) => g.sections.flat());
const commandList = () => entries().filter((e): e is MenuCommand => !("url" in e));

afterEach(() => setMenuChecked([]));

describe("app menu", () => {
  it("gives every entry its own id", () => {
    const ids = entries().map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  // Two commands on one chord: the system would match only one of them.
  it("never binds two commands to the same chord", () => {
    const chords = commandList().map(
      (c) => `${c.action ? "cmd+" : ""}${c.alt ? "alt+" : ""}${c.shift ? "shift+" : ""}${c.input ?? c.key}`,
    );
    expect(new Set(chords).size).toBe(chords.length);
  });

  it("describes key equivalents for the native side", () => {
    const flat = nativeMenu().flatMap((g) => g.sections.flat());
    expect(flat.find((e) => e.id === "save-as")).toEqual({
      id: "save-as",
      title: "Save As…",
      input: "s",
      modifiers: ["command", "shift"],
    });
    // Shown and matched on the + keycap; replayed as =.
    expect(flat.find((e) => e.id === "zoom-in")).toMatchObject({ input: "+", modifiers: ["command"] });
    expect(flat.find((e) => e.id === "mode-pan")).toMatchObject({ input: "v", modifiers: [] });
    expect(flat.find((e) => e.id === "release-notes")).toEqual({
      id: "release-notes",
      title: "Release Notes",
      url: "https://github.com/chrislupp/Prelude/releases",
    });
  });

  it("enables only the commands a page handles", () => {
    expect(enabledCommands(menuRoute("/"))).toEqual(["settings", "new", "open", "library"]);
    expect(enabledCommands(menuRoute("/diagram"))).toContain("save");
    expect(enabledCommands(menuRoute("/diagram"))).not.toContain("new");
    expect(enabledCommands(menuRoute("/library"))).toEqual([]);
    expect(enabledCommands(menuRoute("/nowhere"))).toEqual([]);
  });

  it("knows which commands are a bare key", () => {
    expect(singleKeyCommands()).toEqual([
      "zoom-fit",
      "mode-pan",
      "mode-select",
      "mode-connections",
      "mode-processes",
      "mode-export",
      "types",
      "delete",
    ]);
  });

  // ⇧1 arrives as "!" on most layouts, so the page reads the physical key;
  // a replay that carried only the character would never match.
  it("replays a command the page matches by physical key with its code", () => {
    const seen = vi.fn();
    document.addEventListener("keydown", seen);
    expect(runMenuCommand("zoom-fit")).toBe(true);
    document.removeEventListener("keydown", seen);
    const event = seen.mock.calls[0][0] as KeyboardEvent;
    expect(event.code).toBe("Digit1");
    expect(event.shiftKey).toBe(true);
    expect(event.metaKey).toBe(false);
  });

  it("describes the delete key to the host by the character UIKit knows it by", () => {
    const entry = nativeMenu()
      .flatMap((g) => g.sections.flat())
      .find((e) => e.id === "delete");
    expect(entry).toMatchObject({ title: "Delete", input: "\b", modifiers: [] });
  });

  it("prints a command's shortcut the way the keyboard in hand does", () => {
    Object.defineProperty(navigator, "platform", { value: "MacIntel", configurable: true });
    expect(commandShortcut("zoom-in")).toBe("⌘+");
    expect(commandShortcut("zoom-out")).toBe("⌘−");
    expect(commandShortcut("zoom-reset")).toBe("⌘0");
    expect(commandShortcut("zoom-fit")).toBe("⇧1");
    expect(commandShortcut("delete")).toBe("⌫");
    expect(commandShortcut("nothing")).toBe("");
    Object.defineProperty(navigator, "platform", { value: "", configurable: true });
  });

  it("replays a command as its key press on the page", () => {
    const seen = vi.fn();
    document.addEventListener("keydown", seen);
    expect(runMenuCommand("save-group")).toBe(true);
    document.removeEventListener("keydown", seen);
    const event = seen.mock.calls[0][0] as KeyboardEvent;
    expect(event.target).toBe(document.body);
    expect([event.key, event.metaKey, event.shiftKey, event.altKey]).toEqual(["g", true, false, true]);
  });

  it("ignores a command it doesn't know, and a link", () => {
    expect(runMenuCommand("nope")).toBe(false);
    expect(runMenuCommand("release-notes")).toBe(false);
  });

  it("tells whether focus is somewhere text is typed", () => {
    const text = document.createElement("input");
    const box = document.createElement("input");
    box.type = "checkbox";
    expect(isEditingText(text)).toBe(true);
    expect(isEditingText(box)).toBe(false);
    expect(isEditingText(document.createElement("textarea"))).toBe(true);
    expect(isEditingText(document.body)).toBe(false);
    expect(isEditingText(null)).toBe(false);
  });

  it("reports checkmarks to whoever listens", () => {
    const listener = vi.fn();
    const off = onMenuCheckedChange(listener);
    setMenuChecked(["mode-pan"]);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(menuChecked()).toEqual(["mode-pan"]);
    off();
  });
});
