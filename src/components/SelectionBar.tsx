// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useRef, type RefObject } from "react";
import { actionKeyLabel, formatActionShortcut, formatKey } from "../utils/shortcuts";
import { useBarPlacement, type BarLanes } from "../hooks/useClearance";
import { usePointerKind } from "../hooks/usePointerKind";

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
  /** The zoom bar: on a screen too narrow for both, this bar moves to the top edge. */
  avoidRef?: RefObject<HTMLElement | null>;
  /** Set while the toolbar stands in a strip on one side: where this bar may go instead. */
  lanes?: BarLanes;
}

export default function SelectionBar({ selected, onWrap, onRemoveSelection, onClear, onSaveGroup, avoidRef, lanes }: SelectionBarProps) {
  const barRef = useRef<HTMLDivElement | null>(null);
  const { atTop, style } = useBarPlacement(barRef, avoidRef, lanes);
  // A long press is the touch form of the modifier-click
  const touch = usePointerKind() === "touch";
  return (
    <div
      ref={barRef}
      style={style}
      className={`touch-roomy fixed ${atTop ? "safe-t top-4" : "safe-b bottom-6"} left-1/2 z-40 flex w-max max-w-[90vw] -translate-x-1/2 items-center gap-3 rounded-xl border border-chrome-700 bg-chrome-900/95 px-4 py-2.5 shadow-2xl shadow-black/50 backdrop-blur`}
      data-testid="selection-bar"
    >
      {selected.length === 0 ? (
        <p className="text-sm text-chrome-300">
          {touch ? "Long-press" : `${actionKeyLabel()}-click`} elements to select them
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
                className="flex shrink-0 items-center gap-1 rounded-md bg-chrome-800 px-2 py-1 text-sm text-chrome-200 hover:bg-red-500/15 hover:text-red-300"
                data-testid={`selection-chip-${el.id}`}
              >
                {el.name}
              </button>
            ))}
          </div>
          <button
            onClick={() => onWrap("group")}
            title={`Wrap the selection in a group (${formatActionShortcut("g")})`}
            className="shrink-0 rounded-md bg-accent-500 px-3 py-1.5 text-sm font-medium text-chrome-950 hover:bg-accent-400"
            data-testid="wrap-group-btn"
          >
            Group{!touch && ` ${formatActionShortcut("g")}`}
          </button>
          <button
            onClick={() => onWrap("partition")}
            title={`Wrap the selection in a partition (${formatActionShortcut("g", { shift: true })})`}
            className="shrink-0 rounded-md bg-accent-500/20 px-3 py-1.5 text-sm font-medium text-accent-300 hover:bg-accent-500/30"
            data-testid="wrap-partition-btn"
          >
            Partition{!touch && ` ${formatActionShortcut("g", { shift: true })}`}
          </button>
          {onSaveGroup && (
            <button
              onClick={onSaveGroup}
              title="Save this group to your library"
              className="shrink-0 rounded-md px-3 py-1.5 text-sm text-accent-300 hover:bg-accent-500/15"
              data-testid="save-group-btn"
            >
              Save Group{!touch && ` ${formatActionShortcut("g", { alt: true })}`}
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
