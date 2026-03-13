import { useState, useEffect, useRef } from "react";
import type { N2Element } from "mdo-n2";
import { ConnectionValidator } from "mdo-n2";

export interface ConnectionValues {
  sourceId: string;
  targetId: string;
  outputName: string;
  inputName: string;
}

interface ConnectionModalProps {
  open: boolean;
  onClose: () => void;
  onAdd: (sourceId: string, targetId: string, outputName: string, inputName: string) => void;
  onUpdate?: (oldSourceId: string, oldTargetId: string, oldOutput: string, oldInput: string, newSourceId: string, newTargetId: string, newOutput: string, newInput: string) => void;
  onDelete?: (sourceId: string, targetId: string, outputName: string, inputName: string) => void;
  mode?: "add" | "edit";
  initialValues?: ConnectionValues;
  elements: N2Element[];
  /** Pre-select source element in add mode */
  defaultSourceId?: string;
}

export default function ConnectionModal({ open, onClose, onAdd, onUpdate, onDelete, mode = "add", initialValues, elements, defaultSourceId }: ConnectionModalProps) {
  const [sourceId, setSourceId] = useState("");
  const [targetId, setTargetId] = useState("");
  const [outputName, setOutputName] = useState("");
  const [inputName, setInputName] = useState("");
  const [error, setError] = useState("");
  const sourceRef = useRef<HTMLSelectElement>(null);

  const isEdit = mode === "edit";

  // Reset state when modal opens
  useEffect(() => {
    if (open) {
      if (isEdit && initialValues) {
        setSourceId(initialValues.sourceId);
        setTargetId(initialValues.targetId);
        setOutputName(initialValues.outputName);
        setInputName(initialValues.inputName);
      } else {
        setSourceId(defaultSourceId ?? "");
        setTargetId("");
        setOutputName("");
        setInputName("");
      }
      setError("");
      requestAnimationFrame(() => sourceRef.current?.focus());
    }
  }, [open, mode, initialValues, defaultSourceId]);

  if (!open) return null;

  const sourceElement = elements.find((e) => e.id === sourceId);
  const targetElement = elements.find((e) => e.id === targetId);

  const sourceOutputs = sourceElement?.outputs ?? [];
  const targetInputs = targetElement?.inputs ?? [];

  // Filter targets to exclude self
  const targetOptions = elements.filter((e) => e.id !== sourceId);

  const canSubmit = sourceId !== "" && targetId !== "" && outputName !== "" && inputName !== "";

  const validate = (): string | null => {
    if (!sourceElement || !targetElement) return "Source and target must be selected";
    const result = ConnectionValidator.validateConnection(sourceElement, targetElement, outputName, inputName);
    if (!result.valid) {
      // In edit mode, allow keeping the same connection values (the "duplicate" is itself)
      if (isEdit && initialValues &&
        sourceId === initialValues.sourceId &&
        targetId === initialValues.targetId &&
        outputName === initialValues.outputName &&
        inputName === initialValues.inputName) {
        return null;
      }
      return result.error ?? "Invalid connection";
    }
    return null;
  };

  const handleSubmit = () => {
    if (!canSubmit) return;
    const err = validate();
    if (err) {
      setError(err);
      return;
    }
    if (isEdit && initialValues && onUpdate) {
      onUpdate(
        initialValues.sourceId, initialValues.targetId, initialValues.outputName, initialValues.inputName,
        sourceId, targetId, outputName, inputName,
      );
    } else {
      onAdd(sourceId, targetId, outputName, inputName);
    }
    onClose();
  };

  const handleDelete = () => {
    if (isEdit && initialValues && onDelete) {
      onDelete(initialValues.sourceId, initialValues.targetId, initialValues.outputName, initialValues.inputName);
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

  const handleSourceChange = (newSourceId: string) => {
    setSourceId(newSourceId);
    setOutputName("");
    setError("");
    // If new source is same as current target, clear target
    if (newSourceId === targetId) {
      setTargetId("");
      setInputName("");
    }
  };

  const handleTargetChange = (newTargetId: string) => {
    setTargetId(newTargetId);
    setInputName("");
    setError("");
  };

  const noSourceOutputs = sourceElement && sourceElement.outputs.length === 0;
  const noTargetInputs = targetElement && targetElement.inputs.length === 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
      onClick={onClose}
      onKeyDown={handleKeyDown}
      data-testid="connection-modal-backdrop"
    >
      <div
        className="w-96 rounded-lg bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="mb-4 text-lg font-semibold text-gray-800">
          {isEdit ? "Edit Connection" : "Add Connection"}
        </h2>

        <label className="mb-1 block text-sm font-medium text-gray-600">Source Element</label>
        <select
          ref={sourceRef}
          value={sourceId}
          onChange={(e) => handleSourceChange(e.target.value)}
          className="mb-3 w-full rounded border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          data-testid="source-select"
        >
          <option value="">Select source...</option>
          {elements.map((e) => (
            <option key={e.id} value={e.id}>{e.name}</option>
          ))}
        </select>

        <label className="mb-1 block text-sm font-medium text-gray-600">Output</label>
        {noSourceOutputs ? (
          <p className="mb-3 text-xs text-amber-600" data-testid="no-outputs-msg">
            This element has no outputs defined. Add outputs in Edit Mode first.
          </p>
        ) : (
          <select
            value={outputName}
            onChange={(e) => { setOutputName(e.target.value); setError(""); }}
            disabled={!sourceId}
            className="mb-3 w-full rounded border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:bg-gray-50 disabled:text-gray-400"
            data-testid="output-select"
          >
            <option value="">Select output...</option>
            {sourceOutputs.map((o) => (
              <option key={o} value={o}>{o}</option>
            ))}
          </select>
        )}

        <label className="mb-1 block text-sm font-medium text-gray-600">Target Element</label>
        <select
          value={targetId}
          onChange={(e) => handleTargetChange(e.target.value)}
          disabled={!sourceId}
          className="mb-3 w-full rounded border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:bg-gray-50 disabled:text-gray-400"
          data-testid="target-select"
        >
          <option value="">Select target...</option>
          {targetOptions.map((e) => (
            <option key={e.id} value={e.id}>{e.name}</option>
          ))}
        </select>

        <label className="mb-1 block text-sm font-medium text-gray-600">Input</label>
        {noTargetInputs ? (
          <p className="mb-4 text-xs text-amber-600" data-testid="no-inputs-msg">
            This element has no inputs defined. Add inputs in Edit Mode first.
          </p>
        ) : (
          <select
            value={inputName}
            onChange={(e) => { setInputName(e.target.value); setError(""); }}
            disabled={!targetId}
            className="mb-4 w-full rounded border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:bg-gray-50 disabled:text-gray-400"
            data-testid="input-select"
          >
            <option value="">Select input...</option>
            {targetInputs.map((i) => (
              <option key={i} value={i}>{i}</option>
            ))}
          </select>
        )}

        {error && (
          <p className="mb-3 text-xs text-red-600" data-testid="connection-error">
            {error}
          </p>
        )}

        <div className="flex justify-between">
          <div>
            {isEdit && (
              <button
                onClick={handleDelete}
                className="rounded bg-red-50 px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-100"
                data-testid="delete-connection-btn"
              >
                Delete
              </button>
            )}
          </div>
          <div className="flex gap-2">
            <button
              onClick={onClose}
              className="rounded px-4 py-2 text-sm text-gray-600 hover:bg-gray-100"
            >
              Cancel
            </button>
            <button
              onClick={handleSubmit}
              disabled={!canSubmit}
              className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isEdit ? "Save" : "Add"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
