// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useEffect, useRef, useState } from "react";

export type StoredFileMode = "open" | "save";

interface StoredFileModalProps {
  open: boolean;
  mode: StoredFileMode;
  files: string[];
  /** Pre-fills the save name, so Save As starts from the current file. */
  initialName?: string;
  onCancel: () => void;
  onConfirm: (name: string) => void;
}

function withJsonSuffix(name: string): string {
  return name.toLowerCase().endsWith(".json") ? name : `${name}.json`;
}

/**
 * Stands in for the system file dialog on hosts that have none.
 *
 * iPadOS has file storage but no picker the app can raise, so opening and
 * saving happen against the app's own document store — which the Files app can
 * also see, so diagrams are still reachable from outside.
 */
export default function StoredFileModal({
  open,
  mode,
  files,
  initialName,
  onCancel,
  onConfirm,
}: StoredFileModalProps) {
  const [name, setName] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setName(initialName ?? "diagram.json");
    setSelected(null);
    if (mode === "save") requestAnimationFrame(() => inputRef.current?.select());
  }, [open, mode, initialName]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onCancel();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [open, onCancel]);

  if (!open) return null;

  const saving = mode === "save";
  const trimmed = name.trim();
  const canConfirm = saving ? trimmed.length > 0 : selected !== null;
  const overwriting = saving && files.includes(withJsonSuffix(trimmed));

  const confirm = () => {
    if (!canConfirm) return;
    onConfirm(saving ? withJsonSuffix(trimmed) : (selected as string));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-6"
      onPointerDown={onCancel}
      data-testid="stored-file-backdrop"
    >
      <div
        className="safe-t safe-b flex max-h-[70vh] w-[32rem] max-w-full flex-col rounded-2xl border border-chrome-700 bg-chrome-900 shadow-2xl shadow-black/50"
        onPointerDown={(event) => event.stopPropagation()}
        data-testid="stored-file-modal"
      >
        <p className="border-b border-chrome-800 px-5 py-4 font-mono text-[10px] uppercase tracking-[0.2em] text-chrome-400">
          {saving ? "Save diagram" : "Open diagram"}
        </p>

        {files.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-chrome-400" data-testid="stored-file-empty">
            {saving ? "No diagrams saved yet." : "No diagrams here yet. Save one, or add a file from the Files app."}
          </p>
        ) : (
          <ul className="min-h-0 flex-1 overflow-y-auto px-2 py-2" data-testid="stored-file-list">
            {files.map((file) => (
              <li key={file}>
                <button
                  onClick={() => (saving ? setName(file) : setSelected(file))}
                  onDoubleClick={() => !saving && onConfirm(file)}
                  className={`w-full rounded-lg px-3 py-2.5 text-left text-sm transition-colors ${
                    (saving ? withJsonSuffix(trimmed) === file : selected === file)
                      ? "bg-accent-500/15 text-accent-300"
                      : "text-chrome-200 hover:bg-chrome-800"
                  }`}
                  data-testid={`stored-file-${file}`}
                >
                  {file}
                </button>
              </li>
            ))}
          </ul>
        )}

        {saving && (
          <div className="border-t border-chrome-800 px-5 py-4">
            <input
              ref={inputRef}
              value={name}
              onChange={(event) => setName(event.target.value)}
              onKeyDown={(event) => event.key === "Enter" && confirm()}
              className="w-full rounded-lg border border-chrome-700 bg-chrome-950 px-3 py-2 text-sm text-chrome-100 outline-none focus:border-accent-500"
              aria-label="File name"
              data-testid="stored-file-name"
            />
            {overwriting && (
              <p className="mt-2 text-xs text-amber-400" data-testid="stored-file-overwrite">
                Replaces the existing {withJsonSuffix(trimmed)}.
              </p>
            )}
          </div>
        )}

        <div className="flex justify-end gap-2 border-t border-chrome-800 px-5 py-4">
          <button
            onClick={onCancel}
            className="rounded-lg px-3 py-2 text-sm text-chrome-300 transition-colors hover:bg-chrome-800 hover:text-chrome-100"
            data-testid="stored-file-cancel"
          >
            Cancel
          </button>
          <button
            onClick={confirm}
            disabled={!canConfirm}
            className="rounded-lg bg-accent-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-accent-500 disabled:cursor-not-allowed disabled:opacity-40"
            data-testid="stored-file-confirm"
          >
            {saving ? "Save" : "Open"}
          </button>
        </div>
      </div>
    </div>
  );
}
