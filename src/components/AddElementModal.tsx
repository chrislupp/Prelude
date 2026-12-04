// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useState, useEffect, useRef } from "react";
import type { N2Template } from "mdo-n2";
import { slugify } from "../utils/elementNaming";
import { formatKey } from "../utils/shortcuts";
import TemplateMetadataView from "./TemplateMetadataView";
import { defaultVersionOf, templateMetadata } from "../utils/templateMetadata";
import SelectField from "./SelectField";
import { lastPointerIsTouch } from "../utils/inputKind";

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

function snapshotOf(v: { name: string; id: string; type: string; inputs: string[]; outputs: string[]; parentId: string; version: string }): string {
  return JSON.stringify([v.name, v.id, v.type, v.inputs, v.outputs, v.parentId, v.version]);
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
  templateId?: string;
  parentId?: string | null;
  /** The version of its type the element chose; "" or absent follows the type's default. */
  version?: string;
}

interface AddElementModalProps {
  open: boolean;
  onClose: () => void;
  /** In edit mode `version` follows, "" meaning the type's default. */
  onSubmit: (name: string, id: string, type: string, inputs: string[], outputs: string[], templateId?: string, parentId?: string | null, version?: string) => void;
  mode?: "add" | "edit";
  initialValues?: ElementValues;
  existingIds?: string[];
  /** Edit mode only: used to name the type a linked element points at. */
  templates?: N2Template[];
  onUnlink?: (elementId: string) => void;
  /** Group/partition elements this element may be placed inside (excluding itself and its subtree). */
  containers?: { id: string; name: string }[];
  /** Pre-selected parent in add mode (e.g. when adding via a gap button inside a container). */
  defaultParentId?: string;
  /** Live member management for containers (edit mode); changes apply immediately. */
  memberEditing?: {
    members: { id: string; name: string }[];
    addable: { id: string; name: string }[];
    onAdd: (elementId: string) => void;
    onRemove: (elementId: string) => void;
  };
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
export default function AddElementModal({ open, onClose, onSubmit, mode = "add", initialValues, existingIds = [], templates = [], onUnlink, containers = [], defaultParentId, memberEditing, onDirtyChange }: AddElementModalProps) {
  const [name, setName] = useState("");
  const [id, setId] = useState("");
  const [type, setType] = useState<string>("explicit");
  const [idManuallyEdited, setIdManuallyEdited] = useState(false);
  const [inputs, setInputs] = useState<string[]>([]);
  const [outputs, setOutputs] = useState<string[]>([]);
  const [inputText, setInputText] = useState("");
  const [outputText, setOutputText] = useState("");
  const [isLinked, setIsLinked] = useState(false);
  const [parentId, setParentId] = useState<string>("");
  const [version, setVersion] = useState("");
  const [memberToAdd, setMemberToAdd] = useState("");
  const nameInputRef = useRef<HTMLInputElement>(null);
  // What the fields held when the panel opened, for the dirty check. Set by
  // the reset below from the same values it writes, so it can never capture
  // the previous element's fields mid-switch.
  const baseline = useRef("");

  const supportsIO = IO_SUPPORTED_TYPES.has(type);

  // A linked element's type owns its I/O, so the fields are read-only until it
  // is unlinked. Adding never lands here: a type is chosen from the add menu,
  // which places the element outright.
  const isTemplateActive = isLinked;

  // Reset state when modal opens
  useEffect(() => {
    if (open) {
      if (mode === "edit" && initialValues) {
        const start = {
          name: initialValues.name,
          id: initialValues.id,
          type: initialValues.type,
          inputs: initialValues.inputs ? [...initialValues.inputs] : [],
          outputs: initialValues.outputs ? [...initialValues.outputs] : [],
          parentId: initialValues.parentId ?? "",
          version: initialValues.version ?? "",
        };
        setName(start.name);
        setId(start.id);
        setType(start.type);
        setIdManuallyEdited(true);
        setInputs(start.inputs);
        setOutputs(start.outputs);
        setIsLinked(!!initialValues.templateId);
        setParentId(start.parentId);
        setVersion(start.version);
        baseline.current = snapshotOf(start);
      } else {
        setName("");
        setId("");
        setType("explicit");
        setIdManuallyEdited(false);
        setInputs([]);
        setOutputs([]);
        setIsLinked(false);
        setParentId(defaultParentId ?? "");
        setVersion("");
        baseline.current = snapshotOf({ name: "", id: "", type: "explicit", inputs: [], outputs: [], parentId: defaultParentId ?? "", version: "" });
      }
      setInputText("");
      setOutputText("");
      setMemberToAdd("");
      // An element opened by a tap is as likely being looked at as renamed,
      // and focusing its name raises the on-screen keyboard over the diagram.
      // A new element has to be named, and a keyboard or mouse wants the
      // caret ready either way.
      if (mode !== "edit" || !lastPointerIsTouch()) requestAnimationFrame(() => nameInputRef.current?.focus());
    }
  }, [open, mode, initialValues, defaultParentId]);

  const snapshot = snapshotOf({ name, id, type, inputs, outputs, parentId, version });
  const dirty = open && baseline.current !== "" && snapshot !== baseline.current;
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  // Escape closes the panel wherever focus is — it no longer traps focus, so
  // a key pressed on the canvas has to reach it too. Inside a field the
  // panel's own handler gets it first.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const handleTypeChange = (newType: string) => {
    setType(newType);
  };

  const handleUnlink = () => {
    if (initialValues?.id && onUnlink) {
      onUnlink(initialValues.id);
      setIsLinked(false);
    }
  };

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

  // An edit keeps the element on its type unless the user unlinked it.
  const submitTemplateId = isEdit && isLinked ? initialValues?.templateId : undefined;

  const handleSubmit = () => {
    if (canSubmit) {
      const args = [name.trim(), id.trim(), type, supportsIO ? inputs : [], supportsIO ? outputs : [], submitTemplateId, parentId || null] as const;
      // An unlinked element has no type, so no version of one.
      if (isEdit) onSubmit(...args, isLinked ? version : "");
      else onSubmit(...args);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      // Handled here; the document listener sees it as already handled.
      e.preventDefault();
      onClose();
    } else if (e.key === "Enter" && canSubmit) {
      handleSubmit();
    }
  };

  // Find the linked template for display
  const linkedTemplate = isLinked && initialValues?.templateId
    ? templates.find((t) => t.id === initialValues.templateId)
    : undefined;
  const linkedTemplateName = linkedTemplate?.name ?? null;
  const linkedVersions = linkedTemplate ? templateMetadata(linkedTemplate).versions : [];

  return (
    <aside
      role="dialog"
      aria-modal="false"
      aria-label={isEdit ? "Edit element" : "Add element"}
      onKeyDown={handleKeyDown}
      data-testid="element-inspector"
      className="safe-t safe-b safe-r fixed right-0 top-0 z-40 flex"
      // Stands on the on-screen keyboard rather than under it, so the footer's
      // Save is still there while a field is being typed in.
      style={{ bottom: "var(--keyboard-inset, 0px)" }}
    >
      <div className="m-4 flex w-80 flex-col overflow-hidden rounded-xl bg-chrome-900 shadow-float">
        <div className="flex shrink-0 items-center justify-between border-b border-chrome-700 px-5 py-3">
          <h2 className="title-display text-sm text-chrome-100">{isEdit ? "Edit Element" : "Add Element"}</h2>
          <button
            onClick={onClose}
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
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">

        {/* Linked template banner (edit mode) */}
        {isEdit && isLinked && linkedTemplateName && (
          <div className="mb-3 flex items-center justify-between rounded-md bg-accent-500/15 px-3 py-2" data-testid="linked-template-banner">
            <span className="text-sm text-accent-300">
              Linked to <strong>{linkedTemplateName}</strong>
            </span>
            <button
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
        <label className="mb-1.5 block label-section text-chrome-400">Type</label>
        <SelectField
          wrapperClassName="mb-3"
          value={type}
          onChange={(e) => handleTypeChange(e.target.value)}
          disabled={isLinked}
          className={`rounded-md border border-chrome-500 bg-chrome-950 px-3 py-2 text-sm text-chrome-100 placeholder:text-chrome-400 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500 ${isLinked ? "opacity-60" : ""}`}
          data-testid="element-type-select"
        >
          {(memberEditing && memberEditing.members.length > 0
            ? ELEMENT_TYPES.filter((t) => t.value === "group" || t.value === "partition")
            : ELEMENT_TYPES
          ).map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </SelectField>

        <label className="mb-1.5 block label-section text-chrome-400">Name</label>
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
          className="mb-3 w-full rounded-md border border-chrome-500 bg-chrome-950 px-3 py-2 text-sm text-chrome-100 placeholder:text-chrome-400 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500"
          data-testid="element-name-input"
        />

        <label className="mb-1.5 block label-section text-chrome-400">ID</label>
        <input
          type="text"
          value={id}
          onChange={(e) => {
            setId(e.target.value);
            setIdManuallyEdited(true);
          }}
          placeholder="e.g. aero"
          className={`w-full rounded-md border bg-chrome-950 px-3 py-2 font-mono text-sm text-chrome-100 placeholder:text-chrome-400 focus:outline-none focus:ring-1 ${isDuplicateId ? "border-error-500/70 focus:border-error-500 focus:ring-error-500" : "border-chrome-500 focus:border-accent-500 focus:ring-accent-500"} ${isDuplicateId ? "mb-1" : "mb-4"}`}
          data-testid="element-id-input"
        />
        {isDuplicateId && (
          <p className="mb-3 text-xs text-error-400" data-testid="duplicate-id-error">
            An element with ID "{trimmedId}" already exists
          </p>
        )}

        {linkedTemplate && (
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
                {linkedVersions.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </SelectField>
            ) : (
              // The type lists no versions, so there is nothing to choose.
              <p className="mb-4 text-sm text-chrome-400" data-testid="element-version-unspecified">
                Unspecified
              </p>
            )}
          </>
        )}

        {/* Where the element comes from is a fact about its type, so it is
            shown here but edited only with the type, in the Library. */}
        {linkedTemplate && <TemplateMetadataView template={linkedTemplate} testIdPrefix="element" />}

        {containers.length > 0 && (
          <>
            <label className="mb-1.5 block label-section text-chrome-400">Place inside</label>
            <SelectField
              wrapperClassName="mb-3"
              value={parentId}
              onChange={(e) => setParentId(e.target.value)}
              className="rounded-md border border-chrome-500 bg-chrome-950 px-3 py-2 text-sm text-chrome-100 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500"
              data-testid="element-parent-select"
            >
              <option value="">Top level</option>
              {containers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </SelectField>
          </>
        )}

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
                        title={`Remove ${m.name} from this ${type}`}
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true" className="h-3 w-3"><path d="M18 6L6 18M6 6l12 12" /></svg>
                      </button>
                    </span>
                  ))}
                </div>
              ) : (
                <p className="mb-1 text-xs text-chrome-400">Empty — add elements below</p>
              )}
              {memberEditing.addable.length > 0 && (
                <div className="flex gap-1">
                  <SelectField
                    compact
                    wrapperClassName="flex-1"
                    value={memberToAdd}
                    onChange={(e) => setMemberToAdd(e.target.value)}
                    className="rounded-md border border-chrome-500 bg-chrome-950 px-2 py-1 text-sm text-chrome-100 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500"
                    data-testid="member-add-select"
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
                    title={memberToAdd ? `Add the chosen element to this ${type}` : "Choose an element to add first"}
                    className="flex w-9 shrink-0 items-center justify-center rounded-md bg-chrome-800 text-chrome-200 hover:bg-chrome-700 disabled:cursor-not-allowed disabled:opacity-40"
                    data-testid="member-add-btn"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true" className="h-4 w-4"><path d="M12 5v14M5 12h14" /></svg>
                  </button>
                </div>
              )}
              <p className="mt-1 text-[10px] text-chrome-400">Membership changes apply immediately</p>
            </div>
          </>
        )}

        {supportsIO && (
          <>
            <label className="mb-1.5 block label-section text-chrome-400">Inputs</label>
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
                {inputs.length > 0 && (
                  <div className="mb-1 flex flex-wrap gap-1">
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
                    className="flex-1 rounded-md border border-chrome-500 bg-chrome-950 px-2 py-1 text-sm text-chrome-100 placeholder:text-chrome-400 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500"
                    data-testid="input-text"
                  />
                  <button
                    type="button"
                    onClick={handleAddInput}
                    title={`Add the typed input (${formatKey("enter")})`}
                    className="flex w-9 shrink-0 items-center justify-center rounded-md bg-chrome-800 text-chrome-200 hover:bg-chrome-700"
                    data-testid="add-input-btn"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true" className="h-4 w-4"><path d="M12 5v14M5 12h14" /></svg>
                  </button>
                </div>
              </div>
            )}

            <label className="mb-1.5 block label-section text-chrome-400">Outputs</label>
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
                {outputs.length > 0 && (
                  <div className="mb-1 flex flex-wrap gap-1">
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
                    className="flex-1 rounded-md border border-chrome-500 bg-chrome-950 px-2 py-1 text-sm text-chrome-100 placeholder:text-chrome-400 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500"
                    data-testid="output-text"
                  />
                  <button
                    type="button"
                    onClick={handleAddOutput}
                    title={`Add the typed output (${formatKey("enter")})`}
                    className="flex w-9 shrink-0 items-center justify-center rounded-md bg-accent-500/15 text-accent-300 hover:bg-accent-500/25"
                    data-testid="add-output-btn"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true" className="h-4 w-4"><path d="M12 5v14M5 12h14" /></svg>
                  </button>
                </div>
              </div>
            )}
          </>
        )}

        </div>
        <div className="touch-roomy flex shrink-0 justify-end gap-2 border-t border-chrome-700 px-5 py-3">
          <button
            onClick={onClose}
            title={`${isEdit ? "Close without saving" : "Close without adding"} (${formatKey("escape")})`}
            className="rounded-md px-4 py-2 text-sm text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100"
          >
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            disabled={!canSubmit}
            title={
              canSubmit
                ? `${isEdit ? "Save the changes to this element" : "Add this element to the diagram"} (${formatKey("enter")})`
                : isDuplicateId
                  ? "Choose an ID no other element uses"
                  : "Enter a name and an ID first"
            }
            className="rounded-md bg-accent-solid px-4 py-2 text-sm font-medium text-accent-ink hover:bg-accent-solid-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isEdit ? "Save" : "Add"}
          </button>
        </div>
      </div>
    </aside>
  );
}
