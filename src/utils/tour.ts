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
 * Running a tutorial: a spotlight that walks across the editor's controls one
 * at a time, with a plate beside each that says what it is for. A tutorial is
 * started from Home's Tutorials section (the first one also by itself, the
 * first time the app is opened), runs on a practice diagram of its own, and
 * keeps edits in memory until the diagram closes. The tutorials live in `src/tutorials/`.
 *
 * The plate is instruction text in the editor, which the No Standing
 * Instruction Rule otherwise forbids. It is allowed here because it is drawn
 * only while a tutorial is running, and can be skipped or ended at any step.
 */

// ── What a tutorial is made of ───────────────────────────────────────────────

/** How the person taking the tour is pointing, which changes the verbs. */
export interface TourContext {
  /** The last pointer was a finger: tap, not click; no hover. */
  touch: boolean;
  /** The iPad menu bar offers Mode alongside touch, Pencil and trackpad input. */
  rendererMenu?: boolean;
}

export interface TourStep {
  id: string;
  /**
   * What to light, as selectors tried in order; the first that finds anything
   * on screen wins. Every element a selector finds is lit together, so one
   * step can cover a pair of buttons.
   */
  targets: string[];
  /**
   * Said when the step's control has moved into the toolbar's More menu
   * because the window is too short, and More is lit in its place.
   */
  inMore?: boolean;
  title: string;
  /** Keys printed beside the title, already formatted. */
  keys?: string[];
  body: string;
}

// ── Which tutorial is running ────────────────────────────────────────────────
//
// Home asks for a tutorial and then goes to the editor; the editor draws it
// while it is asked for, and it is cleared when it ends.

export interface TourRun {
  /** The tutorial's id in `TUTORIALS`. */
  id: string;
  /** Started by itself on first launch rather than chosen: it offers Skip. */
  automatic: boolean;
}

let running: TourRun | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

export function requestTour(id: string, automatic = false): void {
  if (running?.id === id && running.automatic === automatic) return;
  running = { id, automatic };
  emit();
}

export function endTour(): void {
  if (!running) return;
  running = null;
  emit();
}

export function currentTour(): TourRun | null {
  return running;
}

export function onTourChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// ── The first launch ─────────────────────────────────────────────────────────
//
// Remembered once the first-run tutorial has started, not once it has
// finished: a tour that is skipped, or a window closed halfway through it, is
// not started again. Home's Tutorials section is the way back to it.

const FIRST_RUN_KEY = "prelude-first-run-tutorial-seen";

export function firstRunTutorialSeen(): boolean {
  try {
    return localStorage.getItem(FIRST_RUN_KEY) === "true";
  } catch {
    // No storage to remember it in: never start one unasked, rather than on every launch.
    return true;
  }
}

export function markFirstRunTutorialSeen(): void {
  try {
    localStorage.setItem(FIRST_RUN_KEY, "true");
  } catch {
    // Nothing to do: firstRunTutorialSeen already answers true without storage.
  }
}

// ── Where the plate goes ─────────────────────────────────────────────────────

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export type PlateSide = "right" | "left" | "below" | "above" | "over";

/**
 * Places the plate beside what is lit, on the first side it fits: right of a
 * control in the toolbar's column, below the document chip, above the view
 * pill. Along that side it is centered on the target, then kept inside the
 * window. Where no side has room (the lit thing fills the window, as a large
 * diagram does), it sits over the target's lower right, inside the window.
 */
export function placePlate(
  target: Rect,
  plate: { width: number; height: number },
  viewport: { width: number; height: number },
  margin = 16,
  gap = 14,
): { left: number; top: number; side: PlateSide } {
  const clamp = (value: number, size: number, limit: number) =>
    Math.max(margin, Math.min(value, limit - margin - size));
  const centeredTop = clamp(target.top + target.height / 2 - plate.height / 2, plate.height, viewport.height);
  const centeredLeft = clamp(target.left + target.width / 2 - plate.width / 2, plate.width, viewport.width);
  const fitsAcross = plate.height + 2 * margin <= viewport.height;
  const fitsDown = plate.width + 2 * margin <= viewport.width;

  const right = target.left + target.width + gap;
  if (fitsAcross && right + plate.width + margin <= viewport.width) return { left: right, top: centeredTop, side: "right" };
  const below = target.top + target.height + gap;
  if (fitsDown && below + plate.height + margin <= viewport.height) return { left: centeredLeft, top: below, side: "below" };
  const above = target.top - gap - plate.height;
  if (fitsDown && above >= margin) return { left: centeredLeft, top: above, side: "above" };
  const left = target.left - gap - plate.width;
  if (fitsAcross && left >= margin) return { left, top: centeredTop, side: "left" };
  return {
    left: clamp(viewport.width - plate.width - margin, plate.width, viewport.width),
    top: clamp(viewport.height - plate.height - margin, plate.height, viewport.height),
    side: "over",
  };
}

/** The smallest rectangle around all of them. */
export function unionRect(rects: Rect[]): Rect | null {
  const drawn = rects.filter((r) => r.width > 0 && r.height > 0);
  if (drawn.length === 0) return null;
  const left = Math.min(...drawn.map((r) => r.left));
  const top = Math.min(...drawn.map((r) => r.top));
  const right = Math.max(...drawn.map((r) => r.left + r.width));
  const bottom = Math.max(...drawn.map((r) => r.top + r.height));
  return { left, top, width: right - left, height: bottom - top };
}

/** A rectangle cut to the window, or null when none of it is on screen. */
export function clipToViewport(rect: Rect, viewport: { width: number; height: number }, inset = 0): Rect | null {
  const left = Math.max(rect.left, inset);
  const top = Math.max(rect.top, inset);
  const right = Math.min(rect.left + rect.width, viewport.width - inset);
  const bottom = Math.min(rect.top + rect.height, viewport.height - inset);
  if (right <= left || bottom <= top) return null;
  return { left, top, width: right - left, height: bottom - top };
}
