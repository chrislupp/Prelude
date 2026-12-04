// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { actionKeyLabel, formatActionShortcut, formatKey } from "../utils/shortcuts";

export interface SelectedElement {
  id: string;
  name: string;
}

interface SelectionBarProps {
  selected: SelectedElement[];
  onWrap: (type: "group" | "partition") => void;
  onRemoveSelection: (id: string) => void;
  onClear: () => void;
  /**
   * Set only when the selection is exactly one group or partition and there is
   * a library to save it to. A saved group is placed as a copy elsewhere, so
   * saving two of them at once would mean nothing.
   */
  onSaveGroup?: () => void;
}

export default function SelectionBar({ selected, onWrap, onRemoveSelection, onClear, onSaveGroup }: SelectionBarProps) {
  return (
    <div
      className="touch-roomy safe-b fixed bottom-6 left-1/2 z-40 flex max-w-[90vw] -translate-x-1/2 items-center gap-3 rounded-xl border border-chrome-700 bg-chrome-900/95 px-4 py-2.5 shadow-2xl shadow-black/50 backdrop-blur"
      data-testid="selection-bar"
    >
      {selected.length === 0 ? (
        <p className="text-sm text-chrome-300">
          {actionKeyLabel()}-click elements to select them
          <span className="ml-2 text-xs text-chrome-400">· wrap a selection in a group or partition</span>
        </p>
      ) : (
        <>
          <div className="touch-dense flex max-w-[45vw] items-center gap-1.5 overflow-x-auto" data-testid="selection-chips">
            {selected.map((el) => (
              <button
                key={el.id}
                onClick={() => onRemoveSelection(el.id)}
                title="Remove from selection"
                className="flex shrink-0 items-center gap-1 rounded-md bg-chrome-800 px-2 py-1 text-sm text-chrome-200 hover:bg-error-500/15 hover:text-error-300"
                data-testid={`selection-chip-${el.id}`}
              >
                {el.name}
              </button>
            ))}
          </div>
          <button
            onClick={() => onWrap("group")}
            title={`Wrap the selection in a group (${formatActionShortcut("g")})`}
            className="shrink-0 rounded-md bg-accent-solid px-3 py-1.5 text-sm font-medium text-accent-ink hover:bg-accent-solid-hover"
            data-testid="wrap-group-btn"
          >
            Group {formatActionShortcut("g")}
          </button>
          <button
            onClick={() => onWrap("partition")}
            title={`Wrap the selection in a partition (${formatActionShortcut("g", { shift: true })})`}
            className="shrink-0 rounded-md bg-accent-500/20 px-3 py-1.5 text-sm font-medium text-accent-300 hover:bg-accent-500/30"
            data-testid="wrap-partition-btn"
          >
            Partition {formatActionShortcut("g", { shift: true })}
          </button>
          {onSaveGroup && (
            <button
              onClick={onSaveGroup}
              title="Save this group to your library"
              className="shrink-0 rounded-md px-3 py-1.5 text-sm text-accent-300 hover:bg-accent-500/15"
              data-testid="save-group-btn"
            >
              Save Group {formatActionShortcut("g", { alt: true })}
            </button>
          )}
          <button
            onClick={onClear}
            title={`Deselect everything (${formatKey("escape")})`}
            className="shrink-0 rounded-md px-2 py-1.5 text-sm text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100"
            data-testid="selection-clear-btn"
          >
            Clear
          </button>
        </>
      )}
    </div>
  );
}
