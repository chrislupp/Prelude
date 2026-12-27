/*
    Prelude: An augmented N2 diagram editor for multidisciplinary design
    optimization

    SPDX-License-Identifier: Apache-2.0
    Copyright 2026 Christopher Lupp

    Licensed under the Apache License, Version 2.0 (the "License");
    you may not use this file except in compliance with the License.
    You may obtain a copy of the License at

        http://www.apache.org/licenses/LICENSE-2.0

    Unless required by applicable law or agreed to in writing, software
    distributed under the License is distributed on an "AS IS" BASIS,
    WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
    See the License for the specific language governing permissions and
    limitations under the License.

    Distribution A: This work has been cleared for public release, distribution
    unlimited, case number: AFRL-2026-2487.

    The views expressed are those of the authors and do not reflect the
    official guidance or position of the United States Government, the
    Department of Defense or of the United States Air Force.

    Statement from DoD: The Appearance of external hyperlinks does not
    constitute endorsement by the United States Department of Defense (DoD) of
    the linked websites, of the information, products, or services contained
    therein. The DoD does not exercise any editorial, security, or other
    control over the information you may find at these locations.
*/

import { useState } from "react";
import { ConfigurationEditor } from "./ConfigurationEditor";
import { copyDefinition, definitionFor, versionDefinitionsError, versionOf } from "../utils/templateMetadata";
import { configurationError, emptyConfiguration, hasRules, type Definition } from "../utils/configuration";
import { Required, useFormFeedback } from "./FormFeedback";
import { formatKey } from "../utils/shortcuts";
import SelectField from "./SelectField";
import { FieldLabel, ghostButton, inspectorField, inspectorFieldBad, inspectorFieldOk } from "./LibraryParts";
import { TEMPLATE_TYPES } from "../application/templateValues";
import type { TemplateFormValues } from "../application/templateValues";

// The values and what is asked of them live with the Library's controller, so
// the form and the controller share one definition.
export {
  TEMPLATE_TYPES,
  EMPTY_TEMPLATE_VALUES,
  isDuplicateTemplateName,
  sameTemplateValues,
  templateTypeLabel,
  templateValues,
  templateValuesMetadata,
  trimTemplateValues,
} from "../application/templateValues";

/** The form's values: the type itself, its versions, and where it comes from — all of the latter optional. */
export type TemplateValues = TemplateFormValues;

interface TemplateFieldsProps {
  values: TemplateValues;
  onChange: (values: TemplateValues) => void;
  feedback: ReturnType<typeof useTemplateFeedback>;
  nameInputRef?: React.Ref<HTMLInputElement>;
}

const modeButton = `${ghostButton} h-7 flex-1 aria-pressed:bg-accent-500/15 aria-pressed:text-accent-300 pointer-coarse:h-11`;

const lists = { input: "inputs", output: "outputs", version: "versions", author: "authors" } as const;
type List = keyof typeof lists;

export function useTemplateFeedback(session: unknown, values: TemplateValues, duplicate: boolean, conflict?: string) {
  const [pending, setPending] = useState<{ session: unknown; text: Partial<Record<List, string>> }>({ session, text: {} });
  if (session !== pending.session) setPending({ session, text: {} });
  // Mode belongs to the draft, so a fresh New Type always starts in Simple.
  const requiresAdvanced = values.versions.length > 0 || hasRules(values.configuration);
  const initialView = {
    session, version: "",
    advanced: requiresAdvanced || !!(values.origin || values.authors.length || values.license),
  };
  const [view, setView] = useState(initialView);
  if (view.session !== session) setView(initialView);
  const editVersion = versionOf(values, view.version);
  const active = definitionFor(values, editVersion);
  const errors: Record<string, string | undefined> = {
    "template-name": !values.name.trim() ? "Enter a type name." : duplicate ? "A type with that name already exists. Choose another name." : undefined,
    "template-configuration": versionDefinitionsError(values) ?? configurationError(values) ?? conflict,
    "template-kind": TEMPLATE_TYPES.some(kind => kind.value === values.type) ? undefined : "Select an available kind.",
  };
  for (const key of Object.keys(lists) as List[]) {
    const entries = key === "input" ? active.inputs : key === "output" ? active.outputs : values[lists[key]];
    if ((key === "input" || key === "output") && (entries.some(entry => !entry.trim()) || new Set(entries).size !== entries.length)) {
      errors["template-" + key] = `Remove blank or duplicate ${key} names.`;
      continue;
    }
    const text = pending.text[key]?.trim();
    if (pending.text[key] && !text) errors["template-" + key] = `Enter a nonblank ${key} or clear the field.`;
    if (text) errors["template-" + key] = entries.includes(text)
      ? `This ${key} already exists.`
      : `Press ${formatKey("enter")} or + to add the ${key}, or clear the field.`;
  }
  const feedback = useFormFeedback(session, errors);
  return {
    ...feedback, pending: pending.text, editVersion,
    advanced: requiresAdvanced || view.advanced,
    requiresAdvanced,
    setAdvanced: (advanced: boolean) => setView(prev => ({ ...prev, advanced })),
    selectVersion: (version: string) => setView(prev => ({ ...prev, version })),
    change: (key: List, value: string) => setPending(prev => ({ session, text: { ...prev.text, [key]: value } })),
    hasPending: Object.values(pending.text).some(Boolean),
  };
}

interface PortEditorProps {
  feedback: ReturnType<typeof useTemplateFeedback>;
  label: List;
  values: string[];
  onChange: (values: string[]) => void;
  onRule?: (name: string) => void;
  testIds: { section: string; row: string; text: string; add: string };
  /** Set the names in mono, as code. Off for names that are not code, such as people's. */
  mono?: boolean;
}

/**
 * A list of names as ruled rows, the last of which is where the next one is
 * typed: a type's variables, its versions, its authors. The newest entry goes
 * at the end, which is what makes the last version the latest. A variable or
 * version is code, so it is set in mono (`mono`) and left alone on its line:
 * no pill around it, nothing to tell an input from an output but the label
 * over the list.
 */
function PortEditor({ feedback, label, values, onChange, onRule, testIds, mono = true }: PortEditorProps) {
  const draft = feedback.pending[label] ?? "";
  const id = "template-" + label;
  const setDraft = (value: string) => feedback.change(label, value);

  const add = () => {
    const trimmed = draft.trim();
    if (!trimmed || values.includes(trimmed)) {
      feedback.touch(id);
      document.getElementById(id)?.focus();
      return;
    }
    onChange([...values, trimmed]);
    setDraft("");
  };

  return (
    <div className="border-t border-chrome-700" data-testid={testIds.section}>
      {values.map((val) => (
        <div
          key={val}
          className={`flex h-[30px] items-center gap-2 border-b border-chrome-700 text-chrome-200 ${mono ? "font-mono text-xs" : "text-[13px]"}`}
          data-testid={testIds.row}
        >
          <span data-testid={`${testIds.row}-name`} className="min-w-0 flex-1 truncate">{val}</span>
          {onRule && <button type="button" aria-label={`Add rule for ${label} ${val}`} title={`Set a condition, shape or repeat count for ${val}`}
            className="rounded px-2 py-1 font-sans text-xs text-accent-400 hover:bg-chrome-800"
            onClick={() => onRule(val)}>Add rule</button>}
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
          {...feedback.field(id)}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              // Enter belongs to this list, not to any surrounding form that
              // would otherwise submit.
              e.preventDefault();
              e.stopPropagation();
              add();
            }
          }}
          placeholder={`Add ${label}`}
          aria-label={`Add ${label}`}
          className={`h-full min-w-0 flex-1 bg-transparent text-chrome-100 placeholder:font-sans placeholder:text-[13px] placeholder:text-chrome-400 focus:outline-none ${mono ? "font-mono text-xs" : "text-[13px]"}`}
          data-testid={testIds.text}
        />
      </div>
      {feedback.error(id)}
    </div>
  );
}

/**
 * The name / kind / inputs / outputs / origin / authors / license form for one element type, with no chrome
 * of its own. Shared by both type tabs of the Library so the two cannot drift
 * apart; the caller owns the values and the buttons.
 */
export default function TemplateFields({
  values,
  onChange,
  feedback,
  nameInputRef,
}: TemplateFieldsProps) {
  const set = (patch: Partial<TemplateValues>) => onChange({ ...values, ...patch });
  const { advanced, requiresAdvanced, editVersion, selectVersion } = feedback;
  const active = definitionFor(values, editVersion);
  const latest = values.versions[values.versions.length - 1];
  // Keep partly typed entries with their interface and in reach of validation.
  const canLeaveLists = (...lists: List[]) => {
    const pending = lists.find(list => feedback.pending[list]);
    if (!pending) return true;
    feedback.touch("template-" + pending);
    document.getElementById("template-" + pending)?.focus();
    return false;
  };
  const canLeaveVersion = () => canLeaveLists("input", "output");
  // New versions branch from the visible interface. Keep the default available
  // to consumers that only display a single pair of input/output lists.
  const setVersions = (versions: string[], preferred = values.defaultVersion, edit?: Partial<Definition>) => {
    const defaultVersion = versions.includes(preferred) ? preferred : "";
    const selected = versions.length > values.versions.length ? versions[versions.length - 1]
      : versions.includes(editVersion) ? editVersion : defaultVersion || versions[versions.length - 1] || "";
    if (selected !== editVersion && !canLeaveVersion()) return;
    const versionDefinitions = Object.fromEntries(versions.map(v => {
      const source = values.versions.includes(v) ? definitionFor(values, v) : active;
      const definition = source === values || !values.versions.includes(v) ? copyDefinition(source) : source;
      return [v, v === editVersion && edit ? { ...definition, ...edit } : definition];
    }));
    selectVersion(selected);
    const current = versions.length ? versionDefinitions[defaultVersion || versions[versions.length - 1]] : active;
    set({ versions, defaultVersion, versionDefinitions, inputs: current.inputs, outputs: current.outputs,
      configuration: current.configuration ?? emptyConfiguration() });
  };
  const setDefinition = (patch: Partial<Definition>) => {
    if (editVersion) setVersions(values.versions, values.defaultVersion, patch);
    else set(patch);
  };
  const moveToRules = (side: "input" | "output", name: string) => {
    const key = side === "input" ? "inputs" : "outputs";
    const config = active.configuration ?? emptyConfiguration();
    setDefinition({
      [key]: active[key].filter(v => v !== name),
      configuration: { ...config, variables: [...config.variables, { side, name }] },
    });
    requestAnimationFrame(() => document.getElementById("variable-rules")?.scrollIntoView?.({ block: "nearest" }));
  };

  return (
    <>
      <div role="group" aria-label="Type editor mode" className="flex gap-1 rounded-lg border border-chrome-700 bg-chrome-900 p-1">
        <button
          type="button"
          aria-pressed={!advanced}
          disabled={requiresAdvanced}
          title={requiresAdvanced ? "Versions, options and rules need the advanced editor" : "Show only name, kind, inputs and outputs"}
          onClick={() => { if (canLeaveLists("version", "author")) feedback.setAdvanced(false); }}
          className={modeButton}
        >
          Simple
        </button>
        <button
          type="button"
          aria-pressed={advanced}
          title="Show versions, options, rules, origin, authors and license"
          onClick={() => feedback.setAdvanced(true)}
          className={modeButton}
        >
          Advanced
        </button>
      </div>

      <FieldLabel htmlFor="template-name">Name<Required /></FieldLabel>
      <input
        required {...feedback.field("template-name")}
        ref={nameInputRef}
        type="text"
        value={values.name}
        onChange={(e) => set({ name: e.target.value })}
        placeholder="e.g. Aero Solver"
        className={`${inspectorField} ${feedback.message("template-name") ? inspectorFieldBad : inspectorFieldOk}`}
        data-testid="template-name-input"
      />
      {feedback.error("template-name", "duplicate-name-error")}

      <FieldLabel htmlFor="template-kind">Kind</FieldLabel>
      <SelectField
        {...feedback.field("template-kind")}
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

      {feedback.error("template-kind")}

      {advanced && (
        <>
          <FieldLabel count={values.versions.length}>Versions</FieldLabel>
          <PortEditor
            feedback={feedback}
            label="version"
            values={values.versions}
            onChange={setVersions}
            testIds={{
              section: "template-versions-section",
              row: "template-version-row",
              text: "template-version-text",
              add: "template-add-version-btn",
            }}
          />

          {latest && (
            <>
              <FieldLabel htmlFor="template-default-version">Default version</FieldLabel>
              <SelectField
                id="template-default-version"
                value={values.defaultVersion}
                onChange={(e) => setVersions(values.versions, e.target.value)}
                className={`${inspectorField} ${inspectorFieldOk}`}
                data-testid="template-default-version-select"
              >
                <option value="">Latest ({latest})</option>
                {values.versions.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </SelectField>
              <FieldLabel htmlFor="template-edit-version">Edit version</FieldLabel>
              <SelectField
                id="template-edit-version"
                value={editVersion}
                onChange={e => { if (canLeaveVersion()) selectVersion(e.target.value); }}
                className={`${inspectorField} ${inspectorFieldOk}`}
              >
                {values.versions.map(v => <option key={v}>{v}</option>)}
              </SelectField>
            </>
          )}
        </>
      )}

      <FieldLabel count={active.inputs.length}>Inputs</FieldLabel>
      <PortEditor
        feedback={feedback}
        label="input"
        onRule={advanced ? name => moveToRules("input", name) : undefined}
        values={active.inputs}
        onChange={(inputs) => setDefinition({ inputs })}
        testIds={{
          section: "template-inputs-section",
          row: "template-input-row",
          text: "template-input-text",
          add: "template-add-input-btn",
        }}
      />

      <FieldLabel count={active.outputs.length}>Outputs</FieldLabel>
      <PortEditor
        feedback={feedback}
        label="output"
        onRule={advanced ? name => moveToRules("output", name) : undefined}
        values={active.outputs}
        onChange={(outputs) => setDefinition({ outputs })}
        testIds={{
          section: "template-outputs-section",
          row: "template-output-row",
          text: "template-output-text",
          add: "template-add-output-btn",
        }}
      />

      {advanced && (
        <>
          <ConfigurationEditor key={editVersion} definition={active} change={configuration => setDefinition({configuration})}/>
          <FieldLabel htmlFor="template-origin">Origin</FieldLabel>
          <input
            id="template-origin"
            type="text"
            value={values.origin}
            onChange={(e) => set({ origin: e.target.value })}
            placeholder="e.g. github.com/org/aero-model"
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            className={`${inspectorField} ${inspectorFieldOk} font-mono placeholder:font-sans`}
            data-testid="template-origin-input"
          />

          <FieldLabel count={values.authors.length}>Authors</FieldLabel>
          <PortEditor
            feedback={feedback}
            label="author"
            mono={false}
            values={values.authors}
            onChange={(authors) => set({ authors })}
            testIds={{
              section: "template-authors-section",
              row: "template-author-row",
              text: "template-author-text",
              add: "template-add-author-btn",
            }}
          />

          <FieldLabel htmlFor="template-license">License</FieldLabel>
          <input
            id="template-license"
            type="text"
            value={values.license}
            onChange={(e) => set({ license: e.target.value })}
            placeholder="e.g. Apache-2.0"
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            className={`${inspectorField} ${inspectorFieldOk}`}
            data-testid="template-license-input"
          />
        </>
      )}
    </>
  );
}
