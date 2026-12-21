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

import ModalSurface from "./ModalSurface";
import { Required, useFormFeedback } from "./FormFeedback";
import { useEffect, useMemo, useRef, useState } from "react";
import GroupPreview from "./GroupPreview";
import { groupFileName, withGroupMeta } from "../utils/groupSnapshot";
import type { GroupSnapshot } from "../utils/groupSnapshot";
import { isDuplicateGroupName, uniqueGroupName } from "../utils/savedGroups";
import type { SavedGroup } from "../utils/savedGroups";
import { formatKey } from "../utils/shortcuts";

interface SaveGroupModalProps {
  /** The captured group, or null when the modal is closed. */
  snapshot: GroupSnapshot | null;
  /** The library as it stands, for suggesting a free name and rejecting a taken one. */
  existing: readonly SavedGroup[];
  onCancel: () => void;
  onSave: (name: string, description: string) => Promise<void> | void;
  /** Shown under the form when the write failed. */
  error?: string | null;
}

/**
 * Confirms saving a group to the library.
 *
 * It draws the group it is about to save rather than only naming it, because
 * what a group is is its shape — and it says up front what will not come along,
 * since a connection to something outside the boundary has nothing to point at
 * in the next diagram.
 */
export default function SaveGroupModal({ snapshot, existing, onCancel, onSave, error }: SaveGroupModalProps) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);

  // Prefilled with a name no entry is using, so the common case — save, keep
  // the name, done — never lands on the duplicate error.
  useEffect(() => {
    if (!snapshot) return;
    setName(uniqueGroupName(groupFileName(snapshot.json), existing));
    setDescription("");
    setSaving(false);
    // Selected rather than merely focused: the suggested name is a starting
    // point, so typing over it should not mean clearing it first. Done in the
    // effect rather than a frame later, which would land mid-keystroke for
    // anyone already typing.
    nameRef.current?.focus();
    nameRef.current?.select();
    // Reopening on the same group should re-suggest, but editing the library
    // underneath an open dialog should not overwrite what is being typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshot]);

  const duplicate = isDuplicateGroupName(name, existing);
  const feedback = useFormFeedback(snapshot, {
    "save-group-name": !name.trim() ? "Enter a group name." : duplicate ? "Your library already has a group with that name. Choose another name." : undefined,
  });

  // The preview draws the group under the name being typed, so a rename is
  // visible on the tab before it is committed.
  const previewContent = useMemo(
    () => (snapshot ? JSON.stringify(withGroupMeta(snapshot.json, name, description)) : ""),
    [snapshot, name, description],
  );

  if (!snapshot) return null;

  const submit = async () => {
    if (saving || !feedback.validate()) return;
    setSaving(true);
    try {
      await onSave(name.trim(), description.trim());
    } finally {
      setSaving(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey && e.target instanceof HTMLInputElement) {
      e.preventDefault();
      void submit();
    }
  };

  const { elementCount, connectionCount, droppedConnections } = snapshot;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
      onClick={onCancel}
      data-testid="save-group-backdrop"
    >
      <ModalSurface
        onDismiss={onCancel}
        onKeyDown={handleKeyDown}
        aria-label="Save Group"
        className="modal-fit w-96 rounded-xl bg-chrome-900 p-6 shadow-float"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="mb-4 title-display text-lg text-chrome-100">Save Group</h2>

        <div
          className="mb-4 flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-lg border border-chrome-700 bg-chrome-950"
          data-testid="save-group-preview"
        >
          <GroupPreview content={previewContent} crop className="h-full w-full" />
        </div>

        <label htmlFor="save-group-name" className="mb-1.5 block label-section text-chrome-400">
          Name<Required />
        </label>
        <input
          required {...feedback.field("save-group-name")}
          ref={nameRef}
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={`w-full rounded-md border bg-chrome-950 px-3 py-2 text-sm text-chrome-100 placeholder:text-chrome-400 focus:outline-none focus:ring-1 ${
            feedback.message("save-group-name")
              ? "mb-1 border-error-500/70 focus:border-error-500 focus:ring-error-500"
              : "mb-3 border-chrome-500 focus:border-accent-500 focus:ring-accent-500"
          }`}
          data-testid="save-group-name-input"
        />
        <div role="status">{feedback.error("save-group-name", "duplicate-group-name-error")}</div>

        <label htmlFor="save-group-description" className="mb-1.5 block label-section text-chrome-400">
          Description <span className="font-normal text-chrome-400">(optional)</span>
        </label>
        <input
          id="save-group-description"
          type="text"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="e.g. Aero and structures, coupled"
          className="mb-4 w-full rounded-md border border-chrome-500 bg-chrome-950 px-3 py-2 text-sm text-chrome-100 placeholder:text-chrome-400 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500"
          data-testid="save-group-description-input"
        />

        <p className="mb-1 font-mono text-[11px] text-chrome-400" data-testid="save-group-summary">
          {elementCount} {elementCount === 1 ? "element" : "elements"} · {connectionCount}{" "}
          {connectionCount === 1 ? "connection" : "connections"}
        </p>
        {droppedConnections > 0 && (
          <p className="mb-1 text-xs text-warning-300/90" data-testid="dropped-connections-warning">
            {droppedConnections} {droppedConnections === 1 ? "connection" : "connections"} to elements
            outside this group {droppedConnections === 1 ? "is" : "are"} not saved — the variables stay,
            so you can rewire after placing it.
          </p>
        )}
        {error && (
          <p className="mb-1 text-xs text-error-400" role="alert" data-testid="save-group-error">
            {error}
          </p>
        )}

        <div className="touch-roomy mt-4 flex justify-end gap-2">
          <button
            onClick={onCancel}
            title={`Close without saving (${formatKey("escape")})`}
            className="rounded-md px-4 py-2 text-sm text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100"
            data-testid="cancel-save-group-btn"
          >
            Cancel
          </button>
          <button
            onClick={() => void submit()}
            disabled={saving}
            title={`Save the group to your library (${formatKey("enter")})`}
            className="rounded-md bg-accent-solid px-4 py-2 text-sm font-medium text-accent-ink hover:bg-accent-solid-hover disabled:cursor-not-allowed disabled:opacity-50"
            data-testid="confirm-save-group-btn"
          >
            Save to Library
          </button>
        </div>
      </ModalSurface>
    </div>
  );
}
