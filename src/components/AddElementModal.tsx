import { useState, useEffect, useRef } from "react";

const ELEMENT_TYPES: { value: string; label: string }[] = [
  { value: "explicit", label: "Explicit Discipline" },
  { value: "implicit", label: "Implicit Discipline" },
  { value: "solver", label: "Solver" },
  { value: "driver", label: "Driver" },
  { value: "datablock", label: "Datablock" },
  { value: "group", label: "Group" },
  { value: "partition", label: "Partition" },
];

const IO_SUPPORTED_TYPES = new Set(["explicit", "implicit", "solver", "driver", "datablock"]);

function slugify(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
}

function uniqueId(base: string, existing: string[]): string {
  if (!existing.includes(base)) return base;
  let n = 2;
  while (existing.includes(`${base}_${n}`)) n++;
  return `${base}_${n}`;
}

export interface ElementValues {
  name: string;
  id: string;
  type: string;
  inputs?: string[];
  outputs?: string[];
}

interface AddElementModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (name: string, id: string, type: string, inputs: string[], outputs: string[]) => void;
  mode?: "add" | "edit";
  initialValues?: ElementValues;
  existingIds?: string[];
}

export default function AddElementModal({ open, onClose, onSubmit, mode = "add", initialValues, existingIds = [] }: AddElementModalProps) {
  const [name, setName] = useState("");
  const [id, setId] = useState("");
  const [type, setType] = useState<string>("explicit");
  const [idManuallyEdited, setIdManuallyEdited] = useState(false);
  const [inputs, setInputs] = useState<string[]>([]);
  const [outputs, setOutputs] = useState<string[]>([]);
  const [inputText, setInputText] = useState("");
  const [outputText, setOutputText] = useState("");
  const nameInputRef = useRef<HTMLInputElement>(null);

  const supportsIO = IO_SUPPORTED_TYPES.has(type);

  // Reset state when modal opens
  useEffect(() => {
    if (open) {
      if (mode === "edit" && initialValues) {
        setName(initialValues.name);
        setId(initialValues.id);
        setType(initialValues.type);
        setIdManuallyEdited(true);
        setInputs(initialValues.inputs ? [...initialValues.inputs] : []);
        setOutputs(initialValues.outputs ? [...initialValues.outputs] : []);
      } else {
        setName("");
        setId("");
        setType("explicit");
        setIdManuallyEdited(false);
        setInputs([]);
        setOutputs([]);
      }
      setInputText("");
      setOutputText("");
      // Focus name input after render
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

  const trimmedId = id.trim();
  const isDuplicateId =
    trimmedId !== "" &&
    existingIds.some(
      (existing) => existing === trimmedId && (mode !== "edit" || existing !== initialValues?.id),
    );
  const canSubmit = name.trim() !== "" && trimmedId !== "" && !isDuplicateId;
  const isEdit = mode === "edit";

  const handleSubmit = () => {
    if (canSubmit) {
      onSubmit(name.trim(), id.trim(), type, supportsIO ? inputs : [], supportsIO ? outputs : []);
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
      onClick={onClose}
      onKeyDown={handleKeyDown}
      data-testid="add-element-backdrop"
    >
      <div
        className="w-96 rounded-lg bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="mb-4 text-lg font-semibold text-gray-800">
          {isEdit ? "Edit Element" : "Add Element"}
        </h2>

        <label className="mb-1 block text-sm font-medium text-gray-600">Type</label>
        <select
          value={type}
          onChange={(e) => setType(e.target.value)}
          className="mb-3 w-full rounded border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          data-testid="element-type-select"
        >
          {ELEMENT_TYPES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>

        <label className="mb-1 block text-sm font-medium text-gray-600">Name</label>
        <input
          ref={nameInputRef}
          type="text"
          value={name}
          onChange={(e) => {
            const newName = e.target.value;
            setName(newName);
            if (!idManuallyEdited) {
              setId(uniqueId(slugify(newName), existingIds));
            }
          }}
          placeholder="e.g. Aerodynamics"
          className="mb-3 w-full rounded border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          data-testid="element-name-input"
        />

        <label className="mb-1 block text-sm font-medium text-gray-600">ID</label>
        <input
          type="text"
          value={id}
          onChange={(e) => {
            setId(e.target.value);
            setIdManuallyEdited(true);
          }}
          placeholder="e.g. aero"
          className={`w-full rounded border px-3 py-2 text-sm focus:outline-none focus:ring-1 ${isDuplicateId ? "border-red-400 focus:border-red-500 focus:ring-red-500" : "border-gray-300 focus:border-blue-500 focus:ring-blue-500"} ${isDuplicateId ? "mb-1" : "mb-4"}`}
          data-testid="element-id-input"
        />
        {isDuplicateId && (
          <p className="mb-3 text-xs text-red-600" data-testid="duplicate-id-error">
            An element with ID "{trimmedId}" already exists
          </p>
        )}

        {supportsIO && (
          <>
            <label className="mb-1 block text-sm font-medium text-gray-600">Inputs</label>
            <div className="mb-3" data-testid="inputs-section">
              {inputs.length > 0 && (
                <div className="mb-1 flex flex-wrap gap-1">
                  {inputs.map((val) => (
                    <span
                      key={val}
                      className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2 py-0.5 text-xs text-blue-800"
                      data-testid="input-chip"
                    >
                      {val}
                      <button
                        type="button"
                        onClick={() => handleRemoveInput(val)}
                        className="text-blue-600 hover:text-blue-900"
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
                  className="flex-1 rounded border border-gray-300 px-2 py-1 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  data-testid="input-text"
                />
                <button
                  type="button"
                  onClick={handleAddInput}
                  className="rounded bg-blue-100 px-2 py-1 text-sm text-blue-700 hover:bg-blue-200"
                  data-testid="add-input-btn"
                >
                  +
                </button>
              </div>
            </div>

            <label className="mb-1 block text-sm font-medium text-gray-600">Outputs</label>
            <div className="mb-4" data-testid="outputs-section">
              {outputs.length > 0 && (
                <div className="mb-1 flex flex-wrap gap-1">
                  {outputs.map((val) => (
                    <span
                      key={val}
                      className="inline-flex items-center gap-1 rounded-full bg-green-100 px-2 py-0.5 text-xs text-green-800"
                      data-testid="output-chip"
                    >
                      {val}
                      <button
                        type="button"
                        onClick={() => handleRemoveOutput(val)}
                        className="text-green-600 hover:text-green-900"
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
                  className="flex-1 rounded border border-gray-300 px-2 py-1 text-sm focus:border-green-500 focus:outline-none focus:ring-1 focus:ring-green-500"
                  data-testid="output-text"
                />
                <button
                  type="button"
                  onClick={handleAddOutput}
                  className="rounded bg-green-100 px-2 py-1 text-sm text-green-700 hover:bg-green-200"
                  data-testid="add-output-btn"
                >
                  +
                </button>
              </div>
            </div>
          </>
        )}

        <div className="flex justify-end gap-2">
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
  );
}
