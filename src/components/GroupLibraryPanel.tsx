// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useEffect, useMemo, useState } from "react";
import type { N2DisciplineInput } from "mdo-n2";
import GroupCard from "./GroupCard";
import GroupPreview from "./GroupPreview";
import ConfirmDialog from "./ConfirmDialog";
import FilterSearch from "./FilterSearch";
import { ColumnHeading } from "./TypeFilterHeader";
import { useGroupLibrary, filterGroups } from "../hooks/useGroupLibrary";
import { deleteSavedGroup, isDuplicateGroupName, updateSavedGroupMeta } from "../utils/savedGroups";
import type { SavedGroup } from "../utils/savedGroups";
import { elementTypeLabel } from "../utils/elementTypeLabels";
import { hasFileStorage } from "../utils/desktop";

interface GroupLibraryPanelProps {
  /**
   * Reports unsaved edits upward, so the screen around this panel can gate
   * leaving it. The panel is unmounted when the user leaves, which is what
   * discards the draft — there is nothing to reset here.
   */
  onDirtyChange?: (dirty: boolean) => void;
}

/** The group's members, indented the way they nest. */
function MemberList({ discs, depth = 0 }: { discs: N2DisciplineInput[]; depth?: number }) {
  return (
    <ul className={depth === 0 ? "" : "border-l border-chrome-800 pl-3"}>
      {discs.map((disc) => (
        <li key={disc.id} className="py-0.5">
          <div className="flex items-center gap-2">
            <span className="min-w-0 truncate text-sm text-chrome-200">{disc.name}</span>
            <span className="shrink-0 rounded bg-chrome-800 px-1.5 py-0.5 font-mono text-[10px] text-chrome-300">
              {elementTypeLabel(disc.type ?? "explicit")}
            </span>
          </div>
          {disc.disciplines && disc.disciplines.length > 0 && (
            <MemberList discs={disc.disciplines} depth={depth + 1} />
          )}
        </li>
      ))}
    </ul>
  );
}

/**
 * The group half of the Library screen: what a user saved out of a diagram,
 * with the drawing of each on the left and one of them opened on the right.
 *
 * Only the name and description are editable. A group's contents are edited by
 * placing it in a diagram and saving it again — a structural editor here would
 * be a second, weaker N2 canvas, and the real one is one click away.
 */
export default function GroupLibraryPanel({ onDirtyChange }: GroupLibraryPanelProps) {
  const { groups, refresh } = useGroupLibrary();
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState({ name: "", description: "" });
  const [baseline, setBaseline] = useState({ name: "", description: "" });
  const [confirmDelete, setConfirmDelete] = useState<SavedGroup | null>(null);
  const [confirmBack, setConfirmBack] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const editable = hasFileStorage();

  const visible = useMemo(() => filterGroups(groups, search), [groups, search]);
  const selected = useMemo(
    () => groups.find((g) => g.id === selectedId) ?? null,
    [groups, selectedId],
  );

  // An entry that vanished (deleted elsewhere) must not strand the pane.
  useEffect(() => {
    if (selectedId && !selected) setSelectedId(null);
  }, [selectedId, selected]);

  const dirty =
    selected !== null && (draft.name !== baseline.name || draft.description !== baseline.description);

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  const duplicateName = isDuplicateGroupName(draft.name, groups, selectedId ?? undefined);
  const canSave = editable && draft.name.trim() !== "" && !duplicateName && dirty;

  const open = (group: SavedGroup) => {
    const values = { name: group.name, description: group.description };
    setSelectedId(group.id);
    setDraft(values);
    setBaseline(values);
    setError(null);
  };

  /** Back to the list, below md where the editor has the whole width. */
  const close = () => {
    setSelectedId(null);
    setDraft({ name: "", description: "" });
    setBaseline({ name: "", description: "" });
    setError(null);
  };
  const back = () => (dirty ? setConfirmBack(true) : close());

  // Below md the two panes take turns at full width, as Home stacks its own
  const listHidden = selected ? "max-md:hidden" : "";
  const editorHidden = selected ? "" : "max-md:hidden";

  const handleSave = async () => {
    if (!canSave || !selected) return;
    const values = { name: draft.name.trim(), description: draft.description.trim() };
    try {
      await updateSavedGroupMeta(selected, values.name, values.description);
      setDraft(values);
      setBaseline(values);
      setError(null);
      await refresh();
    } catch (e) {
      console.error("Failed to save the group:", e);
      setError("Could not write the group to your library.");
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    try {
      await deleteSavedGroup(confirmDelete.id);
      setSelectedId(null);
      await refresh();
    } catch (e) {
      console.error("Failed to delete the group:", e);
      setError("Could not remove the group from your library.");
    }
    setConfirmDelete(null);
  };

  const renderPane = () => {
    if (!selected) {
      return (
        <div className="flex h-full flex-col items-center justify-center px-6 text-center text-chrome-400">
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" className="mb-3 h-12 w-12">
            <rect x="3" y="3" width="18" height="18" rx="2" strokeDasharray="4 3" />
            <rect x="6.5" y="6.5" width="5" height="5" rx="1" />
            <rect x="12.5" y="12.5" width="5" height="5" rx="1" />
          </svg>
          <p className="text-sm" data-testid="group-empty-pane">
            {groups.length === 0 ? "No saved groups yet" : "Select a group to see it"}
          </p>
          <p className="mt-1 max-w-xs text-xs">
            {editable
              ? "Select a group in a diagram and choose Save Group. Saved groups can be placed in any diagram from the + menu."
              : "Your group library needs the desktop app."}
          </p>
        </div>
      );
    }

    return (
      <div data-testid="group-pane">
        {/* Framed against the same floor the recent-diagram tiles use rather
            than cropped tight: a three-element group blown up to fill a wide
            pane reads as a poster of itself. Capped in height so the drawing
            stays a picture of the group and not the whole pane. */}
        <div
          className="mb-4 flex aspect-[4/3] max-h-64 w-full items-center justify-center overflow-hidden rounded-lg border border-chrome-700 bg-chrome-950"
          data-testid="group-detail-preview"
        >
          <GroupPreview content={selected.content} className="h-full w-full" />
        </div>

        <label htmlFor="group-name" className="mb-1 block text-sm font-medium text-chrome-300">
          Name
        </label>
        <input
          id="group-name"
          type="text"
          value={draft.name}
          onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
          disabled={!editable}
          className={`w-full rounded-md border bg-chrome-950 px-3 py-2 text-sm text-chrome-100 focus:outline-none focus:ring-1 disabled:opacity-60 ${
            duplicateName
              ? "mb-1 border-red-500/70 focus:border-red-500 focus:ring-red-500"
              : "mb-3 border-chrome-700 focus:border-accent-500 focus:ring-accent-500"
          }`}
          data-testid="group-name-input"
        />
        {duplicateName && (
          <p className="mb-3 text-xs text-red-400" data-testid="duplicate-group-name">
            Another group already goes by that name
          </p>
        )}

        <label htmlFor="group-description" className="mb-1 block text-sm font-medium text-chrome-300">
          Description <span className="font-normal text-chrome-400">(optional)</span>
        </label>
        <input
          id="group-description"
          type="text"
          value={draft.description}
          onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
          disabled={!editable}
          placeholder="e.g. Aero and structures, coupled"
          className="mb-4 w-full rounded-md border border-chrome-700 bg-chrome-950 px-3 py-2 text-sm text-chrome-100 placeholder:text-chrome-400 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500 disabled:opacity-60"
          data-testid="group-description-input"
        />

        <h4 className="mb-1 font-mono text-[10px] uppercase tracking-wide text-chrome-400">Contents</h4>
        <div className="mb-2" data-testid="group-members">
          <MemberList discs={selected.json.disciplines[0].disciplines ?? []} />
          {(selected.json.disciplines[0].disciplines ?? []).length === 0 && (
            <p className="text-xs text-chrome-400">Empty</p>
          )}
        </div>
        <p className="font-mono text-[11px] text-chrome-400" data-testid="group-connection-count">
          {selected.json.connections?.length ?? 0}{" "}
          {(selected.json.connections?.length ?? 0) === 1 ? "connection" : "connections"}
        </p>

        {error && (
          <p className="mt-2 text-xs text-red-400" data-testid="group-library-error">
            {error}
          </p>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-chrome-700 pt-4">
          <button
            onClick={handleSave}
            disabled={!canSave}
            title={editable ? "Save the changes to this group" : "Available in the desktop app"}
            className="rounded-md bg-accent-500 px-4 py-2 text-sm font-medium text-chrome-950 hover:bg-accent-400 disabled:cursor-not-allowed disabled:opacity-50"
            data-testid="save-group-meta-btn"
          >
            Save
          </button>
          <button
            onClick={() => {
              setDraft(baseline);
              setError(null);
            }}
            disabled={!dirty}
            title="Discard unsaved changes to this group"
            className="rounded-md px-3 py-2 text-sm text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100 disabled:cursor-not-allowed disabled:opacity-50"
            data-testid="revert-group-btn"
          >
            Revert
          </button>
          <button
            onClick={() => setConfirmDelete(selected)}
            disabled={!editable}
            title={editable ? "Delete this group from your library" : "Available in the desktop app"}
            className="ml-auto rounded-md px-3 py-2 text-sm text-red-400 hover:bg-red-500/15 disabled:cursor-not-allowed disabled:opacity-50"
            data-testid="delete-group-btn"
          >
            Delete
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 border-b border-chrome-700 bg-chrome-900">
        <div
          className={`flex w-full flex-wrap items-start gap-x-3 gap-y-1.5 border-chrome-700 px-5 py-2.5 md:w-1/2 md:border-r ${listHidden}`}
          data-testid="group-library-header"
        >
          <ColumnHeading title="Groups" count={visible.length} />
          <div className="flex min-w-0 flex-1 justify-end">
            <FilterSearch
              value={search}
              onChange={setSearch}
              label="Filter groups by name"
              testId="group-search"
            />
          </div>
        </div>

        <div className={`flex w-full items-start gap-2 px-5 py-2.5 md:w-1/2 ${editorHidden}`} data-testid="group-editor-header">
          {selected && (
            <button
              onClick={back}
              title="Back to the list of groups"
              className="touch-roomy -ml-2 flex h-7 items-center gap-1 rounded-md px-2 text-xs text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100 md:hidden"
              data-testid="group-library-back-btn"
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
                <path d="M15 18l-6-6 6-6" />
              </svg>
              Groups
            </button>
          )}
          <ColumnHeading title={selected ? "Group" : "Details"} />
          {dirty && (
            <span
              className="flex h-7 items-center gap-1.5 text-[11px] text-accent-300"
              data-testid="group-unsaved-indicator"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-accent-400" />
              Unsaved
            </span>
          )}
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        <div
          className={`w-full overflow-y-auto border-chrome-700 px-5 py-4 md:w-1/2 md:border-r ${listHidden}`}
          data-testid="group-library-list"
        >
          {visible.length === 0 ? (
            <div className="px-4 py-16 text-center text-sm text-chrome-400" data-testid="no-group-matches">
              {groups.length === 0 ? "Your group library is empty" : "No groups match this filter"}
              {groups.length > 0 && (
                <div>
                  <button
                    onClick={() => setSearch("")}
                    title="Clear the search and show every group"
                    className="mt-3 rounded-md px-3 py-1.5 text-xs text-accent-300 hover:bg-chrome-800"
                  >
                    Clear filter
                  </button>
                </div>
              )}
            </div>
          ) : (
            visible.map((group) => (
              <GroupCard
                key={group.id}
                group={group}
                onOpen={() => open(group)}
                selected={group.id === selectedId}
              />
            ))
          )}
        </div>

        <div className={`w-full overflow-y-auto px-5 py-4 md:w-1/2 ${editorHidden}`} data-testid="group-editor-pane">
          {renderPane()}
        </div>
      </div>

      {confirmBack && (
        <ConfirmDialog
          title="Discard changes?"
          message="This group has edits that have not been saved. Leaving now loses them."
          confirmLabel="Discard"
          onCancel={() => setConfirmBack(false)}
          onConfirm={() => {
            setConfirmBack(false);
            close();
          }}
          backdropTestId="discard-group-back-backdrop"
          confirmTestId="confirm-discard-group-back-btn"
        />
      )}

      {confirmDelete && (
        <ConfirmDialog
          title="Delete Saved Group"
          message={`This will permanently remove "${confirmDelete.name}" from your library. Diagrams it was placed in keep their copy.`}
          confirmLabel="Delete"
          onCancel={() => setConfirmDelete(null)}
          onConfirm={handleDelete}
          backdropTestId="delete-group-confirm-backdrop"
          confirmTestId="confirm-delete-group-btn"
        />
      )}
    </div>
  );
}
