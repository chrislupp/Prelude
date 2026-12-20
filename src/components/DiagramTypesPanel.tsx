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

import { useState, useEffect, useMemo, useRef } from "react";
import type { N2Template } from "mdo-n2";
import { useDiagram } from "../context/DiagramContext";
import { FormSummary } from "./FormFeedback";
import TemplateFields, {
  useTemplateFeedback,
  EMPTY_TEMPLATE_VALUES,
  isDuplicateTemplateName,
  sameTemplateValues,
  templateValues,
  templateValuesMetadata,
  trimTemplateValues,
} from "./TemplateFields";
import type { TemplateValues } from "./TemplateFields";
import ConfirmDialog from "./ConfirmDialog";
import { libraryMutations } from "../application/libraryMutations";
import { projectInstance, affectedConnections, managesInterface } from "../utils/configuredElements";
import type { Resolved } from "../utils/configuration";
import { versionDefinitionsError } from "../utils/templateMetadata";
import { walkElements } from "../utils/elementTree";
import { templateDTO } from "../application/catalog";
import KindFilter, { countKinds } from "./KindFilter";
import type { TypeTab } from "./KindFilter";
import TypeTable from "./TypeTable";
import type { TypeRow } from "./TypeTable";
import FilterSearch from "./FilterSearch";
import {
  GroupByToggle,
  Inspector,
  InspectorBody,
  InspectorFooter,
  InspectorHeader,
  LibraryBar,
  LibraryBarActions,
  barControl,
  TableMessage,
  dangerButton,
  ghostButton,
  primaryButton,
} from "./LibraryParts";
import { useTemplateLibrary } from "../hooks/useTemplateLibrary";

/** How long a freshly added row keeps its highlight. */
const FLASH_MS = 1800;


/** One walk of the element tree yields every type's instance count. */
function countInstances(disciplines: { templateId?: string; children: any[] }[]): Map<string, number> {
  const counts = new Map<string, number>();
  const walk = (elems: { templateId?: string; children: any[] }[]) => {
    for (const el of elems) {
      if (el.templateId) counts.set(el.templateId, (counts.get(el.templateId) ?? 0) + 1);
      walk(el.children);
    }
  };
  walk(disciplines);
  return counts;
}

/** What the inspector is showing. */
type Selection = { kind: "type"; id: string } | { kind: "new" } | null;

interface DiagramTypesPanelProps {
  /** Whether the table is grouped by kind; shared with the Element Types tab. */
  grouped: boolean;
  onToggleGrouped: () => void;
  /**
   * Runs a change that would drop the form's contents, asking first when it
   * holds unsaved edits. The screen owns the question so that leaving the tab
   * and picking another row ask it the same way.
   */
  guard: (change: () => void) => void;
  /** Reports unsaved edits upward, so the screen can gate leaving. */
  onDirtyChange?: (dirty: boolean) => void;
  /**
   * Told whenever the panel's confirmation opens or closes, so the screen
   * around it can keep Escape for the dialog instead of leaving.
   */
  onDialogChange?: (open: boolean) => void;
}

/**
 * The element types the open diagram defines, as the Library's "This Diagram"
 * tab: the same table and inspector as the saved types beside it, since they
 * are one idea in two places. What differs is what a type is attached to —
 * here it counts the elements that use it, and removing it unlinks them.
 */
export default function DiagramTypesPanel({
  grouped,
  onToggleGrouped,
  guard,
  onDirtyChange,
  onDialogChange,
}: DiagramTypesPanelProps) {
  const { n2Data, addTemplate, updateTemplate, removeTemplate } = useDiagram();
  const { savedIds } = useTemplateLibrary();
  const [typeTab, setTypeTab] = useState<TypeTab>("all");
  const [search, setSearch] = useState("");
  const [selection, setSelection] = useState<Selection>(null);
  const [draft, setDraft] = useState<TemplateValues>(EMPTY_TEMPLATE_VALUES);
  const [baseline, setBaseline] = useState<TemplateValues>(EMPTY_TEMPLATE_VALUES);
  const [confirmDelete, setConfirmDelete] = useState<{ id: string; name: string; instanceCount: number } | null>(null);
  const [newTemplateId, setNewTemplateId] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  const templates = n2Data?.templates ?? [];
  const disciplines = n2Data?.disciplines ?? [];
  const instanceCounts = useMemo(() => countInstances(disciplines), [disciplines]);

  const selected = selection?.kind === "type" ? templates.find((t) => t.id === selection.id) ?? null : null;

  // A type that vanished (undone, or removed elsewhere) must not strand the form.
  const vanished = selection?.kind === "type" && !selected;
  useEffect(() => {
    if (!vanished) return;
    setSelection(null);
    setDraft(EMPTY_TEMPLATE_VALUES);
    setBaseline(EMPTY_TEMPLATE_VALUES);
  }, [vanished]);

  const dirty = selection !== null && !vanished && !sameTemplateValues(draft, baseline);
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  const dialogOpen = confirmDelete !== null;
  useEffect(() => {
    onDialogChange?.(dialogOpen);
  }, [dialogOpen, onDialogChange]);

  const query = search.trim().toLowerCase();
  const named = templates.filter((t) => !query || t.name.toLowerCase().includes(query));
  const visible = named.filter((t) => typeTab === "all" || t.type === typeTab);
  const counts = countKinds(named);
  const rows: TypeRow[] = visible.map((template) => ({
    key: template.id,
    template,
    used: instanceCounts.get(template.id) ?? 0,
    isNew: newTemplateId === template.id,
  }));

  const otherNames = templates.filter((t) => t.id !== selected?.id).map((t) => t.name);
  const duplicateName = isDuplicateTemplateName(draft.name, otherNames);
  const changes = new Map<string, Resolved>();
  let conflict: string | undefined;
  if (dirty && selected && !versionDefinitionsError(draft) && (managesInterface(selected) || managesInterface(draft))) {
    for (const {el} of walkElements(disciplines)) {
      if (el.templateId !== selected.id) continue;
      const { result: resolved } = projectInstance(el, selected, draft);
      if (resolved.errors.length) { conflict = el.id + " — " + resolved.errors[0]; break; }
      changes.set(el.id, resolved);
    }
  }
  const affected = n2Data && changes.size ? affectedConnections(n2Data, changes) : [];
  const feedback = useTemplateFeedback(selection, draft, duplicateName, conflict);
  const canSave = draft.name.trim() !== "" && !duplicateName && dirty;

  const show = (next: Selection, values: TemplateValues) => {
    setSelection(next);
    setDraft(values);
    setBaseline(values);
  };

  const open = (template: N2Template) => guard(() => show({ kind: "type", id: template.id }, templateValues(template)));
  const startNew = () =>
    guard(() => {
      show({ kind: "new" }, EMPTY_TEMPLATE_VALUES);
      // The form is already on screen when a second N arrives, so focus is
      // what says the key did something.
      requestAnimationFrame(() => nameRef.current?.focus());
    });

  // N defines a new type, unless a dialog is open or a field has the keys.
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) return;
      if (dialogOpen) return;
      // Modifier combos belong to the chords, not to the single-key shortcuts.
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "n") startNew();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  });

  // Bring a freshly added type into view in the table and flash it.
  useEffect(() => {
    if (!newTemplateId) return;
    const row = listRef.current?.querySelector<HTMLElement>(
      `[data-template-id="${CSS.escape(newTemplateId)}"]`,
    );
    row?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    const timer = window.setTimeout(() => setNewTemplateId(null), FLASH_MS);
    return () => window.clearTimeout(timer);
  }, [newTemplateId]);

  const handleSave = () => {
    if (!feedback.validate() || !canSave || !selection) return;
    const values = trimTemplateValues(draft);
    if (selection.kind === "new") {
      const id = addTemplate(values.name, values.type, values.inputs, values.outputs, templateValuesMetadata(values));
      if (id) {
        setNewTemplateId(id);
        show({ kind: "type", id }, values);
      } else {
        show(null, EMPTY_TEMPLATE_VALUES);
      }
    } else {
      updateTemplate(selection.id, values.name, values.type, values.inputs, values.outputs, templateValuesMetadata(values));
      show(selection, values);
    }
  };

  const remove = (id: string) => {
    removeTemplate(id);
    if (selection?.kind === "type" && selection.id === id) show(null, EMPTY_TEMPLATE_VALUES);
  };

  const handleRemoveClick = (id: string, name: string) => {
    const instanceCount = instanceCounts.get(id) ?? 0;
    if (instanceCount > 0) setConfirmDelete({ id, name, instanceCount });
    else remove(id);
  };

  // Through the queue every other library write takes, which also refreshes
  // the catalog so the button can switch to "In library". A write that does
  // not happen still rejects, as the direct save did.
  const handleSaveToLibrary = async (template: N2Template) => {
    const outcome = await libraryMutations.execute({ kind: "storeDiagramType", template: templateDTO(template) });
    if (outcome.status !== "written" && outcome.status !== "written-refresh-failed") throw new Error(outcome.error ?? undefined);
  };

  const clearFilters = () => {
    setSearch("");
    setTypeTab("all");
  };

  const renderPane = () => {
    if (!selection || vanished) {
      return (
        <InspectorBody>
          <p className="text-sm text-chrome-300" data-testid="diagram-empty-pane">Select a type to edit it</p>
        </InspectorBody>
      );
    }

    const used = selected ? instanceCounts.get(selected.id) ?? 0 : 0;
    const inLibrary = selected ? savedIds.has(selected.id) : false;
    return (
      <>
        <InspectorHeader
          title={selected ? baseline.name : "New Type"}
          unsaved={dirty}
          unsavedTestId="diagram-unsaved-indicator"
          action={
            selected && (
              <button
                onClick={() => handleSaveToLibrary(selected)}
                // What is written is the type as the diagram holds it, so an
                // unsaved edit would be left behind without a word.
                disabled={dirty}
                title={
                  dirty
                    ? "Save your changes to the diagram first"
                    : inLibrary
                      ? "Update the copy in your library"
                      : "Save this type to your library"
                }
                className={`-mr-2 h-7 shrink-0 ${ghostButton} ${inLibrary ? "text-accent-300" : ""}`}
                data-testid="save-type-btn"
              >
                {inLibrary ? "In library" : "Save to library"}
              </button>
            )
          }
        />
        <InspectorBody testId="diagram-edit-pane">
          {conflict && <p role="alert" className="text-xs text-error-400">{conflict}</p>}
          {!!affected.length && <p role="status" className="break-words text-xs text-warning-400">Saving will {managesInterface(draft) ? "pause" : "remove"} {affected.join(", ")}.</p>}
          <TemplateFields key={selected?.id ?? "new"} values={draft} onChange={setDraft} feedback={feedback} nameInputRef={nameRef} />
        </InspectorBody>
        <InspectorFooter>
          <FormSummary message={feedback.summary} />
          {selected && (
            <span className="text-xs text-chrome-400" data-testid="type-instances">
              {used === 0 ? "Not used yet" : `Used by ${used} ${used === 1 ? "element" : "elements"}`}
            </span>
          )}
          <button
            onClick={handleSave}
            disabled={!dirty && !feedback.hasPending && selection.kind !== "new"}
            title={selected ? "Save the changes to this type" : "Add this type to the diagram"}
            className={primaryButton}
            data-testid="save-diagram-type-btn"
          >
            {selected ? "Save" : "Create"}
          </button>
          <button
            onClick={() => setDraft(baseline)}
            disabled={!dirty}
            title="Discard unsaved changes to this type"
            className={ghostButton}
            data-testid="revert-diagram-type-btn"
          >
            Revert
          </button>
          {selected && (
            <button
              onClick={() => handleRemoveClick(selected.id, selected.name)}
              title={`Remove ${selected.name} from the diagram`}
              className={`ml-auto ${dangerButton}`}
              data-testid="remove-from-diagram-btn"
            >
              Remove
            </button>
          )}
        </InspectorFooter>
      </>
    );
  };

  return (
    <>
      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">
          <LibraryBar testId="diagram-header">
            <KindFilter counts={counts} typeTab={typeTab} onSelectTab={setTypeTab} controls="diagram-list" />
            <LibraryBarActions>
              <GroupByToggle grouped={grouped} onToggle={onToggleGrouped} />
              <FilterSearch value={search} onChange={setSearch} label="Filter types by name" testId="type-search" />
            </LibraryBarActions>
          </LibraryBar>
          {/* The types this diagram defines. Placing an element from the library
              lands a copy here on its own, so nothing has to be added up front. */}
          <div
            id="diagram-list"
            role="tabpanel"
            aria-labelledby={`type-tab-${typeTab}`}
            ref={listRef}
            data-testid="diagram-list"
            className="min-h-0 min-w-0 flex-1 overflow-y-auto bg-chrome-900"
          >
            {templates.length === 0 ? (
              <TableMessage
                title="No custom types in this diagram"
                testId="empty-state"
              />
            ) : visible.length === 0 ? (
              <TableMessage
                title="No types match this filter"
                testId="no-matches"
              >
                <button
                  onClick={clearFilters}
                  title="Clear the search and kind filter"
                  className={`mt-3 h-7 ${ghostButton} text-accent-300`}
                >
                  Clear filters
                </button>
              </TableMessage>
            ) : (
              <TypeTable
                rows={rows}
                selectedKey={selection?.kind === "type" ? selection.id : null}
                onOpen={(row) => open(row.template)}
                openLabel={(row) => `Edit ${row.template.name}`}
                grouped={grouped}
                showUsed
              />
            )}
          </div>

        </div>

        <Inspector
          label="Type editor"
          testId="diagram-editor-pane"
          bar={
            <button
              onClick={startNew}
              title="Define a new element type in this diagram (N)"
              className={`${barControl} shrink-0 ${primaryButton} pointer-coarse:px-4`}
              data-testid="add-type-btn"
            >
              New Type
            </button>
          }
        >
          {renderPane()}
        </Inspector>
      </div>

      {confirmDelete && (
        <ConfirmDialog
          title="Remove Type"
          message={`This will unlink ${confirmDelete.instanceCount} ${confirmDelete.instanceCount === 1 ? "element" : "elements"} from "${confirmDelete.name}". The elements will keep their current values but become independent.`}
          confirmLabel="Remove"
          onCancel={() => setConfirmDelete(null)}
          onConfirm={() => {
            remove(confirmDelete.id);
            setConfirmDelete(null);
          }}
          backdropTestId="delete-confirm-backdrop"
          confirmTestId="confirm-delete-btn"
        />
      )}
    </>
  );
}
