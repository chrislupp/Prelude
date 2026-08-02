// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useState, useEffect, useRef } from "react";
import type { N2Template } from "mdo-n2";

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
  templateId?: string;
  parentId?: string | null;
}

interface AddElementModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (name: string, id: string, type: string, inputs: string[], outputs: string[], templateId?: string, parentId?: string | null) => void;
  mode?: "add" | "edit";
  initialValues?: ElementValues;
  existingIds?: string[];
  templates?: N2Template[];
  onUnlink?: (elementId: string) => void;
  preselectedTemplateId?: string;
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
}

export default function AddElementModal({ open, onClose, onSubmit, mode = "add", initialValues, existingIds = [], templates = [], onUnlink, preselectedTemplateId, containers = [], defaultParentId, memberEditing }: AddElementModalProps) {
  const [name, setName] = useState("");
  const [id, setId] = useState("");
  const [type, setType] = useState<string>("explicit");
  const [idManuallyEdited, setIdManuallyEdited] = useState(false);
  const [inputs, setInputs] = useState<string[]>([]);
  const [outputs, setOutputs] = useState<string[]>([]);
  const [inputText, setInputText] = useState("");
  const [outputText, setOutputText] = useState("");
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>("");
  const [isLinked, setIsLinked] = useState(false);
  const [parentId, setParentId] = useState<string>("");
  const [memberToAdd, setMemberToAdd] = useState("");
  const nameInputRef = useRef<HTMLInputElement>(null);

  // Get type from selected template when one is active
  const selectedTemplate = selectedTemplateId ? templates.find((t) => t.id === selectedTemplateId) : undefined;
  const effectiveType = selectedTemplate ? selectedTemplate.type : type;

  const supportsIO = IO_SUPPORTED_TYPES.has(effectiveType);

  // I/O is read-only when a template is active
  const isTemplateActive = selectedTemplateId !== "" || isLinked;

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
        setSelectedTemplateId("");
        setIsLinked(!!initialValues.templateId);
        setParentId(initialValues.parentId ?? "");
      } else {
        setName("");
        setId("");
        setType("explicit");
        setIdManuallyEdited(false);
        setInputs([]);
        setOutputs([]);
        setSelectedTemplateId(preselectedTemplateId ?? "");
        setIsLinked(false);
        setParentId(defaultParentId ?? "");
      }
      setInputText("");
      setOutputText("");
      setMemberToAdd("");
      requestAnimationFrame(() => nameInputRef.current?.focus());
    }
  }, [open, mode, initialValues, preselectedTemplateId, defaultParentId]);

  // When a template is selected in add mode, populate I/O from template
  useEffect(() => {
    if (mode !== "add" || !selectedTemplateId) return;
    const tmpl = templates.find((t) => t.id === selectedTemplateId);
    if (tmpl) {
      setInputs([...tmpl.inputs]);
      setOutputs([...tmpl.outputs]);
    }
  }, [selectedTemplateId, mode, templates]);

  const handleTypeChange = (newType: string) => {
    setType(newType);
  };

  const handleTemplateChange = (templateId: string) => {
    setSelectedTemplateId(templateId);
    if (!templateId) {
      // Back to custom — reset I/O
      setInputs([]);
      setOutputs([]);
    }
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

  // Determine the templateId to submit
  const submitTemplateId = isEdit
    ? (isLinked ? initialValues?.templateId : undefined)
    : (selectedTemplateId || undefined);

  const handleSubmit = () => {
    if (canSubmit) {
      onSubmit(name.trim(), id.trim(), effectiveType, supportsIO ? inputs : [], supportsIO ? outputs : [], submitTemplateId, parentId || null);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      onClose();
    } else if (e.key === "Enter" && canSubmit) {
      handleSubmit();
    }
  };

  // Find the linked template name for display
  const linkedTemplateName = isLinked && initialValues?.templateId
    ? templates.find((t) => t.id === initialValues.templateId)?.name
    : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
      onClick={onClose}
      onKeyDown={handleKeyDown}
      data-testid="add-element-backdrop"
    >
      <div
        className="w-96 rounded-xl border border-chrome-700 bg-chrome-900 p-6 shadow-2xl shadow-black/50"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="mb-4 text-lg font-semibold text-chrome-100">
          {isEdit ? "Edit Element" : "Add Element"}
        </h2>

        {/* Linked template banner (edit mode) */}
        {isEdit && isLinked && linkedTemplateName && (
          <div className="mb-3 flex items-center justify-between rounded-md bg-purple-500/15 px-3 py-2" data-testid="linked-template-banner">
            <span className="text-sm text-purple-300">
              Linked to <strong>{linkedTemplateName}</strong>
            </span>
            <button
              onClick={handleUnlink}
              className="rounded px-2 py-1 text-xs text-purple-300 hover:bg-purple-500/20"
              data-testid="unlink-btn"
            >
              Unlink
            </button>
          </div>
        )}

        {/* Template selector (add mode only, shown before type, hidden when preselected) */}
        {mode === "add" && templates.length > 0 && !preselectedTemplateId && (
          <>
            <label className="mb-1 block text-sm font-medium text-chrome-300">Template</label>
            <select
              value={selectedTemplateId}
              onChange={(e) => handleTemplateChange(e.target.value)}
              className="mb-3 w-full rounded-md border border-chrome-700 bg-chrome-950 px-3 py-2 text-sm text-chrome-100 placeholder:text-chrome-400 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500"
              data-testid="template-select"
            >
              <option value="">Custom element</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </>
        )}

        {/* Type selector: hidden when a template is selected (template defines the type) */}
        {!selectedTemplateId && (
          <>
            <label className="mb-1 block text-sm font-medium text-chrome-300">Type</label>
            <select
              value={type}
              onChange={(e) => handleTypeChange(e.target.value)}
              disabled={isLinked}
              className={`mb-3 w-full rounded-md border border-chrome-700 bg-chrome-950 px-3 py-2 text-sm text-chrome-100 placeholder:text-chrome-400 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500 ${isLinked ? "opacity-60" : ""}`}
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
            </select>
          </>
        )}

        <label className="mb-1 block text-sm font-medium text-chrome-300">Name</label>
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
          className="mb-3 w-full rounded-md border border-chrome-700 bg-chrome-950 px-3 py-2 text-sm text-chrome-100 placeholder:text-chrome-400 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500"
          data-testid="element-name-input"
        />

        <label className="mb-1 block text-sm font-medium text-chrome-300">ID</label>
        <input
          type="text"
          value={id}
          onChange={(e) => {
            setId(e.target.value);
            setIdManuallyEdited(true);
          }}
          placeholder="e.g. aero"
          className={`w-full rounded-md border bg-chrome-950 px-3 py-2 text-sm text-chrome-100 placeholder:text-chrome-400 focus:outline-none focus:ring-1 ${isDuplicateId ? "border-red-500/70 focus:border-red-500 focus:ring-red-500" : "border-chrome-700 focus:border-accent-500 focus:ring-accent-500"} ${isDuplicateId ? "mb-1" : "mb-4"}`}
          data-testid="element-id-input"
        />
        {isDuplicateId && (
          <p className="mb-3 text-xs text-red-400" data-testid="duplicate-id-error">
            An element with ID "{trimmedId}" already exists
          </p>
        )}

        {containers.length > 0 && (
          <>
            <label className="mb-1 block text-sm font-medium text-chrome-300">Place inside</label>
            <select
              value={parentId}
              onChange={(e) => setParentId(e.target.value)}
              className="mb-3 w-full rounded-md border border-chrome-700 bg-chrome-950 px-3 py-2 text-sm text-chrome-100 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500"
              data-testid="element-parent-select"
            >
              <option value="">Top level</option>
              {containers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </>
        )}

        {memberEditing && (
          <>
            <label className="mb-1 block text-sm font-medium text-chrome-300">Members</label>
            <div className="mb-3" data-testid="members-section">
              {memberEditing.members.length > 0 ? (
                <div className="mb-1 flex flex-wrap gap-1">
                  {memberEditing.members.map((m) => (
                    <span
                      key={m.id}
                      className="inline-flex items-center gap-1 rounded-full bg-purple-500/15 px-2 py-0.5 text-xs text-purple-300"
                      data-testid="member-chip"
                    >
                      {m.name}
                      <button
                        type="button"
                        onClick={() => memberEditing.onRemove(m.id)}
                        className="text-purple-400 hover:text-purple-200"
                        aria-label={`Remove member ${m.name}`}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              ) : (
                <p className="mb-1 text-xs text-chrome-400">Empty — add elements below</p>
              )}
              {memberEditing.addable.length > 0 && (
                <div className="flex gap-1">
                  <select
                    value={memberToAdd}
                    onChange={(e) => setMemberToAdd(e.target.value)}
                    className="flex-1 rounded-md border border-chrome-700 bg-chrome-950 px-2 py-1 text-sm text-chrome-100 focus:border-purple-500 focus:outline-none focus:ring-1 focus:ring-purple-500"
                    data-testid="member-add-select"
                  >
                    <option value="">Add element…</option>
                    {memberEditing.addable.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      if (memberToAdd) {
                        memberEditing.onAdd(memberToAdd);
                        setMemberToAdd("");
                      }
                    }}
                    disabled={!memberToAdd}
                    className="rounded-md bg-purple-500/15 px-2 py-1 text-sm text-purple-300 hover:bg-purple-500/25 disabled:cursor-not-allowed disabled:opacity-40"
                    data-testid="member-add-btn"
                  >
                    +
                  </button>
                </div>
              )}
              <p className="mt-1 text-[10px] text-chrome-400">Membership changes apply immediately</p>
            </div>
          </>
        )}

        {supportsIO && (
          <>
            <label className="mb-1 block text-sm font-medium text-chrome-300">Inputs</label>
            {isTemplateActive ? (
              <div className="mb-3" data-testid="inputs-section">
                {inputs.length > 0 ? (
                  <div className="flex flex-wrap gap-1">
                    {inputs.map((val) => (
                      <span
                        key={val}
                        className="rounded-full bg-sky-500/15 px-2 py-0.5 font-mono text-xs text-sky-300"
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
                        className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 px-2 py-0.5 font-mono text-xs text-sky-300"
                        data-testid="input-chip"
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
                    data-testid="input-text"
                  />
                  <button
                    type="button"
                    onClick={handleAddInput}
                    className="rounded-md bg-sky-500/15 px-2 py-1 text-sm text-sky-300 hover:bg-sky-500/25"
                    data-testid="add-input-btn"
                  >
                    +
                  </button>
                </div>
              </div>
            )}

            <label className="mb-1 block text-sm font-medium text-chrome-300">Outputs</label>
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
                    data-testid="output-text"
                  />
                  <button
                    type="button"
                    onClick={handleAddOutput}
                    className="rounded-md bg-accent-500/15 px-2 py-1 text-sm text-accent-300 hover:bg-accent-500/25"
                    data-testid="add-output-btn"
                  >
                    +
                  </button>
                </div>
              </div>
            )}
          </>
        )}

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
