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
  disabled?: boolean;
}

export default function SelectionBar({ selected, onWrap, onRemoveSelection, onClear, onSaveGroup, avoidRef, lanes, disabled = false }: SelectionBarProps) {
  const barRef = useRef<HTMLDivElement | null>(null);
  const { atTop, style } = useBarPlacement(barRef, avoidRef, lanes);
  // A long press is the touch form of the modifier-click
  const touch = usePointerKind() === "touch";
  return (
    <div
      ref={barRef}
      style={style}
      className={`touch-roomy fixed ${atTop ? "safe-t top-4" : "safe-b bottom-6"} left-1/2 z-40 flex w-max max-w-[90vw] -translate-x-1/2 items-center gap-3 rounded-xl border border-chrome-700 bg-chrome-900/95 px-4 py-2.5 max-sm:gap-2 max-sm:px-3 shadow-2xl shadow-black/50 backdrop-blur`}
      data-testid="selection-bar"
    >
      {selected.length === 0 ? (
        <p className="text-sm text-chrome-300">
          {touch ? "Long-press" : `${actionKeyLabel()}-click`} elements to select them
          <span className="ml-2 text-xs text-chrome-400">· wrap a selection in a group or partition</span>
        </p>
      ) : (
        <>
          {/* Never squeezed to nothing by the buttons beside it: on a phone they
              fill the bar, and a selection the user cannot see is a guess */}
          <div className="touch-dense flex min-w-14 max-w-[45vw] items-center gap-1.5 overflow-x-auto" data-testid="selection-chips">
            {selected.map((el) => (
              <button
              disabled={disabled}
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
            disabled={disabled}
            onClick={() => onWrap("group")}
            title={`Wrap the selection in a group (${formatActionShortcut("g")})`}
            className="shrink-0 rounded-md bg-accent-500 px-3 py-1.5 text-sm font-medium text-chrome-950 hover:bg-accent-400"
            data-testid="wrap-group-btn"
          >
            Group{!touch && ` ${formatActionShortcut("g")}`}
          </button>
          <button
            disabled={disabled}
            onClick={() => onWrap("partition")}
            title={`Wrap the selection in a partition (${formatActionShortcut("g", { shift: true })})`}
            className="shrink-0 rounded-md bg-accent-500/20 px-3 py-1.5 text-sm font-medium text-accent-300 hover:bg-accent-500/30"
            data-testid="wrap-partition-btn"
          >
            Partition{!touch && ` ${formatActionShortcut("g", { shift: true })}`}
          </button>
          {onSaveGroup && (
            <button
              disabled={disabled}
              onClick={onSaveGroup}
              title="Save this group to your library"
              className="shrink-0 rounded-md px-3 py-1.5 text-sm text-accent-300 hover:bg-accent-500/15"
              data-testid="save-group-btn"
            >
              Save Group{!touch && ` ${formatActionShortcut("g", { alt: true })}`}
            </button>
          )}
          <button
            disabled={disabled}
            onClick={onClear}
            title={`Deselect everything (${formatKey("escape")})`}
            className="shrink-0 rounded-md px-2 py-1.5 text-sm text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100"
            data-testid="selection-clear-btn"
          >
            <span className="max-sm:hidden">Clear</span>
            {/* A narrow screen has room for the word or the selection, not both */}
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" className="h-4 w-4 sm:hidden" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </>
      )}
    </div>
  );
}
