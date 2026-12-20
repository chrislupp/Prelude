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
import { useEffect, useRef, useState } from "react";
import type { CloudProviderId } from "../utils/desktop";
import { formatKey } from "../utils/shortcuts";

export interface CloudDestination {
  id: CloudProviderId;
  label: string;
}

interface SaveDiagramModalProps {
  open: boolean;
  /** The name to start from: the open document's, or a placeholder for a new one. */
  initialName: string;
  /**
   * The connected clouds, first one the default. The sheet is opened only
   * with one to offer; it is left empty when the cloud turns out to be signed
   * out mid-save, and the sheet then stays to say so and offers the file.
   */
  clouds: readonly CloudDestination[];
  onSaveToCloud: (provider: CloudProviderId, name: string) => Promise<void>;
  onSaveToFile: (name: string) => Promise<void>;
  onCancel: () => void;
  /** Shown under the form when the last attempt failed. */
  error?: string | null;
}

/**
 * Where a diagram goes the first time it is saved, or on Save As, once there
 * is somewhere besides a file to put it.
 *
 * The name is asked for here rather than left to the file dialog because a
 * cloud has no dialog of its own. Saving to a file passes it on as the
 * suggested file name, so it is never typed twice.
 *
 * Enter saves to the first cloud: offered at all, it is the destination that
 * follows the diagram to every device. With no cloud left, Enter saves to a
 * file.
 */
export default function SaveDiagramModal({
  open,
  initialName,
  clouds,
  onSaveToCloud,
  onSaveToFile,
  onCancel,
  error,
}: SaveDiagramModalProps) {
  const [name, setName] = useState(initialName);
  /** Which destination is being written to, while one is. */
  const [saving, setSaving] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setName(initialName);
    setSaving(null);
    nameRef.current?.focus();
    nameRef.current?.select();
  }, [open, initialName]);

  const feedback = useFormFeedback(open, { "save-diagram-name": name.trim() ? undefined : "Enter a diagram name." });
  if (!open) return null;

  const trimmed = name.trim();

  const run = async (destination: string, work: () => Promise<void>) => {
    if (saving !== null || !feedback.validate()) return;
    setSaving(destination);
    try {
      await work();
    } finally {
      setSaving(null);
    }
  };

  const primary = clouds[0] as CloudDestination | undefined;
  const saveToFile = () => void run("file", () => onSaveToFile(trimmed));

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey && e.target instanceof HTMLInputElement) {
      e.preventDefault();
      if (primary) void run(primary.id, () => onSaveToCloud(primary.id, trimmed));
      else saveToFile();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
      onClick={onCancel}
      data-testid="save-diagram-backdrop"
    >
      <ModalSurface
        onDismiss={onCancel}
        onKeyDown={handleKeyDown}
        aria-label="Save Diagram"
        className="modal-fit w-96 rounded-xl bg-chrome-900 p-6 shadow-float"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="mb-4 title-display text-lg text-chrome-100">Save Diagram</h2>

        <label htmlFor="save-diagram-name" className="mb-1.5 block label-section text-chrome-400">
          Name<Required />
        </label>
        <input
          required {...feedback.field("save-diagram-name")}
          ref={nameRef}
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="mb-3 w-full rounded-md border border-chrome-500 bg-chrome-950 px-3 py-2 text-sm text-chrome-100 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500"
          data-testid="save-diagram-name"
        />

        <div role="status">{feedback.error("save-diagram-name")}</div>
        {error && (
          <p className="mb-1 text-xs text-error-400" role="alert" data-testid="save-diagram-error">
            {error}
          </p>
        )}

        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button
            onClick={onCancel}
            title={`Close without saving (${formatKey("escape")})`}
            className="rounded-md px-4 py-2 text-sm text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100"
            data-testid="save-diagram-cancel"
          >
            Cancel
          </button>
          <button
            onClick={saveToFile}
            disabled={saving !== null}
            title={primary ? "Choose a file to save the diagram to" : `Choose a file to save the diagram to (${formatKey("enter")})`}
            className={
              primary
                ? "rounded-md border border-chrome-700 px-4 py-2 text-sm text-chrome-200 hover:border-chrome-600 hover:bg-chrome-800 disabled:cursor-not-allowed disabled:opacity-50"
                : "rounded-md bg-accent-solid px-4 py-2 text-sm font-medium text-accent-ink hover:bg-accent-solid-hover disabled:cursor-not-allowed disabled:opacity-50"
            }
            data-testid="save-diagram-file"
          >
            Save to File…
          </button>
          {clouds.map((cloud, index) => (
            <button
              key={cloud.id}
              onClick={() => void run(cloud.id, () => onSaveToCloud(cloud.id, trimmed))}
              disabled={saving !== null}
              title={
                index === 0
                  ? `Save the diagram to ${cloud.label} (${formatKey("enter")})`
                  : `Save the diagram to ${cloud.label}`
              }
              className={
                index === 0
                  ? "rounded-md bg-accent-solid px-4 py-2 text-sm font-medium text-accent-ink hover:bg-accent-solid-hover disabled:cursor-not-allowed disabled:opacity-50"
                  : "rounded-md border border-chrome-700 px-4 py-2 text-sm text-chrome-200 hover:border-chrome-600 hover:bg-chrome-800 disabled:cursor-not-allowed disabled:opacity-50"
              }
              data-testid={`save-diagram-cloud-${cloud.id}`}
            >
              {saving === cloud.id ? "Saving…" : `Save to ${cloud.label}`}
            </button>
          ))}
        </div>
      </ModalSurface>
    </div>
  );
}
