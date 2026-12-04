// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import GroupPreview from "./GroupPreview";
import type { SavedGroup } from "../utils/savedGroups";

interface GroupCardProps {
  group: SavedGroup;
  onOpen: () => void;
  selected?: boolean;
}

/**
 * One saved group in the library list.
 *
 * A group is its shape more than its name, so the card leads with the drawing
 * and lets the name label it — the opposite weighting from an element type,
 * whose ports are text and fit on a line.
 */
export default function GroupCard({ group, onOpen, selected }: GroupCardProps) {
  return (
    <button
      onClick={onOpen}
      aria-label={`Open ${group.name}`}
      title={`Show the details of ${group.name}`}
      aria-current={selected ? "true" : undefined}
      className={`group mb-3 flex w-full items-stretch gap-3 overflow-hidden rounded-lg border text-left transition ${
        selected
          ? "border-accent-500/70 bg-accent-500/10"
          : "border-chrome-700 bg-chrome-900/60 hover:border-chrome-600 hover:bg-chrome-800"
      }`}
      data-testid={`group-card-${group.id}`}
    >
      <span className="flex h-[4.5rem] w-24 shrink-0 items-center justify-center overflow-hidden border-r border-chrome-800 bg-chrome-950">
        <GroupPreview content={group.content} className="h-full w-full" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col justify-center gap-0.5 py-2 pr-3">
        <span className="flex items-center gap-2">
          <span className="min-w-0 truncate text-sm font-medium text-chrome-100">{group.name}</span>
          <span className="shrink-0 rounded bg-chrome-800 px-1.5 py-0.5 font-mono text-[10px] text-chrome-300">
            {group.elementCount}
          </span>
        </span>
        <span className={`truncate text-xs ${selected ? "text-chrome-300" : "text-chrome-400"}`}>
          {group.description || `${group.elementCount - 1} inside`}
        </span>
      </span>
    </button>
  );
}
