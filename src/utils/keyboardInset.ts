// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

/**
 * How much of the window the on-screen keyboard is covering, kept on the root
 * as `--keyboard-inset`.
 *
 * iPadOS draws its keyboard over the web view without resizing it: a panel
 * pinned to the bottom of the window keeps its footer where it was, which is
 * now under the keys. The visual viewport is the part still showing, so the
 * difference between it and the window is what a bottom-anchored panel has to
 * stand clear of. With no keyboard up — every desktop, and a tablet with a
 * hardware one — the two agree and the inset is 0px.
 */
export function installKeyboardInset(): void {
  if (typeof window === "undefined") return;
  const viewport = window.visualViewport;
  if (!viewport) return;
  const root = document.documentElement;
  const update = () => {
    const covered = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
    // A few pixels of difference is a toolbar or rounding, not a keyboard.
    root.style.setProperty("--keyboard-inset", covered > 40 ? `${Math.round(covered)}px` : "0px");
  };
  viewport.addEventListener("resize", update);
  viewport.addEventListener("scroll", update);
  update();
}
