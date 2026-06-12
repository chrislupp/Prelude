import { useState, useEffect, useRef } from "react";
import type { N2Element } from "mdo-n2";

export interface ProcessValues {
  index: number;
  steps: string[];
  arrow: boolean;
}

interface ProcessModalProps {
  open: boolean;
  onClose: () => void;
  onAdd: (steps: string[], arrow?: boolean) => void;
  onUpdate?: (index: number, steps: string[], arrow?: boolean) => void;
  onDelete?: (index: number) => void;
  mode?: "add" | "edit";
  initialValues?: ProcessValues;
  elements: N2Element[];
}

export default function ProcessModal({ open, onClose, onAdd, onUpdate, onDelete, mode = "add", initialValues, elements }: ProcessModalProps) {
  const [steps, setSteps] = useState<string[]>(["", ""]);
  const [arrow, setArrow] = useState(true);
  const firstSelectRef = useRef<HTMLSelectElement>(null);

  const isEdit = mode === "edit";

  useEffect(() => {
    if (open) {
      if (isEdit && initialValues) {
        setSteps([...initialValues.steps]);
        setArrow(initialValues.arrow);
      } else {
        setSteps(["", ""]);
        setArrow(true);
      }
      requestAnimationFrame(() => firstSelectRef.current?.focus());
    }
  }, [open, mode, initialValues]);

  if (!open) return null;

  const canSubmit = steps.length >= 2 && steps.every((s) => s !== "");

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
    if (isEdit && initialValues && onUpdate) {
      onUpdate(initialValues.index, steps, arrow);
    } else {
      onAdd(steps, arrow);
    }
    onClose();
  };

  const handleDelete = () => {
    if (isEdit && initialValues && onDelete) {
      onDelete(initialValues.index);
      onClose();
    }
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
      onClick={onClose}
      onKeyDown={handleKeyDown}
      data-testid="process-modal-backdrop"
    >
      <div
        className="w-96 rounded-xl border border-chrome-700 bg-chrome-900 p-6 shadow-2xl shadow-black/50"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="mb-4 text-lg font-semibold text-chrome-100">
          {isEdit ? "Edit Process" : "Add Process"}
        </h2>

        <label className="mb-2 block text-sm font-medium text-chrome-300">Steps</label>
        <div className="mb-3 space-y-2" data-testid="steps-list">
          {steps.map((step, i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="w-5 text-right font-mono text-xs text-chrome-400">{i + 1}.</span>
              <select
                ref={i === 0 ? firstSelectRef : undefined}
                value={step}
                onChange={(e) => handleStepChange(i, e.target.value)}
                className="flex-1 rounded-md border border-chrome-700 bg-chrome-950 px-3 py-1.5 text-sm text-chrome-100 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500"
                data-testid={`step-select-${i}`}
              >
                <option value="">Select element...</option>
                {elements.map((e) => (
                  <option key={e.id} value={e.id}>{e.name}</option>
                ))}
              </select>
              <button
                onClick={() => handleRemoveStep(i)}
                disabled={steps.length <= 2}
                className="rounded p-1 text-chrome-400 hover:bg-chrome-800 hover:text-chrome-200 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent"
                data-testid={`remove-step-${i}`}
                aria-label={`Remove step ${i + 1}`}
              >
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4">
                  <path d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z" />
                </svg>
              </button>
            </div>
          ))}
        </div>

        <button
          onClick={handleAddStep}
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
            className="rounded accent-accent-500"
            data-testid="arrow-checkbox"
          />
          Show arrowheads
        </label>

        <div className="flex justify-between">
          <div>
            {isEdit && (
              <button
                onClick={handleDelete}
                className="rounded-md bg-red-500/15 px-4 py-2 text-sm font-medium text-red-400 hover:bg-red-500/25"
                data-testid="delete-process-btn"
              >
                Delete
              </button>
            )}
          </div>
          <div className="flex gap-2">
            <button
              onClick={onClose}
              className="rounded-md px-4 py-2 text-sm text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100"
            >
              Cancel
            </button>
            <button
              onClick={handleSubmit}
              disabled={!canSubmit}
              className="rounded-md bg-accent-500 px-4 py-2 text-sm font-medium text-chrome-950 hover:bg-accent-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isEdit ? "Save" : "Add"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
