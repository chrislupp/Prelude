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
 * Which input the user's hands are on right now: a finger, or a pointer that
 * can hover; and whether a hardware keyboard has been used.
 *
 * A media query cannot answer either. An iPad reports `(hover: none)` and
 * `(pointer: coarse)` for good, because those describe its primary input, the
 * screen — with a Magic Keyboard attached the trackpad hovers perfectly well
 * and the query still says it cannot. So the answer is read off the events
 * themselves: the last pointer event names its own `pointerType`.
 *
 * The answer is kept on `<html data-pointer>` as well, which is what the
 * stylesheet's `hover` variant is gated on (src/index.css): a finger never gets
 * a hover style stuck under it, and a trackpad never loses its own.
 */

export type PointerKind = "mouse" | "touch";

let pointerKind: PointerKind | null = null;
let hardwareKeyboard: boolean | null = null;
let installed = false;
const listeners = new Set<() => void>();
const replayed = new WeakSet<Event>();

/**
 * Marks a key event as one the app made up — a menu command replayed as its
 * shortcut — so it is not taken for a key somebody pressed. The menu bar can
 * be worked with a finger.
 */
export function markReplayedKey(event: KeyboardEvent): void {
  replayed.add(event);
}

function notify(): void {
  for (const listener of listeners) listener();
}

/** What a host with no events yet most likely has under the user's hand. */
function initialPointerKind(): PointerKind {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return "mouse";
  return window.matchMedia("(hover: none)").matches ? "touch" : "mouse";
}

function setPointerKind(kind: PointerKind): void {
  if (pointerKind === kind) return;
  pointerKind = kind;
  if (typeof document !== "undefined") document.documentElement.dataset.pointer = kind;
  notify();
}

/** A pen is a finger here: it taps, and where it can hover it does so rarely. */
function kindOf(event: PointerEvent): PointerKind {
  return event.pointerType === "mouse" ? "mouse" : "touch";
}

function isTextTarget(target: EventTarget | null): boolean {
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true;
  if (target instanceof HTMLInputElement) return true;
  return target instanceof HTMLElement && target.isContentEditable;
}

/**
 * Starts listening. Called once at startup, and again by anything that reads
 * the answer before then; a second call does nothing.
 */
export function installInputKind(): void {
  if (installed || typeof window === "undefined") return;
  installed = true;
  if (pointerKind === null) setPointerKind(initialPointerKind());
  // Where a finger is the primary input the on-screen keyboard is the likely
  // one, and nothing has been pressed yet to say otherwise.
  if (hardwareKeyboard === null) hardwareKeyboard = pointerKind !== "touch";

  const onPointer = (event: PointerEvent) => setPointerKind(kindOf(event));
  // Capture, so a handler that stops the event further in cannot hide it.
  window.addEventListener("pointerdown", onPointer, { capture: true, passive: true });
  window.addEventListener("pointermove", onPointer, { capture: true, passive: true });

  window.addEventListener(
    "keydown",
    (event: KeyboardEvent) => {
      if (hardwareKeyboard) return;
      // The on-screen keyboard only types into a field. A key pressed with
      // nothing to type into, or held with ⌘, came from a real one.
      if (isTextTarget(event.target) && !event.metaKey) return;
      // A menu command replayed as a key press is not a key anyone pressed.
      if (replayed.has(event)) return;
      hardwareKeyboard = true;
      notify();
    },
    { capture: true },
  );
}

/** Whether the last pointer to do anything was a finger or a pen. */
export function lastPointerIsTouch(): boolean {
  installInputKind();
  return pointerKind === "touch";
}

/**
 * Whether a hardware keyboard has been used this session. True from the start
 * wherever a mouse is the primary pointer; on a tablet, from the first key
 * pressed on one.
 */
export function hardwareKeyboardSeen(): boolean {
  installInputKind();
  return hardwareKeyboard === true;
}

export function onInputKindChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Test seam: forgets everything seen, so one test's finger is not the next one's. */
export function resetInputKind(kind: PointerKind = "mouse", keyboard = true): void {
  pointerKind = kind;
  hardwareKeyboard = keyboard;
  if (typeof document !== "undefined") document.documentElement.dataset.pointer = kind;
  notify();
}
