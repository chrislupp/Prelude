import { useState, useEffect, useRef } from "react";

const TEMPLATE_TYPES: { value: string; label: string }[] = [
  { value: "explicit", label: "Explicit Discipline" },
  { value: "implicit", label: "Implicit Discipline" },
  { value: "solver", label: "Solver" },
  { value: "driver", label: "Driver" },
  { value: "datablock", label: "Datablock" },
];

export interface TemplateValues {
  name: string;
  type: string;
  inputs: string[];
  outputs: string[];
}

interface TemplateModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (name: string, type: string, inputs: string[], outputs: string[]) => void;
  mode?: "add" | "edit";
  initialValues?: TemplateValues;
  existingNames?: string[];
}

export default function TemplateModal({ open, onClose, onSubmit, mode = "add", initialValues, existingNames = [] }: TemplateModalProps) {
  const [name, setName] = useState("");
  const [type, setType] = useState("explicit");
  const [inputs, setInputs] = useState<string[]>([]);
  const [outputs, setOutputs] = useState<string[]>([]);
  const [inputText, setInputText] = useState("");
  const [outputText, setOutputText] = useState("");
  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      if (mode === "edit" && initialValues) {
        setName(initialValues.name);
        setType(initialValues.type);
        setInputs([...initialValues.inputs]);
        setOutputs([...initialValues.outputs]);
      } else {
        setName("");
        setType("explicit");
        setInputs([]);
        setOutputs([]);
      }
      setInputText("");
      setOutputText("");
      requestAnimationFrame(() => nameInputRef.current?.focus());
    }
  }, [open, mode, initialValues]);

  const handleAddInput = () => {
    const trimmed = inputText.trim();
    if (trimmed && !inputs.includes(trimmed)) {
      setInputs([...inputs, trimmed]);
    }
    setInputText("");
  };

  const handleRemoveInput = (val: string) => {
    setInputs(inputs.filter((v) => v !== val));
  };

  const handleAddOutput = () => {
    const trimmed = outputText.trim();
    if (trimmed && !outputs.includes(trimmed)) {
      setOutputs([...outputs, trimmed]);
    }
    setOutputText("");
  };

  const handleRemoveOutput = (val: string) => {
    setOutputs(outputs.filter((v) => v !== val));
  };

  if (!open) return null;

  const trimmedName = name.trim();
  const isDuplicateName =
    trimmedName !== "" &&
    existingNames.some(
      (existing) => existing.toLowerCase() === trimmedName.toLowerCase() && (mode !== "edit" || existing.toLowerCase() !== initialValues?.name.toLowerCase()),
    );
  const canSubmit = trimmedName !== "" && !isDuplicateName;
  const isEdit = mode === "edit";

  const handleSubmit = () => {
    if (canSubmit) {
      onSubmit(trimmedName, type, inputs, outputs);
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
      data-testid="template-modal-backdrop"
    >
      <div
        className="w-96 rounded-xl border border-chrome-700 bg-chrome-900 p-6 shadow-2xl shadow-black/50"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="mb-4 text-lg font-semibold text-chrome-100">
          {isEdit ? "Edit Type" : "Add Type"}
        </h2>

        <label className="mb-1 block text-sm font-medium text-chrome-300">Name</label>
        <input
          ref={nameInputRef}
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Aero Solver"
          className={`w-full rounded-md border bg-chrome-950 px-3 py-2 text-sm text-chrome-100 placeholder:text-chrome-400 focus:outline-none focus:ring-1 ${isDuplicateName ? "border-red-500/70 focus:border-red-500 focus:ring-red-500 mb-1" : "border-chrome-700 focus:border-accent-500 focus:ring-accent-500 mb-3"}`}
          data-testid="template-name-input"
        />
        {isDuplicateName && (
          <p className="mb-3 text-xs text-red-400" data-testid="duplicate-name-error">
            A type with name "{trimmedName}" already exists
          </p>
        )}

        <label className="mb-1 block text-sm font-medium text-chrome-300">Type</label>
        <select
          value={type}
          onChange={(e) => setType(e.target.value)}
          className="mb-3 w-full rounded-md border border-chrome-700 bg-chrome-950 px-3 py-2 text-sm text-chrome-100 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500"
          data-testid="template-type-select"
        >
          {TEMPLATE_TYPES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>

        <label className="mb-1 block text-sm font-medium text-chrome-300">Inputs</label>
        <div className="mb-3" data-testid="template-inputs-section">
          {inputs.length > 0 && (
            <div className="mb-1 flex flex-wrap gap-1">
              {inputs.map((val) => (
                <span
                  key={val}
                  className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 px-2 py-0.5 font-mono text-xs text-sky-300"
                  data-testid="template-input-chip"
                >
                  {val}
                  <button
                    type="button"
                    onClick={() => handleRemoveInput(val)}
                    className="text-sky-400 hover:text-sky-200"
                    aria-label={`Remove input ${val}`}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
          <div className="flex gap-1">
            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  e.stopPropagation();
                  handleAddInput();
                }
              }}
              placeholder="Add input..."
              className="flex-1 rounded-md border border-chrome-700 bg-chrome-950 px-2 py-1 text-sm text-chrome-100 placeholder:text-chrome-400 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
              data-testid="template-input-text"
            />
            <button
              type="button"
              onClick={handleAddInput}
              className="rounded-md bg-sky-500/15 px-2 py-1 text-sm text-sky-300 hover:bg-sky-500/25"
              data-testid="template-add-input-btn"
            >
              +
            </button>
          </div>
        </div>

        <label className="mb-1 block text-sm font-medium text-chrome-300">Outputs</label>
        <div className="mb-4" data-testid="template-outputs-section">
          {outputs.length > 0 && (
            <div className="mb-1 flex flex-wrap gap-1">
              {outputs.map((val) => (
                <span
                  key={val}
                  className="inline-flex items-center gap-1 rounded-full bg-accent-500/15 px-2 py-0.5 font-mono text-xs text-accent-300"
                  data-testid="template-output-chip"
                >
                  {val}
                  <button
                    type="button"
                    onClick={() => handleRemoveOutput(val)}
                    className="text-accent-400 hover:text-accent-300"
                    aria-label={`Remove output ${val}`}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
          <div className="flex gap-1">
            <input
              type="text"
              value={outputText}
              onChange={(e) => setOutputText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  e.stopPropagation();
                  handleAddOutput();
                }
              }}
              placeholder="Add output..."
              className="flex-1 rounded-md border border-chrome-700 bg-chrome-950 px-2 py-1 text-sm text-chrome-100 placeholder:text-chrome-400 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500"
              data-testid="template-output-text"
            />
            <button
              type="button"
              onClick={handleAddOutput}
              className="rounded-md bg-accent-500/15 px-2 py-1 text-sm text-accent-300 hover:bg-accent-500/25"
              data-testid="template-add-output-btn"
            >
              +
            </button>
          </div>
        </div>

        <div className="flex justify-end gap-2">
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
  );
}
