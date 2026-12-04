// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useState, useEffect, useRef } from "react";
import type { N2Element } from "mdo-n2";
import { isProcessStep, memberSteps, mergeRepeats } from "../utils/processSteps";
import { formatKey } from "../utils/shortcuts";
import SelectField from "./SelectField";

export interface ProcessValues {
  index: number;
  steps: string[];
  arrow: boolean;
}

interface ProcessModalProps {
  open: boolean;
  onClose: () => void;
  onUpdate: (index: number, steps: string[], arrow?: boolean) => void;
  onDelete: (index: number) => void;
  initialValues?: ProcessValues;
  elements: N2Element[];
}

export default function ProcessModal({ open, onClose, onUpdate, onDelete, initialValues, elements }: ProcessModalProps) {
  const [steps, setSteps] = useState<string[]>(["", ""]);
  const [arrow, setArrow] = useState(true);
  const firstSelectRef = useRef<HTMLSelectElement>(null);

  useEffect(() => {
    if (open && initialValues) {
      setSteps([...initialValues.steps]);
      setArrow(initialValues.arrow);
      requestAnimationFrame(() => firstSelectRef.current?.focus());
    }
  }, [open, initialValues]);

  if (!open || !initialValues) return null;

  // A process visits elements. A group can only arrive here from a file or an
  // older diagram, since it is never offered; it has to be expanded before
  // the process can be saved.
  const byId = new Map(elements.map((e) => [e.id, e]));
  const containerAt = (step: string) => {
    const el = byId.get(step);
    return el && !isProcessStep(el) ? el : null;
  };
  // A step naming an element that is gone matches no option, so without this
  // it would show as unset while still being saved as it was
  const missingAt = (step: string) => step !== "" && !byId.has(step);
  const choices = elements.filter(isProcessStep);
  const canSubmit = steps.length >= 2 && steps.every((s) => s !== "" && !containerAt(s) && !missingAt(s));

  const expandStep = (index: number) => {
    const container = containerAt(steps[index]);
    if (!container) return;
    setSteps(mergeRepeats([...steps.slice(0, index), ...memberSteps(container), ...steps.slice(index + 1)]));
  };

  const handleStepChange = (index: number, value: string) => {
    const newSteps = [...steps];
    newSteps[index] = value;
    setSteps(newSteps);
  };

  const handleAddStep = () => {
    setSteps([...steps, ""]);
  };

  const handleRemoveStep = (index: number) => {
    if (steps.length <= 2) return;
    setSteps(steps.filter((_, i) => i !== index));
  };

  const handleSubmit = () => {
    if (!canSubmit) return;
    onUpdate(initialValues.index, steps, arrow);
    onClose();
  };

  const handleDelete = () => {
    onDelete(initialValues.index);
    onClose();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      onClose();
    } else if (e.key === "Enter" && canSubmit) {
      handleSubmit();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
      onClick={onClose}
      onKeyDown={handleKeyDown}
      data-testid="process-modal-backdrop"
    >
      <div
        className="w-96 rounded-xl bg-chrome-900 p-6 shadow-float"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="mb-4 title-display text-lg text-chrome-100">Edit Process</h2>

        <label className="mb-2 block text-sm font-medium text-chrome-300">Steps</label>
        <div className="mb-3 space-y-2" data-testid="steps-list">
          {steps.map((step, i) => {
            const container = containerAt(step);
            const missing = missingAt(step);
            const members = container ? memberSteps(container).length : 0;
            return (
              <div key={i}>
                <div className="flex items-center gap-2">
                  <span className="w-5 text-right font-mono text-xs text-chrome-400">{i + 1}.</span>
                  <SelectField
                    wrapperClassName="flex-1"
                    ref={i === 0 ? firstSelectRef : undefined}
                    value={step}
                    onChange={(e) => handleStepChange(i, e.target.value)}
                    className={`rounded-md border bg-chrome-950 px-3 py-1.5 text-sm text-chrome-100 focus:outline-none focus:ring-1 ${
                      container || missing ? "border-error-500/70 focus:border-error-500 focus:ring-error-500" : "border-chrome-500 focus:border-accent-500 focus:ring-accent-500"
                    }`}
                    data-testid={`step-select-${i}`}
                  >
                    <option value="">Select element...</option>
                    {container && (
                      <option value={container.id} disabled>
                        {container.name} ({container.type})
                      </option>
                    )}
                    {missing && (
                      <option value={step} disabled>
                        {step} (missing)
                      </option>
                    )}
                    {choices.map((e) => (
                      <option key={e.id} value={e.id}>{e.name}</option>
                    ))}
                  </SelectField>
                  <button
                    onClick={() => handleRemoveStep(i)}
                    disabled={steps.length <= 2}
                    title={steps.length <= 2 ? "A process needs at least two steps" : `Remove step ${i + 1} from the process`}
                    className="rounded p-1 text-chrome-400 hover:bg-chrome-800 hover:text-chrome-200 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent"
                    data-testid={`remove-step-${i}`}
                    aria-label={`Remove step ${i + 1}`}
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4">
                      <path d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z" />
                    </svg>
                  </button>
                </div>
                {container && (
                  <p className="ml-7 mt-1 text-xs text-error-400" data-testid={`step-container-${i}`}>
                    A process goes to the elements in a {container.type}, not to the {container.type} itself.{" "}
                    <button
                      onClick={() => expandStep(i)}
                      title={members === 0 ? `Remove this ${container.type} from the process` : `Replace this ${container.type} with its elements`}
                      className="font-medium text-accent-400 hover:text-accent-300"
                      data-testid={`expand-step-${i}`}
                    >
                      {members === 0 ? "Remove it" : `Expand into its ${members} ${members === 1 ? "element" : "elements"}`}
                    </button>
                  </p>
                )}
                {missing && (
                  <p className="ml-7 mt-1 text-xs text-error-400" data-testid={`step-missing-${i}`}>
                    No element has the id <span className="font-mono">{step}</span>. Pick one, or remove the step.
                  </p>
                )}
              </div>
            );
          })}
        </div>

        <button
          onClick={handleAddStep}
          title="Add another step to the process"
          className="mb-4 text-sm text-accent-400 hover:text-accent-300"
          data-testid="add-step-btn"
        >
          + Add Step
        </button>

        <label className="mb-4 flex items-center gap-2 text-sm text-chrome-300">
          <input
            type="checkbox"
            checked={arrow}
            onChange={(e) => setArrow(e.target.checked)}
            className="rounded accent-accent-solid"
            data-testid="arrow-checkbox"
          />
          Show arrowheads
        </label>

        <div className="flex justify-between">
          <button
            onClick={handleDelete}
            title="Delete this process from the diagram"
            className="rounded-md bg-error-500/15 px-4 py-2 text-sm font-medium text-error-400 hover:bg-error-500/25"
            data-testid="delete-process-btn"
          >
            Delete
          </button>
          <div className="flex gap-2">
            <button
              onClick={onClose}
              title={`Close without saving (${formatKey("escape")})`}
              className="rounded-md px-4 py-2 text-sm text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100"
            >
              Cancel
            </button>
            <button
              onClick={handleSubmit}
              disabled={!canSubmit}
              title={canSubmit ? `Save the changes to this process (${formatKey("enter")})` : "Pick an element for every step first"}
              className="rounded-md bg-accent-solid px-4 py-2 text-sm font-medium text-accent-ink hover:bg-accent-solid-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              Save
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
