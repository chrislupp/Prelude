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

import { useEffect, useRef } from "react";
import type { N2Template } from "mdo-n2";
import { ELEMENT_TYPES } from "../application/elementDraft";
import type { ElementDraftController, ElementDraftCommand } from "../application/elementDraft";
import { useDraftSnapshot } from "../context/EditorDraftContext";
import { useNativeEditorForm } from "../hooks/useNativeEditorForms";
import { formatKey } from "../utils/shortcuts";
import TemplateMetadataView from "./TemplateMetadataView";
import TemplateSetup from "./TemplateSetup";
import { InstanceOptions } from "./ConfigurationEditor";
import { defaultVersionOf, templateVersions } from "../utils/templateMetadata";
import { FormSummary, Required, useFormFeedback } from "./FormFeedback";
import SelectField from "./SelectField";
import { lastPointerIsTouch } from "../utils/inputKind";

/** What a page records about the element it opened. */
export interface ElementValues {
  name: string;
  id: string;
  type: string;
  inputs?: string[];
  outputs?: string[];
  templateId?: string;
  parentId?: string | null;
  /** The version of its type the element chose; "" or absent follows the type's default. */
  version?: string;
}

interface AddElementModalProps {
  /**
   * The element draft this inspector presents. The same controller drives the
   * native element form on a phone, so both edit through one authority; while
   * the native one is showing, this renders nothing.
   */
  controller: ElementDraftController;
  onClose: () => void;
  /** Told the element's id once an add or an edit has been applied. */
  onCommitted?: (id: string) => void;
  /** Used to find the type a linked element points at: its versions and provenance. */
  templates?: N2Template[];
  /**
   * Told whether the fields differ from what the panel opened with, so the
   * editor can ask before another element's click replaces unsaved edits.
   */
  onDirtyChange?: (dirty: boolean) => void;
}

/**
 * The element inspector: adds an element, or edits the one clicked on the
 * canvas. It is docked to the right edge rather than centered over the
 * diagram, because the element being edited — its row, its column, its
 * couplings — is the thing worth looking at while editing it, and a centered
 * dialog covered it. Nothing behind it is blocked: clicking another element
 * moves the inspector to it.
 */
export default function AddElementModal({ controller, onClose, onCommitted, templates = [], onDirtyChange }: AddElementModalProps) {
  const state = useDraftSnapshot(controller);
  const nativeActive = useNativeEditorForm("element", state, onClose, onCommitted);
  const { open, mode, inputText, outputText, memberToAdd, supportsIO, canCommit: canSubmit } = state;
  const values = state.values;
  // The version of its type a linked element uses; "" follows the type's default.
  const { name, id, type, inputs, outputs, version } = values;
  // A linked element's type owns its I/O, so the fields are read-only until it
  // is unlinked. Configurable types also use this inspector during placement.
  const isLinked = state.linkedType !== null;
  const isTemplateActive = isLinked;
  const isEdit = mode === "edit";
  const setup = !isEdit && isLinked ? state.configuration : undefined;
  const trimmedId = id.trim();
  const stale = state.fieldErrors.document ?? state.fieldErrors.parentId;
  const portError = (side: "input" | "output", ports: string[], text: string) => {
    if (!supportsIO || isLinked || !text) return;
    const name = text.trim();
    if (!name) return `Enter an ${side} name or clear the field.`;
    if (ports.includes(name)) return `${side === "input" ? "Input" : "Output"} “${name}” already exists.`;
  };
  const inputError = portError("input", inputs, inputText);
  const outputError = portError("output", outputs, outputText);
  const feedback = useFormFeedback(state.draftId, {
    "element-type-select": state.fieldErrors.type,
    "element-name-input": state.fieldErrors.name,
    "element-id-input": !state.fieldErrors.id ? undefined : trimmedId
      ? `An element with ID "${trimmedId}" already exists. Choose another ID.`
      : "Enter a unique ID, for example aero.",
    "element-options": state.configuration?.error,
    "input-text": inputError,
    "output-text": outputError,
  });
  const panelRef = useRef<HTMLDivElement>(null);
  const send = (command: ElementDraftCommand) => controller.dispatch(controller.intent(command));
  const close = () => { send({ kind: "cancel" }); onClose(); };
  const handleTypeChange = (value: string) => send({ kind: "setKind", value: value as typeof ELEMENT_TYPES[number]["value"] });
  const handleUnlink = () => send({ kind: "unlink" });
  const handleAddInput = () => {
    if (inputError || !inputText) {
      feedback.touch("input-text");
      document.getElementById("input-text")?.focus();
      return;
    }
    send({ kind: "addPort", side: "input", name: inputText });
  };
  const handleAddOutput = () => {
    if (outputError || !outputText) {
      feedback.touch("output-text");
      document.getElementById("output-text")?.focus();
      return;
    }
    send({ kind: "addPort", side: "output", name: outputText });
  };
  const handleRemoveInput = (name: string) => send({ kind: "removePort", side: "input", name });
  const handleRemoveOutput = (name: string) => send({ kind: "removePort", side: "output", name });
  const setInputText = (value: string) => send({ kind: "setInputText", value });
  const setOutputText = (value: string) => send({ kind: "setOutputText", value });
  const setMemberToAdd = (value: string) => send({ kind: "setMemberToAdd", value });
  const setOption = (name: string, value: string) => send({ kind: "setOption", name, value });
  const setVersion = (value: string) => send({ kind: "setVersion", value });
  const memberEditing = state.isContainer ? {
    members: state.members, addable: state.addableMembers,
    onAdd: (memberId: string) => send({ kind: "moveMember", memberId, intoContainer: true }),
    onRemove: (memberId: string) => send({ kind: "moveMember", memberId, intoContainer: false }),
  } : null;

  // Only a custom element needs the keyboard immediately on touch. A
  // template already has a name and may be placed with all its defaults.
  useEffect(() => {
    if (!open || nativeActive || ((isEdit || setup) && lastPointerIsTouch())) return;
    const frame = requestAnimationFrame(() => {
      // A fast click or Tab into a different field already chose a target.
      const panel = panelRef.current;
      if (!panel || panel.contains(document.activeElement)) return;
      panel.querySelector<HTMLElement>(setup ? "select, input, [data-submit-element]" : "#element-name-input")?.focus();
    });
    return () => cancelAnimationFrame(frame);
    // Only a newly opened draft decides; edits to it must not move the caret
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, nativeActive, state.draftId]);

  const dirty = !nativeActive && controller.hasChanges();
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  // Escape closes the panel wherever focus is — it no longer traps focus, so
  // a key pressed on the canvas has to reach it too. Inside a field the
  // panel's own handler gets it first.
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    if (!open || nativeActive) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      closeRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, nativeActive]);

  // Moving focus to a button can dismiss the iPad keyboard and move the
  // footer before the click lands. Leave activation on click so a cancelled
  // press never adds an element.
  const keepFieldFocus = (event: React.PointerEvent<HTMLButtonElement>) => {
    const field = document.activeElement;
    if (event.button === 0 && field instanceof HTMLInputElement &&
        event.currentTarget.closest('[role="dialog"]')?.contains(field)) event.preventDefault();
  };
  const handleSubmit = () => {
    if (state.fieldErrors.document || !feedback.validate() || !canSubmit) return;
    const result = send({ kind: "commit" });
    if (result.status === "applied") { onCommitted?.(id.trim()); onClose(); }
  };
  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Tab" && !e.altKey && !e.ctrlKey && !e.metaKey && !e.defaultPrevented && !e.nativeEvent.isComposing) {
      // Keep the fields and Add/Save together regardless of how many chips
      // there are. Leave Close first and Cancel last in both orders so Tab
      // can still enter and leave this non-modal panel normally.
      const stops = [
        ...e.currentTarget.querySelectorAll<HTMLElement>(":is(input, select, button[data-field-order]):enabled"),
        ...e.currentTarget.querySelectorAll<HTMLElement>('section[tabindex="0"]'),
        ...e.currentTarget.querySelectorAll<HTMLElement>("button:not([data-field-order]):enabled"),
      ];
      const index = stops.indexOf(e.target as HTMLElement);
      const next = stops[index + (e.shiftKey ? -1 : 1)];
      if (index >= 0 && next) {
        e.preventDefault();
        next.focus();
      }
    } else if (e.key === "Escape") {
      // Handled here; the document listener sees it as already handled.
      e.preventDefault();
      close();
    } else if (e.key === "Enter" && e.target instanceof HTMLInputElement && !e.nativeEvent.isComposing) {
      e.preventDefault();
      handleSubmit();
    }
  };

  if (!open || nativeActive) return null;

  // The type a linked element points at, for its name, versions and provenance
  const linkedTemplate = state.linkedType
    ? templates.find((t) => t.id === state.linkedType!.id && t.name === state.linkedType!.name)
    : undefined;
  const linkedTemplateName = state.linkedType?.name ?? null;
  const linkedVersions = linkedTemplate ? templateVersions(linkedTemplate) : [];
  const versionField = linkedTemplate && (linkedVersions.length > 0 || isEdit) && (
    <>
      <label htmlFor="element-version" className="mb-1.5 block label-section text-chrome-400">Version</label>
      {linkedVersions.length > 0 ? (
        <SelectField
          id="element-version"
          wrapperClassName="mb-4"
          value={linkedVersions.includes(version) ? version : ""}
          onChange={(e) => setVersion(e.target.value)}
          className="rounded-md border border-chrome-500 bg-chrome-950 px-3 py-2 font-mono text-sm text-chrome-100 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500"
          data-testid="element-version-select"
        >
          <option value="">Type default ({defaultVersionOf(linkedTemplate)})</option>
          {linkedVersions.map((v) => <option key={v} value={v}>{v}</option>)}
        </SelectField>
      ) : (
        <p className="mb-4 text-sm text-chrome-400" data-testid="element-version-unspecified">Unspecified</p>
      )}
    </>
  );

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-modal="false"
      aria-labelledby="element-inspector-title"
      onKeyDown={handleKeyDown}
      data-testid="element-inspector"
      className="safe-t safe-b safe-r fixed right-0 top-0 z-40 flex"
      // Stands on the on-screen keyboard rather than under it, so the footer's
      // Save is still there while a field is being typed in.
      style={{ bottom: "var(--keyboard-inset, 0px)" }}
    >
      <div className="m-4 flex w-80 flex-col overflow-hidden rounded-xl bg-chrome-900 shadow-float">
        <div className="flex shrink-0 items-center justify-between border-b border-chrome-700 px-5 py-3">
          <h2 id="element-inspector-title" className="title-display min-w-0 break-words text-sm text-chrome-100">
            {setup ? `Add ${linkedTemplateName}` : isEdit ? "Edit Element" : "Add Custom Element"}
          </h2>
          <button
            data-field-order
            onClick={close}
            aria-label="Close"
            title={`${isEdit ? "Close without saving" : "Close without adding"} (${formatKey("escape")})`}
            className="rounded-md p-1 text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100"
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
        {setup ? (
          <TemplateSetup key={state.draftId} config={setup} inputs={inputs} outputs={outputs} setOption={setOption}>
            {versionField}
          </TemplateSetup>
        ) : (
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">

        {/* Linked template banner (edit mode) */}
        {isEdit && isLinked && linkedTemplateName && (
          <div className="mb-3 flex items-center justify-between rounded-md bg-accent-500/15 px-3 py-2" data-testid="linked-template-banner">
            <span className="text-sm text-accent-300">
              Linked to <strong>{linkedTemplateName}</strong>
            </span>
            <button
              data-field-order
              onClick={handleUnlink}
              title={`Detach from ${linkedTemplateName} to edit its variables`}
              className="rounded px-2 py-1 text-xs text-accent-300 hover:bg-accent-500/20"
              data-testid="unlink-btn"
            >
              Unlink
            </button>
          </div>
        )}

        {/* A linked element takes its type from the type it points at. */}
        <label htmlFor="element-type-select" className="mb-1.5 block label-section text-chrome-400">Type</label>
        <SelectField
          wrapperClassName="mb-3"
          value={type}
          onChange={(e) => handleTypeChange(e.target.value)}
          disabled={isLinked}
          className={`rounded-md border border-chrome-500 bg-chrome-950 px-3 py-2 text-sm text-chrome-100 placeholder:text-chrome-400 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500 ${isLinked ? "opacity-60" : ""}`}
          {...feedback.field("element-type-select")} data-testid="element-type-select"
        >
          {ELEMENT_TYPES.filter(t => state.legalKinds.includes(t.value)).map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </SelectField>

        {feedback.error("element-type-select")}
        <label htmlFor="element-name-input" className="mb-1.5 block label-section text-chrome-400">Name<Required /></label>
        <input
          type="text"
          value={name}
          onChange={(e) => send({ kind: "setName", value: e.target.value })}
          placeholder="e.g. Aerodynamics"
          className="w-full rounded-md border border-chrome-500 bg-chrome-950 px-3 py-2 text-sm text-chrome-100 placeholder:text-chrome-400 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500"
          required {...feedback.field("element-name-input")} data-testid="element-name-input"
        />

        {feedback.error("element-name-input")}
        <label htmlFor="element-id-input" className="mt-3 mb-1.5 block label-section text-chrome-400">ID<Required /></label>
        <input
          type="text"
          value={id}
          onChange={(e) => send({ kind: "setId", value: e.target.value })}
          placeholder="e.g. aero"
          className="w-full rounded-md border border-chrome-500 bg-chrome-950 px-3 py-2 font-mono text-sm text-chrome-100 placeholder:text-chrome-400 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500"
          required {...feedback.field("element-id-input", !isEdit ? "id-hint" : undefined)} data-testid="element-id-input"
        />
        {feedback.error("element-id-input", trimmedId ? "duplicate-id-error" : undefined)}
        {!isEdit && <p id="id-hint" className="sr-only">ID is suggested from the name. You can edit it.</p>}
        <div className="h-4" />

        {versionField}

        {/* Where the element comes from is a fact about its type, so it is
            shown here but edited only with the type, in the Library. */}
        {state.configuration && <InstanceOptions config={state.configuration} set={setOption}/>}
        {linkedTemplate && <TemplateMetadataView template={linkedTemplate} testIdPrefix="element" />}

        {memberEditing && (
          <>
            <label className="mb-1.5 block label-section text-chrome-400">Members</label>
            <div className="mb-3" data-testid="members-section">
              {memberEditing.members.length > 0 ? (
                <div className="mb-1 flex flex-wrap gap-1">
                  {memberEditing.members.map((m) => (
                    <span
                      key={m.id}
                      className="inline-flex items-center gap-1 rounded-full bg-chrome-800 px-2 py-0.5 text-xs text-chrome-200"
                      data-testid="member-chip"
                    >
                      {m.name}
                      <button
                        type="button"
                        onClick={() => memberEditing.onRemove(m.id)}
                        className="text-chrome-300 hover:text-chrome-100"
                        aria-label={`Remove member ${m.name}`}
                        title={`Remove ${m.name} from this ${type} immediately`}
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true" className="h-3 w-3"><path d="M18 6L6 18M6 6l12 12" /></svg>
                      </button>
                    </span>
                  ))}
                </div>
              ) : (
                <p className="mb-1 text-xs text-chrome-400">No members</p>
              )}
              {memberEditing.addable.length > 0 && (
                <div className="flex gap-1">
                  <SelectField
                    compact
                    wrapperClassName="flex-1"
                    value={memberToAdd}
                    onChange={(e) => setMemberToAdd(e.target.value)}
                    className="rounded-md border border-chrome-500 bg-chrome-950 px-2 py-1 text-sm text-chrome-100 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500"
                    aria-label="Member to add" data-testid="member-add-select"
                  >
                    <option value="">Add element…</option>
                    {memberEditing.addable.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </SelectField>
                  <button
                    type="button"
                    onClick={() => {
                      if (memberToAdd) {
                        memberEditing.onAdd(memberToAdd);
                        setMemberToAdd("");
                      }
                    }}
                    disabled={!memberToAdd}
                    title={memberToAdd ? `Add the chosen element to this ${type} immediately` : "Choose an element to add first"}
                    className="flex w-9 shrink-0 items-center justify-center rounded-md bg-chrome-800 text-chrome-200 hover:bg-chrome-700 disabled:cursor-not-allowed disabled:opacity-40"
                    data-testid="member-add-btn"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true" className="h-4 w-4"><path d="M12 5v14M5 12h14" /></svg>
                  </button>
                </div>
              )}
            </div>
          </>
        )}

        {supportsIO && (
          <>
            {!isLinked && <p id="port-hint" className="sr-only">
              Press {formatKey("enter")} or + after each variable. {isEdit ? "Save" : "Add"} includes the last one you type.
            </p>}
            <label htmlFor="input-text" className="mb-1.5 block label-section text-chrome-400">Inputs</label>
            {isTemplateActive ? (
              <div className="mb-3" data-testid="inputs-section">
                {inputs.length > 0 ? (
                  <div className="flex flex-wrap gap-1">
                    {inputs.map((val) => (
                      <span
                        key={val}
                        className="rounded-full bg-chrome-800 px-2 py-0.5 font-mono text-xs text-chrome-200"
                        data-testid="input-chip"
                      >
                        {val}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-chrome-400">None</p>
                )}
              </div>
            ) : (
              <div className="mb-3" data-testid="inputs-section">
                <div className="flex gap-1">
                  <input
                    type="text"
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        e.stopPropagation();
                        handleAddInput();
                      }
                    }}
                    placeholder="Add input..."
                    className="flex-1 rounded-md border border-chrome-500 bg-chrome-950 px-2 py-1 text-sm text-chrome-100 placeholder:text-chrome-400 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500"
                    {...feedback.field("input-text", "port-hint")} data-testid="input-text"
                  />
                  <button
                    type="button"
                    onPointerDown={keepFieldFocus}
                    onClick={handleAddInput}
                    title={`Add the typed input (${formatKey("enter")})`}
                    className="flex w-9 shrink-0 items-center justify-center rounded-md bg-chrome-800 text-chrome-200 hover:bg-chrome-700"
                    aria-label="Add input"
                    data-testid="add-input-btn"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true" className="h-4 w-4"><path d="M12 5v14M5 12h14" /></svg>
                  </button>
                </div>
                {feedback.error("input-text")}
                {inputs.length > 0 && (
                  <div className="mt-1 flex flex-wrap gap-1">
                    {inputs.map((val) => (
                      <span
                        key={val}
                        className="inline-flex items-center gap-1 rounded-full bg-chrome-800 px-2 py-0.5 font-mono text-xs text-chrome-200"
                        data-testid="input-chip"
                      >
                        {val}
                        <button
                          type="button"
                          onClick={() => handleRemoveInput(val)}
                          className="text-chrome-300 hover:text-chrome-100"
                          aria-label={`Remove input ${val}`}
                          title={`Remove input ${val}`}
                        >
                          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true" className="h-3 w-3"><path d="M18 6L6 18M6 6l12 12" /></svg>
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            <label htmlFor="output-text" className="mb-1.5 block label-section text-chrome-400">Outputs</label>
            {isTemplateActive ? (
              <div className="mb-4" data-testid="outputs-section">
                {outputs.length > 0 ? (
                  <div className="flex flex-wrap gap-1">
                    {outputs.map((val) => (
                      <span
                        key={val}
                        className="rounded-full bg-accent-500/15 px-2 py-0.5 font-mono text-xs text-accent-300"
                        data-testid="output-chip"
                      >
                        {val}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-chrome-400">None</p>
                )}
              </div>
            ) : (
              <div className="mb-4" data-testid="outputs-section">
                <div className="flex gap-1">
                  <input
                    type="text"
                    value={outputText}
                    onChange={(e) => setOutputText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        e.stopPropagation();
                        handleAddOutput();
                      }
                    }}
                    placeholder="Add output..."
                    className="flex-1 rounded-md border border-chrome-500 bg-chrome-950 px-2 py-1 text-sm text-chrome-100 placeholder:text-chrome-400 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500"
                    {...feedback.field("output-text", "port-hint")} data-testid="output-text"
                  />
                  <button
                    type="button"
                    onPointerDown={keepFieldFocus}
                    onClick={handleAddOutput}
                    title={`Add the typed output (${formatKey("enter")})`}
                    className="flex w-9 shrink-0 items-center justify-center rounded-md bg-accent-500/15 text-accent-300 hover:bg-accent-500/25"
                    aria-label="Add output"
                    data-testid="add-output-btn"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true" className="h-4 w-4"><path d="M12 5v14M5 12h14" /></svg>
                  </button>
                </div>
                {feedback.error("output-text")}
                {outputs.length > 0 && (
                  <div className="mt-1 flex flex-wrap gap-1">
                    {outputs.map((val) => (
                      <span
                        key={val}
                        className="inline-flex items-center gap-1 rounded-full bg-accent-500/15 px-2 py-0.5 font-mono text-xs text-accent-300"
                        data-testid="output-chip"
                      >
                        {val}
                        <button
                          type="button"
                          onClick={() => handleRemoveOutput(val)}
                          className="text-accent-400 hover:text-accent-300"
                          aria-label={`Remove output ${val}`}
                          title={`Remove output ${val}`}
                        >
                          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true" className="h-3 w-3"><path d="M18 6L6 18M6 6l12 12" /></svg>
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}

        </div>
        )}
        <div className="shrink-0 border-t border-chrome-700 px-5 py-3">
          {stale ? (
            <p role="alert" className="text-xs text-error-400" data-testid="element-stale">{stale}</p>
          ) : <FormSummary message={feedback.summary} />}
          <div className={`touch-roomy flex justify-end gap-2 ${stale || feedback.summary ? "mt-2" : ""}`}>
            <button
              data-field-order
              onPointerDown={keepFieldFocus}
              data-submit-element
              onClick={handleSubmit}
              disabled={!!stale}
              title={stale || `${isEdit ? "Save the changes to this element" : "Add this element to the diagram"} (${formatKey("enter")})`}
              className="order-last rounded-md bg-accent-solid px-4 py-2 text-sm font-medium text-accent-ink hover:bg-accent-solid-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isEdit ? "Save" : "Add"}
            </button>
            <button
              onPointerDown={keepFieldFocus}
              onClick={close}
              title={`${isEdit ? "Close without saving" : "Close without adding"} (${formatKey("escape")})`}
              className="rounded-md px-4 py-2 text-sm text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100"
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
