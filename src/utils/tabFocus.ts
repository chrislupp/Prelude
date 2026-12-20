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
 * Tab focus for a host whose Tab key stops only at text fields.
 *
 * WebKit on iPadOS walks links and buttons with ⌥Tab and keeps plain Tab for
 * form fields. The desktop preference that changes it (`tabFocusesLinks`) does
 * not exist there, so an app that is mostly buttons — every tool, every bar —
 * cannot be driven from a Magic Keyboard the way it is from a desktop one.
 * This moves the focus itself: Tab and ⇧Tab step through everything that takes
 * focus, in document order, as a desktop browser does.
 *
 * Installed only where the host says Tab skips buttons (`tabSkipsButtons`); a
 * browser that already does this is left to do it.
 */

const FOCUSABLE = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type=hidden])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]",
  "[contenteditable=true]",
].join(", ");

function isTabStop(el: HTMLElement): boolean {
  if (el.tabIndex < 0) return false;
  if (el.closest("[inert], [aria-hidden=true]")) return false;
  // Not laid out: display none, or inside something that is
  if (el.getClientRects().length === 0) return false;
  return getComputedStyle(el).visibility !== "hidden";
}

/** Everything Tab stops at, in the order it stops at them. */
export function tabStops(root: ParentNode = document): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(isTabStop);
}

/** The stop after (or, backwards, before) the focused element, wrapping at the ends. */
export function nextTabStop(stops: HTMLElement[], from: Element | null, backwards: boolean): HTMLElement | null {
  if (stops.length === 0) return null;
  const at = from instanceof HTMLElement ? stops.indexOf(from) : -1;
  if (at === -1) {
    // Focus is on something Tab does not stop at — the page, or a plate that
    // took it by script. Carry on from where it sits in the document.
    if (from && from !== document.body) {
      const after = stops.findIndex((s) => from.compareDocumentPosition(s) & Node.DOCUMENT_POSITION_FOLLOWING);
      if (backwards) return stops[(after === -1 ? stops.length : after) - 1] ?? stops[stops.length - 1];
      return stops[after === -1 ? 0 : after];
    }
    return backwards ? stops[stops.length - 1] : stops[0];
  }
  return stops[(at + (backwards ? -1 : 1) + stops.length) % stops.length];
}

/** Starts handling Tab. Returns a function that stops. */
export function installTabFocus(): () => void {
  const onKeyDown = (e: KeyboardEvent) => {
    // ⌥Tab is the system's own way to do this; a component that has already
    // handled the key (a focus trap) keeps it.
    if (e.key !== "Tab" || e.altKey || e.metaKey || e.ctrlKey || e.defaultPrevented) return;
    const next = nextTabStop(tabStops(), document.activeElement, e.shiftKey);
    if (!next) return;
    e.preventDefault();
    // focusVisible is honored where it is known and ignored where it is not;
    // focus moved by a key press shows its ring either way.
    next.focus({ focusVisible: true } as FocusOptions);
  };
  document.addEventListener("keydown", onKeyDown);
  return () => document.removeEventListener("keydown", onKeyDown);
}
