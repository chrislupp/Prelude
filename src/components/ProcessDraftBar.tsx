// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useRef, type RefObject } from "react";
import { formatActionShortcut, formatKey } from "../utils/shortcuts";
import { useBarPlacement, type BarLanes } from "../hooks/useClearance";
import { usePointerKind } from "../hooks/usePointerKind";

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
  /** The zoom bar: on a screen too narrow for both, this bar moves to the top edge. */
  avoidRef?: RefObject<HTMLElement | null>;
  /** Set while the toolbar stands in a strip on one side: where this bar may go instead. */
  lanes?: BarLanes;
  disabled?: boolean;
}

export default function ProcessDraftBar({ steps, arrow, onArrowChange, onRemoveStep, onCommit, onCancel, avoidRef, lanes, disabled = false }: ProcessDraftBarProps) {
  const barRef = useRef<HTMLDivElement | null>(null);
  const { atTop, style } = useBarPlacement(barRef, avoidRef, lanes);
  // Keys are named only to a mouse or trackpad user; a finger has the chips
  const touch = usePointerKind() === "touch";
  return (
    <div
      ref={barRef}
      style={style}
      className={`touch-roomy fixed ${atTop ? "safe-t top-4" : "safe-b bottom-6"} left-1/2 z-40 flex w-max max-w-[90vw] -translate-x-1/2 items-center gap-3 rounded-xl border border-chrome-700 bg-chrome-900/95 px-4 py-2.5 shadow-2xl shadow-black/50 backdrop-blur max-sm:gap-2 max-sm:px-3`}
      data-testid="process-draft-bar"
    >
      {steps.length === 0 ? (
        <p className="text-sm text-chrome-300">
          {touch ? "Tap" : "Click"} elements in order to define a process
          <span className="ml-2 text-xs text-chrome-400">· {touch ? "tap a process line to edit" : "click a process line to edit · Esc to leave"}</span>
        </p>
      ) : (
        <>
          <div className="touch-dense flex min-w-14 max-w-[50vw] items-center gap-1.5 overflow-x-auto" data-testid="process-draft-steps">
            {steps.map((step, i) => (
              <span key={`${step.id}-${i}`} className="flex shrink-0 items-center gap-1.5">
                {i > 0 && <span className="text-accent-400">→</span>}
                <button
            disabled={disabled}
                  onClick={() => onRemoveStep(i)}
                  title="Remove step"
                  className="group flex items-center gap-1 rounded-md bg-chrome-800 px-2 py-1 text-sm text-chrome-200 hover:bg-red-500/15 hover:text-red-300"
                  data-testid={`draft-step-${i}`}
                >
                  <span className="font-mono text-[10px] text-accent-400 group-hover:text-red-400">{i + 1}</span>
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
              className="rounded accent-accent-500"
              data-testid="draft-arrow-checkbox"
            />
            Arrows
          </label>
          <button
            onClick={onCommit}
            disabled={disabled || steps.length < 2}
            title={steps.length < 2 ? "Add at least two steps first" : `Add this process to the diagram (${formatKey("enter")})`}
            className="shrink-0 rounded-md bg-accent-500 px-3 py-1.5 text-sm font-medium text-chrome-950 hover:bg-accent-400 disabled:cursor-not-allowed disabled:opacity-40"
            data-testid="draft-commit-btn"
          >
            Add process{!touch && ` ${formatKey("Enter")}`}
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
          {!touch && (
            <span className="shrink-0 text-[10px] text-chrome-400">
              {formatKey("Backspace")} / {formatActionShortcut("z")} undo step
            </span>
          )}
        </>
      )}
    </div>
  );
}
