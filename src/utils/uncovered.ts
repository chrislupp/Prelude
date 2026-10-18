// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

/**
 * How far in from each side the toolbar's strip reaches, where it stands in
 * one. Kept as CSS variables on the root, `--strip-left` and `--strip-right`,
 * so a stylesheet can keep clear of the strip as easily as a script can; the
 * editor sets them and everything floating over it reads them.
 */
export function setStripInsets(left: number, right: number) {
  const root = document.documentElement.style;
  root.setProperty("--strip-left", `${left}px`);
  root.setProperty("--strip-right", `${right}px`);
}

export function clearStripInsets() {
  const root = document.documentElement.style;
  root.removeProperty("--strip-left");
  root.removeProperty("--strip-right");
}

function inset(name: string): number {
  const value = parseFloat(document.documentElement.style.getPropertyValue(name));
  return Number.isFinite(value) ? value : 0;
}

/** The part of the window no strip covers, `margin` in from its edges. */
export function uncoveredBounds(margin = 8): { left: number; right: number; top: number; bottom: number } {
  return {
    left: inset("--strip-left") + margin,
    right: window.innerWidth - inset("--strip-right") - margin,
    top: margin,
    bottom: window.innerHeight - margin,
  };
}

/**
 * Where a box of this size goes, as near (x, y) as it can while staying in
 * the uncovered part of the window. Too tall to fit below `y`, it opens above
 * `flipAbove` instead, as a menu does when there is no room beneath it.
 */
export function placeInView(x: number, y: number, width: number, height: number, flipAbove?: number): { x: number; y: number } {
  const b = uncoveredBounds();
  let top = y;
  if (top + height > b.bottom && flipAbove !== undefined && flipAbove - height >= b.top) top = flipAbove - height;
  return {
    x: Math.max(b.left, Math.min(x, b.right - width)),
    y: Math.max(b.top, Math.min(top, b.bottom - height)),
  };
}
