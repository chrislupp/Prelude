// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useState } from "react";
import { formatKey } from "../utils/shortcuts";
import SelectField from "./SelectField";
import { FieldLabel, inspectorField, inspectorFieldBad, inspectorFieldOk } from "./LibraryParts";

export const TEMPLATE_TYPES = [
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

interface TemplateFieldsProps {
  values: TemplateValues;
  onChange: (values: TemplateValues) => void;
  /** Shown under the name field when the name collides. */
  duplicateName?: boolean;
  nameInputRef?: React.Ref<HTMLInputElement>;
}

interface PortEditorProps {
  label: string;
  values: string[];
  onChange: (values: string[]) => void;
  testIds: { section: string; row: string; text: string; add: string };
}

/**
 * A list of variable names as ruled rows, the last of which is where the next
 * one is typed. A name is code, so it is set in mono and left alone on its
 * line: no pill around it, nothing to tell an input from an output but the
 * label over the list.
 */
function PortEditor({ label, values, onChange, testIds }: PortEditorProps) {
  const [draft, setDraft] = useState("");

  const add = () => {
    const trimmed = draft.trim();
    if (!trimmed || values.includes(trimmed)) return;
    onChange([...values, trimmed]);
    setDraft("");
  };

  return (
    <div className="border-t border-chrome-700" data-testid={testIds.section}>
      {values.map((val) => (
        <div
          key={val}
          className="flex h-[30px] items-center gap-2 border-b border-chrome-700 font-mono text-xs text-chrome-200"
          data-testid={testIds.row}
        >
          <span className="min-w-0 flex-1 truncate">{val}</span>
          <button
            type="button"
            onClick={() => onChange(values.filter((v) => v !== val))}
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-chrome-400 hover:bg-chrome-800 hover:text-chrome-100"
            aria-label={`Remove ${label} ${val}`}
            title={`Remove the ${label} ${val}`}
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true" className="h-3 w-3"><path d="M18 6L6 18M6 6l12 12" /></svg>
          </button>
        </div>
      ))}
      <div className="flex h-[30px] items-center gap-2 border-b border-chrome-700 focus-within:border-accent-500">
        <button
          type="button"
          onClick={add}
          title={`Add the ${label} you typed (${formatKey("enter")})`}
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-chrome-400 hover:bg-chrome-800 hover:text-chrome-100"
          data-testid={testIds.add}
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true" className="h-3.5 w-3.5"><path d="M12 5v14M5 12h14" /></svg>
        </button>
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              // Enter belongs to this list, not to any surrounding form that
              // would otherwise submit.
              e.preventDefault();
              e.stopPropagation();
              add();
            }
          }}
          placeholder={`Add ${label}`}
          aria-label={`Add ${label}`}
          className="h-full min-w-0 flex-1 bg-transparent font-mono text-xs text-chrome-100 placeholder:font-sans placeholder:text-[13px] placeholder:text-chrome-400 focus:outline-none"
          data-testid={testIds.text}
        />
      </div>
    </div>
  );
}

/**
 * The name / type / inputs / outputs form for one element type, with no chrome
 * of its own. Shared by both type tabs of the Library so the two cannot drift
 * apart; the caller owns the values and the buttons.
 */
export default function TemplateFields({
  values,
  onChange,
  duplicateName,
  nameInputRef,
}: TemplateFieldsProps) {
  const set = (patch: Partial<TemplateValues>) => onChange({ ...values, ...patch });

  return (
    <>
      <FieldLabel htmlFor="template-name">Name</FieldLabel>
      <input
        id="template-name"
        ref={nameInputRef}
        type="text"
        value={values.name}
        onChange={(e) => set({ name: e.target.value })}
        placeholder="e.g. Aero Solver"
        className={`${inspectorField} ${duplicateName ? inspectorFieldBad : inspectorFieldOk}`}
        data-testid="template-name-input"
      />
      {duplicateName && (
        <p className="mt-1 text-xs text-error-400" data-testid="duplicate-name-error">
          A type with name "{values.name.trim()}" already exists
        </p>
      )}

      <FieldLabel htmlFor="template-kind">Kind</FieldLabel>
      <SelectField
        id="template-kind"
        value={values.type}
        onChange={(e) => set({ type: e.target.value })}
        className={`${inspectorField} ${inspectorFieldOk}`}
        data-testid="template-type-select"
      >
        {TEMPLATE_TYPES.map((t) => (
          <option key={t.value} value={t.value}>
            {t.label}
          </option>
        ))}
      </SelectField>

      <FieldLabel count={values.inputs.length}>Inputs</FieldLabel>
      <PortEditor
        label="input"
        values={values.inputs}
        onChange={(inputs) => set({ inputs })}
        testIds={{
          section: "template-inputs-section",
          row: "template-input-row",
          text: "template-input-text",
          add: "template-add-input-btn",
        }}
      />

      <FieldLabel count={values.outputs.length}>Outputs</FieldLabel>
      <PortEditor
        label="output"
        values={values.outputs}
        onChange={(outputs) => set({ outputs })}
        testIds={{
          section: "template-outputs-section",
          row: "template-output-row",
          text: "template-output-text",
          add: "template-add-output-btn",
        }}
      />
    </>
  );
}

/** The long form of a kind, as the select names it; the raw kind if it is not one of ours. */
export function templateTypeLabel(type: string): string {
  return TEMPLATE_TYPES.find((t) => t.value === type)?.label ?? type;
}

/** True when `name` collides with something in `taken`, ignoring `self`. */
export function isDuplicateTemplateName(
  name: string,
  taken: readonly string[],
  self?: string,
): boolean {
  const trimmed = name.trim().toLowerCase();
  if (trimmed === "") return false;
  return taken.some(
    (existing) => existing.toLowerCase() === trimmed && existing.toLowerCase() !== self?.toLowerCase(),
  );
}
