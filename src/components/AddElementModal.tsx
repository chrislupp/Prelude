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
}

interface AddElementModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (name: string, id: string, type: string) => void;
  mode?: "add" | "edit";
  initialValues?: ElementValues;
  existingIds?: string[];
}

export default function AddElementModal({ open, onClose, onSubmit, mode = "add", initialValues, existingIds = [] }: AddElementModalProps) {
  const [name, setName] = useState("");
  const [id, setId] = useState("");
  const [type, setType] = useState<string>("explicit");
  const [idManuallyEdited, setIdManuallyEdited] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);

  // Reset state when modal opens
  useEffect(() => {
    if (open) {
      if (mode === "edit" && initialValues) {
        setName(initialValues.name);
        setId(initialValues.id);
        setType(initialValues.type);
        setIdManuallyEdited(true);
      } else {
        setName("");
        setId("");
        setType("explicit");
        setIdManuallyEdited(false);
      }
      // Focus name input after render
      requestAnimationFrame(() => nameInputRef.current?.focus());
    }
  }, [open, mode, initialValues]);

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
      onSubmit(name.trim(), id.trim(), type);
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
        className="w-80 rounded-lg bg-white p-6 shadow-xl"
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
