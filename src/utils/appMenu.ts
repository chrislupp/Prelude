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

/**
 * The native menu bar, for hosts that draw one from the renderer's
 * description — iPadOS, where a Magic Keyboard brings up the menu bar and
 * holding ⌘ lists every command with its shortcut.
 *
 * A menu command does nothing of its own. It is replayed into the page as the
 * key press its shortcut names, so the page's own keyboard handling stays the
 * one place each command is implemented — the menu can't drift from what the
 * keys do. That replay is also what keeps the shortcut working at all: the
 * system matches a key equivalent before the web view is told about the key.
 *
 * Electron builds its own menu and replays File commands through this same path.
 */

import type { MenuPlacement, NativeMenuEntry, NativeMenuGroup } from "./desktop";
import { formatActionShortcut, formatKey, formatShiftKey } from "./shortcuts";
import { markReplayedKey } from "./inputKind";

export type { MenuPlacement, MenuState, NativeMenuEntry, NativeMenuGroup } from "./desktop";

/** The pages, by route, that a command can run on. */
export type MenuRoute = "home" | "diagram" | "library" | "settings";

export interface MenuCommand {
  id: string;
  title: string;
  /** The key replayed into the page, as `KeyboardEvent.key`. */
  key: string;
  /**
   * The physical key, as `KeyboardEvent.code`, for a command the page matches
   * that way — ⇧1 arrives as "!" on most layouts, so the page reads the key
   * and not the character.
   */
  code?: string;
  /** Held with the action key (⌘). Absent for a single-key command. */
  action?: boolean;
  shift?: boolean;
  alt?: boolean;
  /**
   * What the menu shows and matches, where it differs from `key` — ⌘+ is
   * matched on the + keycap, and replayed as the = the page also accepts.
   */
  input?: string;
  /** The pages it does something on; disabled everywhere else. */
  routes: MenuRoute[];
}

export interface MenuLink {
  id: string;
  title: string;
  /** Opened by the host, outside the app. */
  url: string;
}

export type MenuEntry = MenuCommand | MenuLink;

export interface MenuGroup {
  placement: MenuPlacement;
  /** The title of a menu this adds to the bar; ignored for system menus. */
  title?: string;
  /** Each section is drawn between separators. */
  sections: MenuEntry[][];
}

const DIAGRAM: MenuRoute[] = ["diagram"];

export const DOCS_URL = "https://github.com/chrislupp/Prelude/blob/main/website/docs/keyboard-shortcuts.md";
export const FEEDBACK_URL = "https://github.com/chrislupp/Prelude/issues";
export const RELEASES_URL = "https://github.com/chrislupp/Prelude/releases";

export const APP_MENU: MenuGroup[] = [
  {
    placement: "app",
    sections: [[{ id: "settings", title: "Settings…", key: ",", action: true, routes: ["home", "diagram"] }]],
  },
  {
    placement: "file",
    sections: [
      [
        { id: "new", title: "New Diagram", key: "n", action: true, routes: ["home"] },
        { id: "open", title: "Open…", key: "o", action: true, routes: ["home"] },
      ],
      [
        { id: "save", title: "Save", key: "s", action: true, routes: DIAGRAM },
        { id: "save-as", title: "Save As…", key: "s", action: true, shift: true, routes: DIAGRAM },
      ],
      [
        { id: "library", title: "Library", key: "l", action: true, routes: ["home"] },
        { id: "home", title: "Close Diagram", key: "h", action: true, shift: true, routes: DIAGRAM },
      ],
    ],
  },
  {
    placement: "view",
    sections: [
      [
        { id: "zoom-in", title: "Zoom In", key: "=", input: "+", action: true, routes: DIAGRAM },
        { id: "zoom-out", title: "Zoom Out", key: "-", action: true, routes: DIAGRAM },
        { id: "zoom-reset", title: "Actual Size", key: "0", action: true, routes: DIAGRAM },
        { id: "zoom-fit", title: "Fit to Screen", key: "1", code: "Digit1", shift: true, routes: DIAGRAM },
      ],
      [{ id: "problems", title: "Problems", key: "m", action: true, shift: true, routes: DIAGRAM }],
    ],
  },
  {
    placement: "mode",
    title: "Mode",
    sections: [
      [
        { id: "mode-pan", title: "Pan", key: "v", routes: DIAGRAM },
        { id: "mode-select", title: "Edit", key: "a", routes: DIAGRAM },
        { id: "mode-connections", title: "Edit Connections", key: "c", routes: DIAGRAM },
        { id: "mode-processes", title: "Edit Processes", key: "x", routes: DIAGRAM },
        { id: "mode-export", title: "Export", key: "e", routes: DIAGRAM },
      ],
      [{ id: "types", title: "Element Types", key: "t", routes: DIAGRAM }],
    ],
  },
  {
    placement: "arrange",
    title: "Arrange",
    sections: [
      [
        { id: "group", title: "Group", key: "g", action: true, routes: DIAGRAM },
        { id: "partition", title: "Partition", key: "g", action: true, shift: true, routes: DIAGRAM },
      ],
      [{ id: "save-group", title: "Save Group to Library…", key: "g", action: true, alt: true, routes: DIAGRAM }],
      // UIKit's name for the delete key is the backspace character.
      [{ id: "delete", title: "Delete", key: "Backspace", input: "\b", routes: DIAGRAM }],
    ],
  },
  {
    placement: "help",
    sections: [
      [
        { id: "shortcuts", title: "Keyboard Shortcuts", url: DOCS_URL },
        { id: "release-notes", title: "Release Notes", url: RELEASES_URL },
        { id: "feedback", title: "Give Feedback", url: FEEDBACK_URL },
      ],
    ],
  },
];

const isLink = (entry: MenuEntry): entry is MenuLink => "url" in entry;

const commands = (): MenuCommand[] =>
  APP_MENU.flatMap((g) => g.sections.flat()).filter((e): e is MenuCommand => !isLink(e));

/** The menu as a native host draws it. */
export function nativeMenu(): NativeMenuGroup[] {
  return APP_MENU.map((group) => ({
    placement: group.placement,
    ...(group.title ? { title: group.title } : {}),
    sections: group.sections.map((section) =>
      section.map((entry): NativeMenuEntry => {
        if (isLink(entry)) return { id: entry.id, title: entry.title, url: entry.url };
        const modifiers: NativeMenuEntry["modifiers"] = [];
        if (entry.action) modifiers.push("command");
        if (entry.shift) modifiers.push("shift");
        if (entry.alt) modifiers.push("alternate");
        return { id: entry.id, title: entry.title, input: entry.input ?? entry.key, modifiers };
      }),
    ),
  }));
}

/**
 * A command's shortcut as the keyboard in hand prints it, for a tooltip that
 * names the same chord the menu does. Empty for a command with no such id.
 */
export function commandShortcut(id: string): string {
  const command = commands().find((c) => c.id === id);
  if (!command) return "";
  const key = command.input === "+" ? "plus" : command.key === "-" ? "minus" : command.key;
  if (command.action) return formatActionShortcut(key, { shift: command.shift, alt: command.alt });
  return command.shift ? formatShiftKey(key) : formatKey(key);
}

/** The route a location's pathname belongs to, or null for none. */
export function menuRoute(pathname: string): MenuRoute | null {
  const routes: Record<string, MenuRoute> = {
    "/": "home",
    "/diagram": "diagram",
    "/library": "library",
    "/settings": "settings",
  };
  return routes[pathname] ?? null;
}

/** The commands that do something on a route. */
export function enabledCommands(route: MenuRoute | null): string[] {
  if (!route) return [];
  return commands()
    .filter((c) => c.routes.includes(route))
    .map((c) => c.id);
}

/** Commands that are a single key, which a focused text field must keep. */
export function singleKeyCommands(): string[] {
  return commands()
    .filter((c) => !c.action)
    .map((c) => c.id);
}

/** Whether focus is somewhere text is typed. */
export function isEditingText(element: Element | null): boolean {
  if (!element) return false;
  if (element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement) return true;
  if (element instanceof HTMLInputElement) {
    return !["button", "checkbox", "radio", "range", "color", "file", "submit", "reset"].includes(element.type);
  }
  return element instanceof HTMLElement && element.isContentEditable === true;
}

/**
 * Replays a command as its key press. Sent to the page body rather than the
 * focused element: choosing a command from the menu is meant, even with a text
 * field focused, and the pages ignore keys aimed at a field.
 */
export function runMenuCommand(id: string): boolean {
  const command = commands().find((c) => c.id === id);
  if (!command) return false;
  const event = new KeyboardEvent("keydown", {
    key: command.key,
    ...(command.code ? { code: command.code } : {}),
    metaKey: Boolean(command.action),
    shiftKey: Boolean(command.shift),
    altKey: Boolean(command.alt),
    bubbles: true,
    cancelable: true,
  });
  markReplayedKey(event);
  document.body.dispatchEvent(event);
  return true;
}

// Pages that know more than their route — which mode is on — report it here.
let checkedIds: string[] = [];
const listeners = new Set<() => void>();

/** Marks commands as on (a checkmark in the menu), replacing the last report. */
export function setMenuChecked(ids: string[]): void {
  checkedIds = ids;
  for (const listener of listeners) listener();
}

export function menuChecked(): string[] {
  return checkedIds;
}

export function onMenuCheckedChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
