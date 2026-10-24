// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useEffect, useRef } from "react";
import { ELEMENT_TYPES } from "../application/elementDraft";
import type { ElementDraftController, ElementDraftCommand } from "../application/elementDraft";
import { useDraftSnapshot } from "../context/EditorDraftContext";
import { useNativeEditorForm } from "../hooks/useNativeEditorForms";
import { formatKey } from "../utils/shortcuts";

interface AddElementModalProps {
  controller: ElementDraftController;
  onClose: () => void;
  onCommitted?: (id: string) => void;
}
export default function AddElementModal({ controller, onClose, onCommitted }: AddElementModalProps) {
  const state = useDraftSnapshot(controller);
  const nativeActive = useNativeEditorForm("element", state, onClose, onCommitted);
  const { open, mode, values, inputText, outputText, memberToAdd, supportsIO, parents: containers, canCommit: canSubmit } = state;
  const { name, id, type, inputs, outputs } = values;
  const parentId = values.parentId ?? "";
  const isLinked = state.linkedType !== null;
  const isTemplateActive = isLinked;
  const isEdit = mode === "edit";
  const trimmedId = id.trim();
  const isDuplicateId = !!state.fieldErrors.id && !!trimmedId;
  const linkedTemplateName = state.linkedType?.name;
  const nameInputRef = useRef<HTMLInputElement>(null);
  const send = (command: ElementDraftCommand) => controller.dispatch(controller.intent(command));
  const close = () => { send({ kind: "cancel" }); onClose(); };
  const handleTypeChange = (value: string) => send({ kind: "setKind", value: value as typeof ELEMENT_TYPES[number]["value"] });
  const handleUnlink = () => send({ kind: "unlink" });
  const handleAddInput = () => send({ kind: "addPort", side: "input", name: inputText });
  const handleAddOutput = () => send({ kind: "addPort", side: "output", name: outputText });
  const handleRemoveInput = (name: string) => send({ kind: "removePort", side: "input", name });
  const handleRemoveOutput = (name: string) => send({ kind: "removePort", side: "output", name });
  const setInputText = (value: string) => send({ kind: "setInputText", value });
  const setOutputText = (value: string) => send({ kind: "setOutputText", value });
  const setMemberToAdd = (value: string) => send({ kind: "setMemberToAdd", value });
  const setParentId = (parentId: string) => send({ kind: "setParent", parentId: parentId || null });
  const memberEditing = state.isContainer ? {
    members: state.members, addable: state.addableMembers,
    onAdd: (memberId: string) => send({ kind: "moveMember", memberId, intoContainer: true }),
    onRemove: (memberId: string) => send({ kind: "moveMember", memberId, intoContainer: false }),
  } : null;
  useEffect(() => { if (open && !nativeActive) requestAnimationFrame(() => nameInputRef.current?.focus()); }, [open, nativeActive, state.draftId]);
  const handleSubmit = () => {
    const result = send({ kind: "commit" });
    if (result.status === "applied") { onCommitted?.(id.trim()); onClose(); }
  };
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") close();
    else if (e.key === "Enter" && canSubmit) handleSubmit();
  };
  if (!open || nativeActive) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
      onClick={close}
      onKeyDown={handleKeyDown}
      data-testid="add-element-backdrop"
    >
      <div
        className="modal-fit w-96 rounded-xl border border-chrome-700 bg-chrome-900 p-6 shadow-2xl shadow-black/50"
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
              title={`Detach from ${linkedTemplateName} to edit its variables`}
              className="rounded px-2 py-1 text-xs text-purple-300 hover:bg-purple-500/20"
              data-testid="unlink-btn"
            >
              Unlink
            </button>
          </div>
        )}

        {/* A linked element takes its type from the type it points at. */}
        <label className="mb-1 block text-sm font-medium text-chrome-300">Type</label>
        <select
          value={type}
          onChange={(e) => handleTypeChange(e.target.value)}
          disabled={isLinked}
          className={`mb-3 w-full rounded-md border border-chrome-700 bg-chrome-950 px-3 py-2 text-sm text-chrome-100 placeholder:text-chrome-400 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500 ${isLinked ? "opacity-60" : ""}`}
          data-testid="element-type-select"
        >
          {ELEMENT_TYPES.filter(t => state.legalKinds.includes(t.value)).map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>

        <label className="mb-1 block text-sm font-medium text-chrome-300">Name</label>
        <input
          ref={nameInputRef}
          type="text"
          value={name}
          onChange={(e) => send({ kind: "setName", value: e.target.value })}
          placeholder="e.g. Aerodynamics"
          className="mb-3 w-full rounded-md border border-chrome-700 bg-chrome-950 px-3 py-2 text-sm text-chrome-100 placeholder:text-chrome-400 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500"
          data-testid="element-name-input"
        />

        <label className="mb-1 block text-sm font-medium text-chrome-300">ID</label>
        <input
          type="text"
          value={id}
          onChange={(e) => send({ kind: "setId", value: e.target.value })}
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
                        title={`Remove ${m.name} from this ${type}`}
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
                    title={memberToAdd ? `Add the chosen element to this ${type}` : "Choose an element to add first"}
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
                          title={`Remove input ${val}`}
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
                    title={`Add the typed input (${formatKey("enter")})`}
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
                          title={`Remove output ${val}`}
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
                    title={`Add the typed output (${formatKey("enter")})`}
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

        {state.fieldErrors.document && <p role="alert" className="text-sm text-error-400">{state.fieldErrors.document}</p>}
        <div className="touch-roomy flex justify-end gap-2">
          <button
            onClick={close}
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
            className="rounded-md bg-accent-500 px-4 py-2 text-sm font-medium text-chrome-950 hover:bg-accent-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isEdit ? "Save" : "Add"}
          </button>
        </div>
      </div>
    </div>
  );
}
