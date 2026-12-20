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

import { useEffect, useLayoutEffect, useRef, useState } from "react";

/** Long enough that passing over a row of buttons doesn't flash every tip. */
export const TOOLTIP_DELAY_MS = 350;

const GAP = 6;
const EDGE = 8;

/**
 * The app's tooltips, drawn by the app rather than by the host.
 *
 * Every button carries a `title` (src/tooltips.test.ts sees to it), but the
 * host's own tooltip for one is unreliable: macOS waits about a second before
 * showing it, long enough to have moved on from a small button, and iPadOS
 * never shows it at all, trackpad or not. So one layer watches the pointer and
 * keyboard focus for the whole app, reads the `title` of what they rest on,
 * and shows it itself — quickly, in the app's chrome, and the same on every
 * host. The title stays in the markup; it is only lifted off the element while
 * the tip is up, so the host doesn't show a second one on top.
 */
export default function TooltipLayer() {
  const [tip, setTip] = useState<{ text: string; anchor: DOMRect; side: "below" | "right" | "left" } | null>(null);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);
  const tipRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let current: Element | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;

    // Put the title back, unless React has written a new one meanwhile
    const release = () => {
      clearTimeout(timer);
      if (current) {
        const held = current.getAttribute("data-tooltip");
        if (held !== null && !current.hasAttribute("title")) current.setAttribute("title", held);
        current.removeAttribute("data-tooltip");
      }
      current = null;
      setTip(null);
    };

    const hold = (el: Element, delay: number) => {
      if (el === current) return;
      release();
      const text = el.getAttribute("title");
      if (!text) return;
      current = el;
      // Lifted at once, not when the tip appears: the host starts its own
      // countdown the moment the pointer arrives
      el.setAttribute("data-tooltip", text);
      el.removeAttribute("title");
      // A vertical strip of buttons, like the toolbar, asks for its tips to
      // the side, so a tip never covers the next button down
      const asked = el.closest("[data-tooltip-side]")?.getAttribute("data-tooltip-side");
      const side = asked === "right" || asked === "left" ? asked : "below";
      timer = setTimeout(() => {
        if (current === el && el.isConnected) setTip({ text, anchor: el.getBoundingClientRect(), side });
      }, delay);
    };

    const titled = (target: EventTarget | null) =>
      target instanceof Element ? target.closest("[title], [data-tooltip]") : null;

    const onPointerOver = (e: PointerEvent) => {
      // A finger has no hover; a tip would only cover what it just tapped
      if (e.pointerType === "touch") return;
      const el = titled(e.target);
      if (el) hold(el, TOOLTIP_DELAY_MS);
      else release();
    };
    const onPointerOut = (e: PointerEvent) => {
      if (!current) return;
      const next = e.relatedTarget;
      if (next instanceof Node && current.contains(next)) return;
      release();
    };
    // Keyboard focus names the button at once; a click's focus doesn't count
    const onFocusIn = (e: FocusEvent) => {
      const el = titled(e.target);
      if (el && e.target instanceof Element && e.target.matches(":focus-visible")) hold(el, 0);
    };

    document.addEventListener("pointerover", onPointerOver, true);
    document.addEventListener("pointerout", onPointerOut, true);
    document.addEventListener("focusin", onFocusIn, true);
    document.addEventListener("focusout", release, true);
    // Acting on the thing, or moving away from it, ends the tip
    document.addEventListener("pointerdown", release, true);
    document.addEventListener("keydown", release, true);
    document.addEventListener("wheel", release, true);
    window.addEventListener("blur", release);
    return () => {
      release();
      document.removeEventListener("pointerover", onPointerOver, true);
      document.removeEventListener("pointerout", onPointerOut, true);
      document.removeEventListener("focusin", onFocusIn, true);
      document.removeEventListener("focusout", release, true);
      document.removeEventListener("pointerdown", release, true);
      document.removeEventListener("keydown", release, true);
      document.removeEventListener("wheel", release, true);
      window.removeEventListener("blur", release);
    };
  }, []);

  // Below the button, centered on it, or beside it where asked; above if
  // there's no room below; never past the window's edges
  useLayoutEffect(() => {
    const el = tipRef.current;
    if (!tip || !el) {
      setPosition(null);
      return;
    }
    const { width, height } = el.getBoundingClientRect();
    const { anchor } = tip;
    if (tip.side === "right" && anchor.right + GAP + width <= window.innerWidth - EDGE) {
      const middle = anchor.top + anchor.height / 2 - height / 2;
      setPosition({ left: anchor.right + GAP, top: Math.min(Math.max(middle, EDGE), window.innerHeight - EDGE - height) });
      return;
    }
    // A strip on the right-hand edge, as on iPhone Duo, asks for the left
    if (tip.side === "left" && anchor.left - GAP - width >= EDGE) {
      const middle = anchor.top + anchor.height / 2 - height / 2;
      setPosition({ left: anchor.left - GAP - width, top: Math.min(Math.max(middle, EDGE), window.innerHeight - EDGE - height) });
      return;
    }
    const below = anchor.bottom + GAP;
    const top = below + height > window.innerHeight - EDGE ? anchor.top - GAP - height : below;
    const left = Math.min(Math.max(anchor.left + anchor.width / 2 - width / 2, EDGE), window.innerWidth - EDGE - width);
    setPosition({ left, top: Math.max(top, EDGE) });
  }, [tip]);

  if (!tip) return null;
  return (
    <div
      ref={tipRef}
      role="tooltip"
      className="tooltip-in pointer-events-none fixed z-[60] max-w-xs rounded-md bg-chrome-900 px-2 py-1 text-xs font-medium text-chrome-100 shadow-float"
      // Measured before it is placed, so it never shows in the wrong spot
      style={position ? { left: position.left, top: position.top } : { left: 0, top: 0, visibility: "hidden" }}
      data-testid="tooltip"
    >
      {tip.text}
    </div>
  );
}
