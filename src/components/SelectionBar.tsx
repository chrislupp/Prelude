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

import { formatActionShortcut, formatKey } from "../utils/shortcuts";
import { useHardwareKeyboard } from "../hooks/useInputKind";
import ActionBar from "./ActionBar";
import StripActionBar from "./StripActionBar";
import type { BarLanes } from "../hooks/useClearance";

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
  /** Set only for a selection of one: the inspector edits one element. */
  onEdit?: () => void;
  /**
   * Deletes what is selected. Handed the button, so a choice the deletion
   * needs — a group's wrapper, or everything in it — can be asked beside it.
   */
  onDelete?: (button: HTMLElement) => void;
  /**
   * Set only while the toolbar stands in a strip along one edge (iPhone Duo):
   * where the bar may go beside it. Without it the bar is placed as everywhere
   * else, centered and clear of the view pill.
   */
  lanes?: BarLanes;
  /** Holds every action while the editor cannot take one, as during a save. */
  disabled?: boolean;
}

/**
 * Appears only once something is selected: a bar with nothing to act on would
 * be a standing instruction, and the editor keeps those out of its bars.
 *
 * It carries everything that can be done to the selection, which under a
 * finger is the only place those things are: a pointer finds delete and save
 * on an element's corners as it hovers, and a finger has no hover. A shortcut
 * is printed after its label once a hardware keyboard has been used — on a
 * bare tablet it would be a key nobody can press, taking up room.
 */
export default function SelectionBar({ selected, onWrap, onRemoveSelection, onClear, onSaveGroup, onEdit, onDelete, lanes, disabled = false }: SelectionBarProps) {
  const keys = useHardwareKeyboard();
  if (selected.length === 0) return null;
  const keycap = (label: string) => (keys ? ` ${label}` : "");
  const actions = (
    <>
      <div className="touch-dense flex min-w-0 max-w-[45vw] items-center gap-1.5 overflow-x-auto" data-testid="selection-chips">
        {selected.map((el) => (
          <button
            disabled={disabled}
            key={el.id}
            onClick={() => onRemoveSelection(el.id)}
            title="Remove from selection"
            className="flex max-w-40 shrink-0 items-center gap-1 rounded-md bg-chrome-800 px-2 py-1 text-sm text-chrome-200 hover:bg-error-500/15 hover:text-error-300"
            data-testid={`selection-chip-${el.id}`}
          >
            <span className="truncate">{el.name}</span>
          </button>
        ))}
      </div>
      <button
        disabled={disabled}
        onClick={() => onWrap("group")}
        title={`Wrap the selection in a group (${formatActionShortcut("g")})`}
        className="shrink-0 rounded-md bg-accent-solid px-3 py-1.5 text-sm font-medium text-accent-ink hover:bg-accent-solid-hover"
        data-testid="wrap-group-btn"
      >
        Group{keycap(formatActionShortcut("g"))}
      </button>
      <button
        disabled={disabled}
        onClick={() => onWrap("partition")}
        title={`Wrap the selection in a partition (${formatActionShortcut("g", { shift: true })})`}
        className="shrink-0 rounded-md bg-accent-500/20 px-3 py-1.5 text-sm font-medium text-accent-300 hover:bg-accent-500/30"
        data-testid="wrap-partition-btn"
      >
        Partition{keycap(formatActionShortcut("g", { shift: true }))}
      </button>
      {onSaveGroup && (
        <button
          disabled={disabled}
          onClick={onSaveGroup}
          title={`Save this group to your library (${formatActionShortcut("g", { alt: true })})`}
          className="shrink-0 rounded-md px-3 py-1.5 text-sm text-accent-300 hover:bg-accent-500/15"
          data-testid="save-group-btn"
        >
          Save Group{keycap(formatActionShortcut("g", { alt: true }))}
        </button>
      )}
      {onEdit && (
        <button
          disabled={disabled}
          onClick={onEdit}
          title={`Open ${selected[0].name} in the inspector (${formatKey("enter")})`}
          className="shrink-0 rounded-md px-3 py-1.5 text-sm text-accent-300 hover:bg-accent-500/15"
          data-testid="selection-edit-btn"
        >
          Edit{keycap(formatKey("enter"))}
        </button>
      )}
      {onDelete && (
        <button
          disabled={disabled}
          onClick={(e) => onDelete(e.currentTarget)}
          title={`Delete ${selected.length === 1 ? selected[0].name : `the ${selected.length} selected elements`} (${formatKey("backspace")})`}
          className="shrink-0 rounded-md px-3 py-1.5 text-sm text-error-400 hover:bg-error-500/15"
          data-testid="selection-delete-btn"
        >
          Delete{keycap(formatKey("backspace"))}
        </button>
      )}
      <button
        disabled={disabled}
        onClick={onClear}
        title={`Deselect everything (${formatKey("escape")})`}
        className="shrink-0 rounded-md px-2 py-1.5 text-sm text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100"
        data-testid="selection-clear-btn"
      >
        Clear
      </button>
    </>
  );
  if (lanes) return <StripActionBar testId="selection-bar" lanes={lanes}>{actions}</StripActionBar>;
  return <ActionBar testId="selection-bar">{actions}</ActionBar>;
}
