// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useState } from "react";
import { formatKey } from "../utils/shortcuts";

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
  testIds: { section: string; chip: string; text: string; add: string };
  tone: { chip: string; remove: string; focus: string; button: string };
}

function PortEditor({ label, values, onChange, testIds, tone }: PortEditorProps) {
  const [draft, setDraft] = useState("");

  const add = () => {
    const trimmed = draft.trim();
    if (!trimmed || values.includes(trimmed)) return;
    onChange([...values, trimmed]);
    setDraft("");
  };

  return (
    <div className="mb-3" data-testid={testIds.section}>
      {values.length > 0 && (
        <div className="mb-1 flex flex-wrap gap-1">
          {values.map((val) => (
            <span
              key={val}
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-xs ${tone.chip}`}
              data-testid={testIds.chip}
            >
              {val}
              <button
                type="button"
                onClick={() => onChange(values.filter((v) => v !== val))}
                className={tone.remove}
                aria-label={`Remove ${label} ${val}`}
                title={`Remove the ${label} ${val}`}
              >
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true" className="h-3 w-3"><path d="M18 6L6 18M6 6l12 12" /></svg>
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="flex gap-1">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              // Enter belongs to the chip editor here, not to any surrounding
              // form that would otherwise submit.
              e.preventDefault();
              e.stopPropagation();
              add();
            }
          }}
          placeholder={`Add ${label}...`}
          className={`flex-1 rounded-md border border-chrome-500 bg-chrome-950 px-2 py-1 text-sm text-chrome-100 placeholder:text-chrome-400 focus:outline-none focus:ring-1 ${tone.focus}`}
          data-testid={testIds.text}
        />
        <button
          type="button"
          onClick={add}
          title={`Add the ${label} you typed (${formatKey("enter")})`}
          className={`flex w-9 shrink-0 items-center justify-center rounded-md ${tone.button}`}
          data-testid={testIds.add}
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true" className="h-4 w-4"><path d="M12 5v14M5 12h14" /></svg>
        </button>
      </div>
    </div>
  );
}

/**
 * The name / type / inputs / outputs form for one element type, with no chrome
 * of its own. Shared by the add-and-edit modal and the library's edit pane so
 * the two cannot drift apart; the caller owns the values and the buttons.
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
      <label className="mb-1.5 block label-section text-chrome-400">Name</label>
      <input
        ref={nameInputRef}
        type="text"
        value={values.name}
        onChange={(e) => set({ name: e.target.value })}
        placeholder="e.g. Aero Solver"
        className={`w-full rounded-md border bg-chrome-950 px-3 py-2 text-sm text-chrome-100 placeholder:text-chrome-400 focus:outline-none focus:ring-1 ${
          duplicateName
            ? "mb-1 border-error-500/70 focus:border-error-500 focus:ring-error-500"
            : "mb-3 border-chrome-500 focus:border-accent-500 focus:ring-accent-500"
        }`}
        data-testid="template-name-input"
      />
      {duplicateName && (
        <p className="mb-3 text-xs text-error-400" data-testid="duplicate-name-error">
          A type with name "{values.name.trim()}" already exists
        </p>
      )}

      <label className="mb-1.5 block label-section text-chrome-400">Type</label>
      <select
        value={values.type}
        onChange={(e) => set({ type: e.target.value })}
        className="mb-3 w-full rounded-md border border-chrome-500 bg-chrome-950 px-3 py-2 text-sm text-chrome-100 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500"
        data-testid="template-type-select"
      >
        {TEMPLATE_TYPES.map((t) => (
          <option key={t.value} value={t.value}>
            {t.label}
          </option>
        ))}
      </select>

      <label className="mb-1.5 block label-section text-chrome-400">Inputs</label>
      <PortEditor
        label="input"
        values={values.inputs}
        onChange={(inputs) => set({ inputs })}
        testIds={{
          section: "template-inputs-section",
          chip: "template-input-chip",
          text: "template-input-text",
          add: "template-add-input-btn",
        }}
        tone={{
          chip: "bg-chrome-800 text-chrome-200",
          remove: "text-chrome-300 hover:text-chrome-100",
          focus: "focus:border-accent-500 focus:ring-accent-500",
          button: "bg-chrome-800 text-chrome-200 hover:bg-chrome-700",
        }}
      />

      <label className="mb-1.5 block label-section text-chrome-400">Outputs</label>
      <PortEditor
        label="output"
        values={values.outputs}
        onChange={(outputs) => set({ outputs })}
        testIds={{
          section: "template-outputs-section",
          chip: "template-output-chip",
          text: "template-output-text",
          add: "template-add-output-btn",
        }}
        tone={{
          chip: "bg-accent-500/15 text-accent-300",
          remove: "text-accent-400 hover:text-accent-300",
          focus: "focus:border-accent-500 focus:ring-accent-500",
          button: "bg-accent-500/15 text-accent-300 hover:bg-accent-500/25",
        }}
      />
    </>
  );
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
