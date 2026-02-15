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
}

export default function AddElementModal({ open, onClose, onSubmit, mode = "add", initialValues }: AddElementModalProps) {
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

  // Auto-populate ID from name unless manually edited
  useEffect(() => {
    if (!idManuallyEdited) {
      setId(slugify(name));
    }
  }, [name, idManuallyEdited]);

  if (!open) return null;

  const canSubmit = name.trim() !== "" && id.trim() !== "";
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
          onChange={(e) => setName(e.target.value)}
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
          className="mb-4 w-full rounded border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          data-testid="element-id-input"
        />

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
