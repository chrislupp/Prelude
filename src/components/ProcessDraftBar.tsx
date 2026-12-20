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

import { useLayoutEffect, useRef, useState } from "react";
import { formatActionShortcut, formatKey } from "../utils/shortcuts";
import { useHardwareKeyboard } from "../hooks/useInputKind";
import ActionBar from "./ActionBar";
import StripActionBar from "./StripActionBar";
import type { BarLanes } from "../hooks/useClearance";

export interface DraftStep {
  id: string;
  name: string;
}

interface ProcessDraftBarProps {
  steps: DraftStep[];
  arrow: boolean;
  onArrowChange: (arrow: boolean) => void;
  onRemoveStep: (index: number) => void;
  onCommit: () => void;
  onCancel: () => void;
  /**
   * Set only while the toolbar stands in a strip along one edge (iPhone Duo):
   * where the bar may go beside it. Without it the bar is placed as everywhere
   * else, centered and clear of the view pill.
   */
  lanes?: BarLanes;
  /** Holds every action while the editor cannot take one, as during a save. */
  disabled?: boolean;
}

/**
 * Appears once the first step is clicked: before that it has nothing to act
 * on, and a bar that only explains the mode is a standing instruction.
 *
 * The step list scrolls to its newest step, and whatever has scrolled off the
 * left fades out instead of being cut through mid-word.
 */
export default function ProcessDraftBar({ steps, arrow, onArrowChange, onRemoveStep, onCommit, onCancel, lanes, disabled = false }: ProcessDraftBarProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const [clipped, setClipped] = useState(false);
  // A keycap is printed once a hardware keyboard has been used; see SelectionBar.
  const keys = useHardwareKeyboard();

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    list.scrollLeft = list.scrollWidth;
    setClipped(list.scrollLeft > 0);
  }, [steps.length]);

  if (steps.length === 0) return null;
  const actions = (
      <>
          <div
            ref={listRef}
            onScroll={(e) => setClipped(e.currentTarget.scrollLeft > 0)}
            className={`touch-dense flex min-w-0 max-w-[50vw] items-center gap-1.5 overflow-x-auto ${
              clipped ? "[mask-image:linear-gradient(to_right,transparent,black_24px)]" : ""
            }`}
            data-testid="process-draft-steps"
          >
            {steps.map((step, i) => (
              <span key={`${step.id}-${i}`} className="flex shrink-0 items-center gap-1.5">
                {i > 0 && <span className="text-accent-400">→</span>}
                <button
                  disabled={disabled}
                  aria-label={`Remove step ${i + 1}, ${step.name}`}
                  onClick={() => onRemoveStep(i)}
                  title={`Remove this step (${formatKey("Backspace")} or ${formatActionShortcut("z")} removes the last)`}
                  className="group flex items-center gap-1 rounded-md bg-chrome-800 px-2 py-1 text-sm text-chrome-200 hover:bg-error-500/15 hover:text-error-300"
                  data-testid={`draft-step-${i}`}
                >
                  <span className="font-mono text-[10px] text-accent-400 group-hover:text-error-400">{i + 1}</span>
                  {step.name}
                </button>
              </span>
            ))}
          </div>
          <label className="flex shrink-0 items-center gap-1.5 text-xs text-chrome-300">
            <input
              type="checkbox"
              disabled={disabled}
              checked={arrow}
              onChange={(e) => onArrowChange(e.target.checked)}
              className="rounded accent-accent-solid"
              data-testid="draft-arrow-checkbox"
            />
            Arrows
          </label>
          <span role="status" id="draft-requirement" className="sr-only">
            {steps.length < 2 ? "Add another step to enable Add process." : ""}
          </span>
          <button
            aria-describedby={steps.length < 2 ? "draft-requirement" : undefined}
            onClick={onCommit}
            disabled={disabled || steps.length < 2}
            title={steps.length < 2 ? "Add at least two steps first" : `Add this process to the diagram (${formatKey("enter")})`}
            className="shrink-0 rounded-md bg-accent-solid px-3 py-1.5 text-sm font-medium text-accent-ink hover:bg-accent-solid-hover disabled:cursor-not-allowed disabled:opacity-40"
            data-testid="draft-commit-btn"
          >
            Add process{keys ? ` ${formatKey("Enter")}` : ""}
          </button>
          <button
            disabled={disabled}
            onClick={onCancel}
            title={`Discard this process (${formatKey("escape")})`}
            className="shrink-0 rounded-md px-2 py-1.5 text-sm text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100"
            data-testid="draft-cancel-btn"
          >
            Cancel
          </button>
      </>
  );
  if (lanes) return <StripActionBar testId="process-draft-bar" lanes={lanes}>{actions}</StripActionBar>;
  return <ActionBar testId="process-draft-bar">{actions}</ActionBar>;
}
