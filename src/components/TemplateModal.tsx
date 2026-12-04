// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useState, useEffect, useRef } from "react";
import TemplateFields, { isDuplicateTemplateName } from "./TemplateFields";
import type { TemplateValues } from "./TemplateFields";
import { formatKey } from "../utils/shortcuts";

export type { TemplateValues };

const EMPTY: TemplateValues = { name: "", type: "explicit", inputs: [], outputs: [] };

interface TemplateModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (name: string, type: string, inputs: string[], outputs: string[]) => void;
  mode?: "add" | "edit";
  initialValues?: TemplateValues;
  existingNames?: string[];
}

export default function TemplateModal({
  open,
  onClose,
  onSubmit,
  mode = "add",
  initialValues,
  existingNames = [],
}: TemplateModalProps) {
  const isEdit = mode === "edit";
  const [values, setValues] = useState<TemplateValues>(EMPTY);
  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setValues(
      isEdit && initialValues
        ? { ...initialValues, inputs: [...initialValues.inputs], outputs: [...initialValues.outputs] }
        : EMPTY,
    );
    requestAnimationFrame(() => nameInputRef.current?.focus());
  }, [open, isEdit, initialValues]);

  if (!open) return null;

  const trimmedName = values.name.trim();
  // In edit mode the entry's own name is not a collision with itself.
  const duplicateName = isDuplicateTemplateName(
    values.name,
    existingNames,
    isEdit ? initialValues?.name : undefined,
  );
  const canSubmit = trimmedName !== "" && !duplicateName;

  const handleSubmit = () => {
    if (!canSubmit) return;
    onSubmit(trimmedName, values.type, values.inputs, values.outputs);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") onClose();
    if (e.key === "Enter") handleSubmit();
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

        <TemplateFields
          values={values}
          onChange={setValues}
          duplicateName={duplicateName}
          nameInputRef={nameInputRef}
        />

        <div className="touch-roomy mt-1 flex justify-end gap-2">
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
            title={`${isEdit ? "Save changes to this type" : "Add this type to the diagram"} (${formatKey("enter")})`}
            className="rounded-md bg-accent-solid px-4 py-2 text-sm font-medium text-accent-ink hover:bg-accent-solid-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isEdit ? "Save" : "Add"}
          </button>
        </div>
      </div>
    </div>
  );
}
