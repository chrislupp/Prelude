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

import { useEffect } from "react";
import type { N2DisciplineInput } from "mdo-n2";
import { FormSummary, Required, useFormFeedback } from "./FormFeedback";
import GroupPreview from "./GroupPreview";
import ConfirmDialog from "./ConfirmDialog";
import FilterSearch from "./FilterSearch";
import {
  FieldLabel,
  Inspector,
  InspectorBody,
  InspectorFooter,
  InspectorHeader,
  LibraryBar,
  LibraryBarActions,
  barRow,
  TableMessage,
  dangerButton,
  ghostButton,
  inspectorField,
  inspectorFieldBad,
  inspectorFieldOk,
  primaryButton,
} from "./LibraryParts";
import { useLibraryController } from "../application/libraryReact";
import { libraryTargetRevision } from "../application/library";
import type { LibraryService, GroupValues } from "../application/library";
import type { SavedGroup } from "../utils/savedGroups";
import { TypeName } from "./TypeBadge";

interface GroupLibraryPanelProps {
  /**
   * The Library's controller, when the screen around this panel has one. It
   * holds the selection, the draft, and the questions about unsaved edits, and
   * every write goes through its queue, so this panel and the rest of the
   * screen cannot write over each other. Without one the panel uses the root's, or
   * its own where there is none.
   */
  service?: LibraryService;
  /** True when the screen around this panel shows the controller's "discard changes?" question itself. */
  sharedDecisions?: boolean;
  /**
   * Runs the opening of another row. The controller already asks before a
   * dirty form is replaced; this is for a screen that has a question of its
   * own to put first. Without one the change simply runs.
   */
  guard?: (change: () => void) => void;
  /** Reports unsaved edits upward. Notification only: the controller is what guards them. */
  onDirtyChange?: (dirty: boolean) => void;
}

/** The group's members as ruled rows, indented the way they nest. */
function MemberRows({ discs, depth = 1 }: { discs: N2DisciplineInput[]; depth?: number }) {
  return (
    <>
      {discs.map((disc) => (
        <li key={disc.id} className="contents">
          <div
            className="flex h-[30px] items-center justify-between gap-3 border-b border-chrome-700 text-[13px] text-chrome-200"
            style={{ paddingLeft: `${depth * 1.125}rem` }}
          >
            <TypeName type={disc.type ?? "explicit"} label={disc.name} />
            <span className="shrink-0 text-xs capitalize text-chrome-400">{disc.type ?? "explicit"}</span>
          </div>
          {disc.disciplines && disc.disciplines.length > 0 && (
            <ul className="contents">
              <MemberRows discs={disc.disciplines} depth={depth + 1} />
            </ul>
          )}
        </li>
      ))}
    </>
  );
}

const COLS =
  "grid items-center gap-x-4 px-6 grid-cols-[4.75rem_minmax(0,1fr)_4.5rem] lg:grid-cols-[4.75rem_minmax(0,1fr)_minmax(0,1.6fr)_4.5rem_6rem]";
const heading = "label-section text-chrome-400";

/**
 * The group half of the Library screen: what a user saved out of a diagram,
 * as a table that leads each row with the group's drawing, and one of them
 * opened in the inspector on the right.
 *
 * Only the name and description are editable. A group's contents are edited by
 * placing it in a diagram and saving it again — a structural editor here would
 * be a second, weaker N2 canvas, and the real one is one click away.
 */
export default function GroupLibraryPanel({
  service: injected,
  sharedDecisions = false,
  guard = (change) => change(),
  onDirtyChange,
}: GroupLibraryPanelProps) {
  const { service, state } = useLibraryController(injected);
  const { groupSearch: search, groupSelection: selectedId, visibleGroups: visible, writable: editable, error } = state;
  const groups = state.groups.data.groups;
  const selected = state.selectedGroup;
  const draft = state.groupDraft?.values ?? { name: "", description: "" };
  const baseline = state.groupDraft?.baseline ?? draft;
  const dirty = !!state.groupDraft?.dirty;
  const duplicateName = !!state.groupDraft?.duplicateName;
  const canSave = state.canSaveGroup;
  const feedback = useFormFeedback(state.groupDraft?.id, {
    "group-name": !draft.name.trim() ? "Enter a group name." : duplicateName ? "Another group already goes by that name. Choose another name." : undefined,
  });
  const confirmDelete = state.decision?.kind === "delete" && state.decision.section === "groups" ? state.decision : null;
  const confirmDiscard = !sharedDecisions && state.decision?.kind === "discard" && state.decision.section === "groups";

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  // On its own, with no screen around it to choose the section, the panel is
  // the group section.
  useEffect(() => {
    if (!injected && state.section !== "groups") {
      service.command({
        kind: "transition",
        expectedRevision: service.getSnapshot().intentRevision,
        intent: { kind: "section", section: "groups" },
      });
    }
  }, [service, injected, state.section]);

  const setSearch = (next: string) => service.command({ kind: "searchGroups", search: next });
  const setDraft = (values: GroupValues) => {
    const d = service.getSnapshot().groupDraft;
    if (d) service.command({ kind: "editGroup", draftId: d.id, expectedRevision: d.revision, values });
  };
  const actOnDraft = (kind: "save" | "delete" | "revert") => {
    const d = service.getSnapshot().groupDraft;
    if (d) void service.command({ kind, section: "groups", draftId: d.id, expectedRevision: d.revision });
  };
  const resolve = (approve: boolean) => {
    const decision = service.getSnapshot().decision;
    if (decision) void service.command({ kind: "resolveDecision", decisionId: decision.id, approve });
  };

  // The controller asks before a dirty form is replaced, and lets the change
  // through once the answer is to discard.
  const open = (group: SavedGroup) =>
    guard(() => {
      service.command({
        kind: "transition",
        expectedRevision: service.getSnapshot().intentRevision,
        intent: { kind: "selectGroup", target: { id: group.id, source: "saved", revision: libraryTargetRevision(group) } },
      });
    });

  const handleSave = () => { if (feedback.validate() && canSave) actOnDraft("save"); };
  const handleDelete = () => resolve(true);

  const renderPane = () => {
    if (!selected) {
      return (
        <InspectorBody>
          <p className="text-sm text-chrome-300" data-testid="group-empty-pane">
            {!editable ? "Your group library needs the desktop app." : groups.length === 0
              ? "Select a group in a diagram and choose Save Group."
              : "Select a group to see it"}
          </p>
        </InspectorBody>
      );
    }

    const members = selected.json.disciplines[0].disciplines ?? [];
    const connections = selected.json.connections?.length ?? 0;
    // Everything inside at any depth, as the table counts it.
    const inside = selected.elementCount - 1;
    return (
      <>
        {/* The drawing leads, on the inspector's own floor — the page color the
            preview is rendered against — at a fixed height, so it stays a
            picture of the group and not the whole pane. */}
        <div
          className="flex h-60 shrink-0 items-center justify-center overflow-hidden border-b border-chrome-700 p-3"
          data-testid="group-detail-preview"
        >
          <GroupPreview content={selected.content} className="h-full w-full" />
        </div>
        <InspectorHeader title={baseline.name} unsaved={dirty} unsavedTestId="group-unsaved-indicator" />
        <InspectorBody testId="group-pane">
          <FieldLabel htmlFor="group-name">Name<Required /></FieldLabel>
          <input
            required {...feedback.field("group-name")}
            type="text"
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            disabled={!editable}
            className={`${inspectorField} ${feedback.message("group-name") ? inspectorFieldBad : inspectorFieldOk}`}
            data-testid="group-name-input"
          />
          {feedback.error("group-name", "duplicate-group-name")}

          <FieldLabel htmlFor="group-description">Description</FieldLabel>
          <input
            id="group-description"
            type="text"
            value={draft.description}
            onChange={(e) => setDraft({ ...draft, description: e.target.value })}
            disabled={!editable}
            placeholder="e.g. Aero and structures, coupled"
            className={`${inspectorField} ${inspectorFieldOk}`}
            data-testid="group-description-input"
          />

          <FieldLabel count={
            <span data-testid="group-connection-count">
              {inside} {inside === 1 ? "element" : "elements"} · {connections}{" "}
              {connections === 1 ? "connection" : "connections"}
            </span>
          }>Contents</FieldLabel>
          {members.length === 0 ? (
            <p className="border-y border-chrome-700 py-1.5 text-[13px] text-chrome-400" data-testid="group-members">
              Empty
            </p>
          ) : (
            <ul className="block border-t border-chrome-700" data-testid="group-members">
              <MemberRows discs={members} depth={0} />
            </ul>
          )}

          {error && (
            <p role="alert" className="mt-3 text-xs text-error-400" data-testid="group-library-error">
              {error}
            </p>
          )}
        </InspectorBody>
        <InspectorFooter>
          <FormSummary message={feedback.summary} />
          <button
            onClick={handleSave}
            disabled={!canSave && !(dirty && editable && !state.pendingOperations.length && !state.decision && state.groupDraft?.errors.length)}
            title={editable ? "Save the changes to this group" : "Available in the desktop app"}
            className={primaryButton}
            data-testid="save-group-meta-btn"
          >
            Save
          </button>
          <button
            onClick={() => actOnDraft("revert")}
            disabled={!dirty}
            title="Discard unsaved changes to this group"
            className={ghostButton}
            data-testid="revert-group-btn"
          >
            Revert
          </button>
          <button
            onClick={() => actOnDraft("delete")}
            disabled={!editable}
            title={editable ? "Delete this group from your library" : "Available in the desktop app"}
            className={`ml-auto ${dangerButton}`}
            data-testid="delete-group-btn"
          >
            Delete
          </button>
        </InspectorFooter>
      </>
    );
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">
        <LibraryBar testId="group-library-header">
          <h2 className={`flex ${barRow} shrink-0 items-center gap-1.5 text-[13px] font-[550] text-chrome-100`}>
            Saved groups
            <span className="font-mono text-[11px] font-medium tabular-nums text-chrome-400" data-testid="group-count">
              {visible.length}
            </span>
          </h2>
          <LibraryBarActions>
            <FilterSearch value={search} onChange={setSearch} label="Filter groups by name" testId="group-search" />
          </LibraryBarActions>
        </LibraryBar>
        <div className="min-h-0 min-w-0 flex-1 overflow-y-auto bg-chrome-900" data-testid="group-library-list">
          {visible.length === 0 ? (
            <TableMessage
              title={groups.length === 0 ? "Your group library is empty" : "No groups match this filter"}
              testId="no-group-matches"
            >
              {groups.length > 0 && (
                <button
                  onClick={() => setSearch("")}
                  title="Clear the search and show every group"
                  className={`mt-3 h-7 ${ghostButton} text-accent-300`}
                >
                  Clear filter
                </button>
              )}
            </TableMessage>
          ) : (
            <div role="table" aria-label="Saved groups">
              <div role="row" className={`sticky top-0 z-10 h-8 border-b border-chrome-700 bg-chrome-900 ${COLS}`}>
                <span role="columnheader">
                  <span className="sr-only">Drawing</span>
                </span>
                <span role="columnheader" className={heading}>Name</span>
                <span role="columnheader" className={`hidden lg:block ${heading}`}>Description</span>
                <span role="columnheader" className={`text-right ${heading}`}>Elements</span>
                <span role="columnheader" className={`hidden text-right lg:block ${heading}`}>Connections</span>
              </div>
              {visible.map((group) => {
                const current = group.id === selectedId;
                return (
                  <div
                    key={group.id}
                    role="row"
                    aria-selected={current}
                    data-testid={`group-row-${group.id}`}
                    className={`relative h-[60px] border-b border-chrome-800 transition-colors ${COLS} ${
                      current ? "bg-accent-500/10" : "hover:bg-chrome-950"
                    }`}
                  >
                    <span role="cell" className="flex h-[46px] items-center justify-center overflow-hidden border border-chrome-700 bg-chrome-950">
                      {/* Cropped to the group: at this size a shared scale would
                          leave a small group as a speck in its tile. */}
                      <GroupPreview content={group.content} crop className="h-full w-full" />
                    </span>
                    <span role="cell" className="flex min-w-0">
                      <button
                        onClick={() => open(group)}
                        aria-label={`Open ${group.name}`}
                        title={`Show the details of ${group.name}`}
                        aria-current={current ? "true" : undefined}
                        className="min-w-0 truncate text-left text-sm font-semibold text-chrome-100 outline-none after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-accent-500"
                      >
                        {group.name}
                      </button>
                    </span>
                    <span role="cell" className="hidden truncate text-[13px] text-chrome-300 lg:block">
                      {group.description || <span className="text-chrome-400">—</span>}
                    </span>
                    <span role="cell" className="text-right font-mono text-xs tabular-nums text-chrome-300">
                      {group.elementCount - 1}
                    </span>
                    <span role="cell" className="hidden text-right font-mono text-xs tabular-nums text-chrome-300 lg:block">
                      {group.json.connections?.length ?? 0}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        </div>

        <Inspector label="Group details" testId="group-editor-pane">
          {renderPane()}
        </Inspector>
      </div>

      {confirmDiscard && (
        <ConfirmDialog
          title="Discard changes?"
          message="This group has edits that have not been saved. Leaving now loses them."
          confirmLabel="Discard"
          onCancel={() => resolve(false)}
          onConfirm={() => resolve(true)}
          backdropTestId="discard-group-back-backdrop"
          confirmTestId="confirm-discard-group-back-btn"
        />
      )}

      {confirmDelete && (
        <ConfirmDialog
          title="Delete Saved Group"
          message={`This will permanently remove "${confirmDelete.name}" from your library. Diagrams it was placed in keep their copy.`}
          confirmLabel="Delete"
          onCancel={() => resolve(false)}
          onConfirm={handleDelete}
          backdropTestId="delete-group-confirm-backdrop"
          confirmTestId="confirm-delete-group-btn"
        />
      )}
    </div>
  );
}
