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

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTouchPointer } from "../hooks/useInputKind";
import { hasRendererMenu } from "../utils/desktop";
import { formatKey } from "../utils/shortcuts";
import { clipToViewport, placePlate, unionRect } from "../utils/tour";
import type { Rect, TourContext, TourStep } from "../utils/tour";

interface TourLayerProps {
  /** The tutorial's steps, for the input in use. */
  steps: (context: TourContext) => TourStep[];
  /** It started by itself, on first launch: the way out is Skip, not End. */
  automatic?: boolean;
  onEnd: () => void;
  onHome?: () => void;
  onPractice?: () => void;
  onTask?: () => void;
}

/** How far the lit area reaches past what it lights. */
const PAD = 6;
const PLATE_WIDTH = 304;

interface Lit {
  step: TourStep;
  rect: Rect;
  /** The step's control is in the toolbar's More menu, and More is lit. */
  inMore: boolean;
}

function viewport() {
  return { width: window.innerWidth, height: window.innerHeight };
}

/** The first of a step's selectors that finds anything drawn, and what it covers. */
function locate(step: TourStep): { rect: Rect; inMore: boolean } | null {
  for (const [i, selector] of step.targets.entries()) {
    const rects = Array.from(document.querySelectorAll(selector), (el) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, width: r.width, height: r.height };
    });
    const union = unionRect(rects);
    const onScreen = union && clipToViewport(union, viewport(), PAD);
    if (onScreen) return { rect: onScreen, inMore: step.inMore === true && i === step.targets.length - 1 };
  }
  return null;
}

/**
 * The editor tour: the window dimmed, one control at a time lit, and a plate
 * beside it saying what it is for. While it runs the editor underneath takes
 * no pointer and no key, so the tour can only be read, not tripped over.
 * Arrow keys and Enter step through it; Escape ends it.
 *
 * A step whose control is not on screen is left out, so the count always
 * matches what will be shown. One the toolbar has moved into More lights
 * More instead and says so.
 */
export default function TourLayer({ steps: stepsFor, automatic = false, onEnd, onHome, onPractice, onTask }: TourLayerProps) {
  const touch = useTouchPointer();
  const steps = useMemo(() => stepsFor({ touch, rendererMenu: hasRendererMenu() }), [stepsFor, touch]);
  const [lit, setLit] = useState<Lit[] | null>(null);
  const [index, setIndex] = useState(0);
  const [size, setSize] = useState(viewport);
  const [plateHeight, setPlateHeight] = useState(180);
  const plateRef = useRef<HTMLDivElement>(null);

  // What is on screen is measured after the editor has drawn: the toolbar
  // decides what moves into More, and the diagram is drawn, in effects of
  // their own. Measured again whenever the window changes size.
  useEffect(() => {
    let frame = 0;
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        setSize(viewport());
        setLit(
          steps.flatMap((step) => {
            const found = locate(step);
            return found ? [{ step, ...found }] : [];
          }),
        );
      });
    };
    measure();
    window.addEventListener("resize", measure);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", measure);
    };
  }, [steps]);

  const count = lit?.length ?? 0;
  const current = lit && count > 0 ? lit[Math.min(index, count - 1)] : null;
  const last = index >= count - 1;

  const next = useCallback(() => {
    if (last) (onTask ?? onEnd)();
    else setIndex((i) => i + 1);
  }, [last, onTask, onEnd]);
  const back = useCallback(() => setIndex((i) => Math.max(0, i - 1)), []);

  // Nothing to show at all (the editor drew none of its chrome): end quietly.
  useEffect(() => {
    if (lit && count === 0) onEnd();
  }, [lit, count, onEnd]);

  useLayoutEffect(() => {
    if (plateRef.current) setPlateHeight(plateRef.current.offsetHeight);
  }, [current, size]);

  // Focus goes to the plate itself, so a screen reader reads the step, and
  // not to Next, whose tooltip would come up over the canvas unasked. The
  // arrows and Enter step from anywhere; Tab walks into the buttons.
  useEffect(() => {
    plateRef.current?.focus({ preventScroll: true });
  }, [index, current]);

  // Every key goes to the tour first, from the window, so the editor's own
  // shortcuts (a tool's letter, a chord replayed from the menu bar) do nothing
  // underneath it. Tab stays inside the plate.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof Element && e.target.closest("dialog")) return;
      if (e.key === "Tab") {
        const buttons = Array.from(plateRef.current?.querySelectorAll<HTMLButtonElement>("button:enabled") ?? []);
        if (buttons.length > 0) {
          const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
          const to = e.shiftKey ? (at <= 0 ? buttons.length - 1 : at - 1) : (at + 1) % buttons.length;
          buttons[to].focus();
        }
      } else if (e.key === "Escape") {
        onEnd();
      } else if (e.key === "ArrowRight" || (e.key === "Enter" && !(document.activeElement instanceof HTMLButtonElement))) {
        next();
      } else if (e.key === "ArrowLeft") {
        back();
      } else if (e.key === "Enter" || e.key === " ") {
        // A focused button answers these itself.
        e.stopImmediatePropagation();
        return;
      }
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [next, back, onEnd]);

  if (!current) {
    // Still measuring: hold the editor, draw nothing yet.
    return <div className="fixed inset-0 z-[55]" data-testid="tour" />;
  }

  // Measured again as it is drawn: the camera may still have been gliding
  // to fit the diagram when the steps were first found.
  const at = locate(current.step) ?? current;
  const hole = {
    left: at.rect.left - PAD,
    top: at.rect.top - PAD,
    width: at.rect.width + 2 * PAD,
    height: at.rect.height + 2 * PAD,
  };
  const width = Math.min(PLATE_WIDTH, size.width - 32);
  const place = placePlate(hole, { width, height: plateHeight }, size);
  const { step } = current;
  const position = Math.min(index, count - 1) + 1;

  return (
    <div
      className="fixed inset-0 z-[55]"
      // The editor underneath is held while the tour runs; nothing passes through.
      onPointerDown={(e) => e.stopPropagation()}
      data-testid="tour"
    >
      <svg className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
        <defs>
          <mask id="tour-hole">
            <rect width="100%" height="100%" fill="white" />
            <rect x={hole.left} y={hole.top} width={hole.width} height={hole.height} rx={10} fill="black" />
          </mask>
        </defs>
        <rect width="100%" height="100%" fill="black" fillOpacity={0.4} mask="url(#tour-hole)" />
        <rect
          x={hole.left}
          y={hole.top}
          width={hole.width}
          height={hole.height}
          rx={10}
          fill="none"
          strokeWidth={2}
          className="stroke-accent-500"
          data-testid="tour-spotlight"
        />
      </svg>

      <div
        ref={plateRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        aria-describedby="tour-body"
        tabIndex={-1}
        className="absolute flex max-h-[calc(100dvh-2rem)] flex-col rounded-xl bg-chrome-900 shadow-float outline-none"
        style={{ left: place.left, top: place.top, width }}
        data-tooltip-side="below"
        data-testid="tour-plate"
      >
        <div key={step.id} className="min-h-0 overflow-y-auto px-4 pb-3 pt-3.5">
          <h2 id="tour-title" className="title-display flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm text-chrome-100">
            <span>{step.title}</span>
            {step.keys?.map((key) => (
              <kbd key={key} className="rounded-sm border border-chrome-700 px-1 font-sans text-xs font-medium text-chrome-300">
                {key}
              </kbd>
            ))}
          </h2>
          <p id="tour-body" className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-chrome-300">
            {step.id === "document" && `${automatic ? "Skip" : "End"} Tour keeps the practice wing open. `}
            {step.body}
            {at.inMore && " The window is too short to show it on the toolbar, so it is under More."}
          </p>
          {(step.id === "document" || step.id === "goal") && onHome && (
            <button onClick={onHome} title="End the tour and go to Home" className="mt-2 rounded-md text-sm font-medium text-accent-400 hover:underline">
              Go to Home
            </button>
          )}
          {step.id === "edit" && onPractice && (
            <button onClick={onPractice} title="Start a guided edit of Aerodynamics" className="mt-2 rounded-md text-sm font-medium text-accent-400 hover:underline">
              Try editing Aerodynamics
            </button>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1 border-t border-chrome-700 px-2 py-2">
          <button
            onClick={onEnd}
            title={`${automatic ? "Skip" : "End"} the tour (${formatKey("escape")})`}
            className="rounded-md px-3 py-1.5 text-sm text-chrome-300 transition-colors hover:bg-chrome-800 hover:text-chrome-100"
            data-testid="tour-end"
          >
            {automatic ? "Skip Tour" : "End Tour"}
          </button>
          {/* A count, so in mono, and in the footer: a small caps label above
              the title would head the plate, which a label never does. */}
          <span className="flex-1 text-center font-mono text-[11px] tabular-nums text-chrome-400" data-testid="tour-count">
            {onTask && "Intro "}{position} / {count}
          </span>
          <button
            onClick={back}
            disabled={position === 1}
            title={`Previous (${formatKey("arrowleft")})`}
            className="rounded-md px-3 py-1.5 text-sm text-chrome-300 transition-colors hover:bg-chrome-800 hover:text-chrome-100 disabled:pointer-events-none disabled:opacity-50"
            data-testid="tour-back"
          >
            Back
          </button>
          <button
            onClick={next}
            title={last ? (onTask ? "Start the practice task" : "Finish the tour") : `Next (${formatKey("arrowright")})`}
            className="rounded-md bg-accent-solid px-3 py-1.5 text-sm font-medium text-accent-ink transition-colors hover:bg-accent-solid-hover"
            data-testid="tour-next"
          >
            {last ? (onTask ? "Try it" : "Done") : "Next"}
          </button>
        </div>
      </div>
    </div>
  );
}
