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
 * Keyboard shortcuts, written the way the keyboard in front of the user writes
 * them.
 *
 * Apple keyboards name modifiers with symbols and run them together — ⇧⌘Z.
 * Everything else spells them out and joins them with a plus — Ctrl+Shift+Z.
 * No label in the app may be one of those two spellings hard-coded, because
 * the same build ships to all of them; every shortcut the UI mentions comes
 * from here.
 */

/** Extra modifiers held alongside the action key. */
export interface ChordOptions {
  shift?: boolean;
  alt?: boolean;
}

/**
 * Apple hardware, by the platform string rather than the host bridge: the same
 * Electron build runs on all three desktops, so the answer is about the
 * keyboard, not about which shell the renderer is in. iPadOS Safari reports
 * itself as "MacIntel", which is the right answer here anyway — a Magic
 * Keyboard has a ⌘ key.
 */
function isApplePlatform(): boolean {
  if (typeof navigator === "undefined") return false;
  const uaPlatform = (navigator as Navigator & { userAgentData?: { platform?: string } })
    .userAgentData?.platform;
  return /mac|iphone|ipad|ipod/i.test(uaPlatform || navigator.platform || "");
}

/** What to print for the action modifier on this platform. */
export function actionKeyLabel(): string {
  return isApplePlatform() ? "⌘" : "Ctrl";
}

/** Named keys whose printed form differs between the two conventions. */
const NAMED_KEYS: Record<string, [apple: string, other: string]> = {
  enter: ["⏎", "Enter"],
  backspace: ["⌫", "Backspace"],
  escape: ["⎋", "Esc"],
  delete: ["⌦", "Del"],
  minus: ["−", "Minus"],
  plus: ["+", "Plus"],
  arrowleft: ["←", "←"],
  arrowright: ["→", "→"],
};

/**
 * A single key as a keycap: "⏎" or "Enter", "A" either way. Letters are
 * upper-cased because that is how a keycap is printed, not because Shift is
 * involved.
 */
export function formatKey(key: string): string {
  const named = NAMED_KEYS[key.toLowerCase()];
  if (named) return named[isApplePlatform() ? 0 : 1];
  return key.toUpperCase();
}

/**
 * A key held with Shift alone: "⇧1" / "Shift+1", "⇧−" / "Shift+Minus". The
 * canvas zooms on these rather than on the action key, because the desktop
 * View menu claims ⌘+ and ⌘− for zooming the whole window.
 */
export function formatShiftKey(key: string): string {
  return isApplePlatform() ? `⇧${formatKey(key)}` : `Shift+${formatKey(key)}`;
}

/**
 * A chord on the action key: "⌘N" / "Ctrl+N", "⇧⌘Z" / "Ctrl+Shift+Z".
 *
 * Apple's order is ⌃⌥⇧⌘ ending at the key, which is why the modifiers are not
 * simply listed in the order they are asked for.
 */
export function formatActionShortcut(key: string, options: ChordOptions = {}): string {
  const { shift = false, alt = false } = options;
  if (isApplePlatform()) {
    return `${alt ? "⌥" : ""}${shift ? "⇧" : ""}⌘${formatKey(key)}`;
  }
  return ["Ctrl", ...(alt ? ["Alt"] : []), ...(shift ? ["Shift"] : []), formatKey(key)].join("+");
}

/**
 * The `aria-keyshortcuts` spelling of the same chord. It is a fixed vocabulary
 * rather than a display string, so it does not go through the labels above —
 * but it still has to name the modifier the user will actually press.
 */
export function ariaKeyShortcut(key: string, options: ChordOptions = {}): string {
  const { shift = false, alt = false } = options;
  const parts = [isApplePlatform() ? "Meta" : "Control"];
  if (alt) parts.push("Alt");
  if (shift) parts.push("Shift");
  parts.push(key.length === 1 ? key.toUpperCase() : key);
  return parts.join("+");
}

/**
 * Whether an event is the action chord for `key`.
 *
 * The modifiers not asked for must be absent, so ⇧⌘H and ⌘H stay separate
 * shortcuts rather than one swallowing the other.
 */
export function isActionChord(e: KeyboardEvent, key: string, options: ChordOptions = {}): boolean {
  if (!e.metaKey && !e.ctrlKey) return false;
  if (Boolean(e.shiftKey) !== Boolean(options.shift)) return false;
  if (Boolean(e.altKey) !== Boolean(options.alt)) return false;
  return e.key.toLowerCase() === key.toLowerCase();
}
