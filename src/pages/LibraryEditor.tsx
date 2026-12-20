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
import { useLocation } from "react-router";
import { ConfigurationPreview } from "../components/ConfigurationEditor";
import { definitionFor, versionOf, type VersionedDefinition } from "../utils/templateMetadata";
import SelectField from "../components/SelectField";
import { FormSummary } from "../components/FormFeedback";
import TemplateFields, { useTemplateFeedback } from "../components/TemplateFields";
import type { TemplateValues } from "../components/TemplateFields";
import ConfirmDialog from "../components/ConfirmDialog";
import KindFilter, { countKinds } from "../components/KindFilter";
import type { TypeTab } from "../components/KindFilter";
import TypeTable from "../components/TypeTable";
import type { TypeRow } from "../components/TypeTable";
import FilterSearch from "../components/FilterSearch";
import {
  GroupByToggle,
  Inspector,
  InspectorBody,
  InspectorFooter,
  InspectorHeader,
  FieldLabel,
  inspectorField,
  inspectorFieldOk,
  LibraryBar,
  LibraryBarActions,
  barControl,
  PortRows,
  TableMessage,
  dangerButton,
  ghostButton,
  primaryButton,
} from "../components/LibraryParts";
import { useGroupByKind } from "../hooks/useGroupByKind";
import GroupLibraryPanel from "../components/GroupLibraryPanel";
import DiagramTypesPanel from "../components/DiagramTypesPanel";
import NativeDiagramTypes from "./TypeEditor";
import { useNativeLibraryActive } from "../hooks/useNativeLibrary";
import { useNavigation } from "../context/NavigationContext";
import { useLibraryController } from "../application/libraryReact";
import { libraryTargetRevision } from "../application/library";
import type { LibrarySection, LibraryTransition } from "../application/library";
import { templateFromDTO } from "../application/catalog";
import type { LibrarySource, TemplateDTO } from "../application/catalog";
import { EMPTY_TEMPLATE_VALUES } from "../application/templateValues";
import { canMountTypes } from "../utils/desktop";
import { formatKey } from "../utils/shortcuts";
import TemplateMetadataView from "../components/TemplateMetadataView";

/** Which part of the library is open. */
type LibraryTab = "diagram" | LibrarySection;

const DIAGRAM_TAB = { id: "diagram" as const, label: "This Diagram", title: "Show the element types this diagram defines" };
const TABS: { id: LibraryTab; label: string; title: string }[] = [
  { id: "types", label: "Element Types", title: "Show your saved element types" },
  { id: "groups", label: "Groups", title: "Show your saved groups" },
];

/** Where the Library was opened from, as `navigate(…, { state })` passes it. */
export interface LibraryLocationState {
  from?: "/diagram";
}

type CatalogEntry = { source: LibrarySource; template: TemplateDTO };
const entryKey = (entry: CatalogEntry) => `${entry.source}:${entry.template.id}`;

/**
 * Everything about types and groups in one place: the element types the open
 * diagram defines, the catalog saved for reuse, and the groups saved out of
 * diagrams.
 *
 * Opened from a diagram it starts on that diagram's types and leads back to
 * it; opened from Home it has no diagram to show and leads back there.
 *
 * The saved halves are the root Library controller's: it holds the selection
 * and the draft, asks before unsaved edits are lost, and puts every write
 * through the one queue the native Library shares. The diagram half keeps its
 * own draft, and this screen asks about it.
 */
export default function LibraryEditor() {
  const nativeActive = useNativeLibraryActive();
  const navigation = useNavigation();
  const location = useLocation();
  const { service, state } = useLibraryController(undefined, navigation);
  const cameFromDiagram = (location.state as LibraryLocationState | null)?.from === "/diagram";
  const backLabel = cameFromDiagram ? "Back to Diagram" : "Back to Home";
  const tabs = cameFromDiagram ? [DIAGRAM_TAB, ...TABS] : TABS;
  // On the phone the diagram's types have a native screen of their own.
  const [nativeTypes] = useState(() => cameFromDiagram && canMountTypes());
  const [nativeTypesActive, setNativeTypesActive] = useState(false);
  const [diagramDialogOpen, setDiagramDialogOpen] = useState(false);
  const [onDiagram, setOnDiagram] = useState(cameFromDiagram);
  const [diagramDirty, setDiagramDirty] = useState(false);
  const [grouped, toggleGrouped] = useGroupByKind();
  const [pending, setPending] = useState<(() => void) | null>(null);

  const tab: LibraryTab = onDiagram ? "diagram" : state.section;
  const { selection, typeFilter: typeTab, typeSearch: search, visibleTypes: visible, writable: editable, error } = state;
  const typeDraft = state.typeDraft;
  const draft: TemplateValues = typeDraft?.values ?? EMPTY_TEMPLATE_VALUES;
  const typesDirty = !!typeDraft?.dirty;
  const sectionDirty = state.section === "types" ? typesDirty : !!state.groupDraft?.dirty;
  const dirty = onDiagram ? diagramDirty : sectionDirty;
  const duplicateName = !!typeDraft?.duplicateName;
  const canSave = state.canSaveType;
  const feedback = useTemplateFeedback(typeDraft?.id, draft, duplicateName);
  const nameRef = useRef<HTMLInputElement>(null);
  const newButton = useRef<HTMLButtonElement>(null);
  const creating = tab === "types" && selection?.kind === "new" && !nativeActive;
  const wasCreating = useRef(false);
  useEffect(() => {
    if (creating) nameRef.current?.focus();
    else if (wasCreating.current && !selection) newButton.current?.focus();
    wasCreating.current = creating;
  }, [creating, typeDraft?.id, selection?.kind]);
  const discardDecision = state.decision?.kind === "discard" ? state.decision : null;
  const confirmDelete = state.decision?.kind === "delete" && state.decision.section === "types" ? state.decision : null;

  // Counted under the name filter alone, so each tab says what choosing it
  // would show.
  const counts = useMemo(() => {
    const query = search.trim().toLowerCase();
    return countKinds(
      state.types.data.library.filter((e) => !query || e.template.name.toLowerCase().includes(query)).map((e) => e.template),
    );
  }, [state.types, search]);
  const rows = useMemo<TypeRow[]>(
    () =>
      visible.map((entry) => ({
        key: entryKey(entry),
        template: templateFromDTO(entry.template),
        locked: entry.source === "builtin" ? "Read-only" : undefined,
      })),
    [visible],
  );

  const selected = useMemo(() => {
    if (!selection || selection.kind === "new") return null;
    const entry = state.types.data.library.find((e) => e.source === selection.kind && e.template.id === selection.id);
    return entry ? templateFromDTO(entry.template) : null;
  }, [selection, state.types]);

  const change = (intent: LibraryTransition) =>
    service.command({ kind: "transition", expectedRevision: service.getSnapshot().intentRevision, intent });
  const setSearch = (next: string) =>
    service.command({ kind: "filterTypes", filter: service.getSnapshot().typeFilter, search: next });
  const setTypeTab = (filter: TypeTab) =>
    service.command({ kind: "filterTypes", filter, search: service.getSnapshot().typeSearch });
  const setDraft = (values: TemplateValues) => {
    const d = service.getSnapshot().typeDraft;
    if (d) service.command({ kind: "editType", draftId: d.id, expectedRevision: d.revision, values });
  };
  const actOnDraft = (kind: "save" | "delete" | "duplicate" | "revert") => {
    const d = service.getSnapshot().typeDraft;
    if (d) void service.command({ kind, section: "types", draftId: d.id, expectedRevision: d.revision });
  };
  const resolve = (approve: boolean) => {
    const decision = service.getSnapshot().decision;
    if (decision) void service.command({ kind: "resolveDecision", decisionId: decision.id, approve });
  };

  /**
   * Gates a change that leaves the tab's draft behind. Within the saved halves
   * the controller asks for itself; this is for crossing to or from the
   * diagram's types, which the controller does not hold.
   */
  const guard = (next: () => void) => {
    if (dirty) setPending(() => next);
    else next();
  };
  const discardPending = () => {
    const next = pending;
    setPending(null);
    // Clear the draft first, so whatever runs next sees a clean form.
    if (!onDiagram) {
      const snapshot = service.getSnapshot();
      const d = snapshot.section === "types" ? snapshot.typeDraft : snapshot.groupDraft;
      if (d?.dirty) service.command({ kind: "revert", section: snapshot.section, draftId: d.id, expectedRevision: d.revision });
    }
    setDiagramDirty(false);
    next?.();
  };

  const selectTab = (id: LibraryTab) => {
    if (id === tab) return;
    if (id === "diagram") guard(() => setOnDiagram(true));
    else if (onDiagram) {
      guard(() => {
        setOnDiagram(false);
        change({ kind: "section", section: id });
      });
    } else change({ kind: "section", section: id });
  };
  // The controller's route guard asks about the saved halves on the way out.
  const goBack = () => {
    const leave = () => void navigation.request({ kind: "back" });
    if (onDiagram) guard(leave);
    else leave();
  };

  const openEntry = (entry: CatalogEntry) =>
    change({ kind: "selectType", target: { source: entry.source, id: entry.template.id, revision: libraryTargetRevision(entry.template) } });
  const startNew = () => change({ kind: "newType" });
  const closePane = () => change({ kind: "closeType" });

  const blockingDialog = !!(state.decision || pending || diagramDialogOpen);

  // Escape leaves for Home, unless a dialog is open or there are edits to lose.
  useEffect(() => {
    if (nativeActive || nativeTypesActive) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (creating && !blockingDialog && e.key === "Escape" && !e.isComposing) {
        e.preventDefault();
        closePane();
        return;
      }
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) return;
      if (blockingDialog) return;
      // A modifier combo is somebody else's chord — ⌘N from Home must not also
      // land here as the bare "new type" key.
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "Escape") {
        // On the type half, Escape steps back out of the editor first. The
        // group half has no such step, so it goes straight for the door —
        // through the same guard, which is what asks about unsaved edits.
        if (dirty && tab === "types") closePane();
        else goBack();
      }
      if (e.key === "n" && editable && tab === "types") {
        e.preventDefault();
        startNew();
      }
      if (e.key === "g" && tab !== "groups") toggleGrouped();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  });

  // Mounted in one place whether or not the DOM below is, so presenting does
  // not remount it and drop the native screen it just raised.
  const nativeTypesController = nativeTypes ? <NativeDiagramTypes onActiveChange={setNativeTypesActive} /> : null;
  if (nativeActive || nativeTypesActive) return <>{nativeTypesController}</>;

  const renderPane = () => {
    if (!selection) {
      return (
        <InspectorBody>
          <p className="text-sm text-chrome-300" data-testid="library-empty-pane">
            {editable ? "Select a type to view its details" : "Editing your library needs the desktop app."}
          </p>
        </InspectorBody>
      );
    }

    if (selection.kind === "builtin" && selected) {
      const tmpl = selected;
      return (
        <>
          <InspectorHeader title={tmpl.name} action={<span className="text-xs text-chrome-400">Read-only</span>} />
          <InspectorBody testId="builtin-pane">
            <TemplateMetadataView template={tmpl} testIdPrefix="builtin" showVersions={!draft.versionDefinitions} />
            <BuiltinInterface key={tmpl.id} template={tmpl} />
          </InspectorBody>
          <InspectorFooter>
            <button
              onClick={() => actOnDraft("duplicate")}
              disabled={!editable}
              title={editable ? "Make an editable copy of this built-in type" : "Available in the desktop app"}
              className={primaryButton}
              data-testid="duplicate-builtin-btn"
            >
              Duplicate to edit
            </button>
          </InspectorFooter>
        </>
      );
    }

    return (
      <>
        <InspectorHeader
          title={selection.kind === "new" ? "New Type" : typeDraft?.baseline.name ?? ""}
          unsaved={typesDirty}
          unsavedTestId="unsaved-indicator"
        />
        <InspectorBody testId="edit-pane">
          <TemplateFields key={typeDraft?.id} values={draft} onChange={setDraft} feedback={feedback} nameInputRef={nameRef} />
          {error && (
            <p role="alert" className="mt-3 text-xs text-error-400" data-testid="library-error">
              {error}
            </p>
          )}
        </InspectorBody>
        <InspectorFooter>
          <FormSummary message={feedback.summary} />
          <button
            onClick={() => { if (feedback.validate() && canSave) actOnDraft("save"); }}
            disabled={!canSave && !(editable && !state.pendingOperations.length && !state.decision && state.types.status === "ready"
              && (creating || feedback.hasPending || (typesDirty && typeDraft?.errors.length)))}
            title={
              !editable ? "Available in the desktop app" : selection.kind === "new" ? "Add this type to your library" : "Save the changes to this type"
            }
            className={primaryButton}
            data-testid="save-library-type-btn"
          >
            {selection.kind === "new" ? "Create" : "Save"}
          </button>
          <button
            onClick={() => actOnDraft("revert")}
            disabled={!typesDirty}
            title="Discard unsaved changes to this type"
            className={ghostButton}
            data-testid="revert-library-type-btn"
          >
            Revert
          </button>
          {selection.kind === "saved" && (
            <button
              onClick={() => actOnDraft("delete")}
              title="Delete this type from your library"
              className={`ml-auto ${dangerButton}`}
              data-testid="delete-library-type-btn"
            >
              Delete
            </button>
          )}
        </InspectorFooter>
      </>
    );
  };

  return (
    <>
    {nativeTypesController}
    <div className="flex h-full flex-col bg-chrome-950">
      {/* The ink runs up under the status bar; the bar itself starts below
          it. The inset is padding on a wrapper of its own, because a safe-p*
          class has to be the only padding on its edge. */}
      <div className="ink safe-pt safe-pl safe-pr shrink-0 border-b border-chrome-700 bg-chrome-900">
      <div className="touch-roomy flex h-14 items-stretch gap-9 px-6">
        <h1 className="self-center title-display text-xl text-chrome-100">Library</h1>
        {/* Text on the bar with a rule under the current one: the screen's
            sections are places, not the positions of a switch. */}
        <div role="tablist" aria-label="Library section" className="flex items-stretch gap-6">
          {tabs.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => selectTab(t.id)}
              title={t.title}
              className={`-mb-px flex items-center border-y-2 border-t-transparent text-sm font-[550] transition-colors ${
                tab === t.id
                  ? "border-b-accent-500 text-chrome-100"
                  : "border-b-transparent text-chrome-300 hover:text-chrome-100"
              }`}
              data-testid={`library-tab-${t.id}`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <button
          onClick={goBack}
          title={`${cameFromDiagram ? "Return to the diagram" : "Return to Home"}${dirty && tab === "types" ? "" : ` (${formatKey("escape")})`}`}
          className="ml-auto flex items-center gap-2 self-center rounded-md px-3 py-2 text-sm text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100"
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="h-4 w-4">
            <line x1="19" y1="12" x2="5" y2="12" />
            <polyline points="12 19 5 12 12 5" />
          </svg>
          {backLabel}
        </button>
      </div>
      </div>

      {tab === "diagram" && (
        <DiagramTypesPanel
          grouped={grouped}
          onToggleGrouped={toggleGrouped}
          guard={guard}
          onDirtyChange={setDiagramDirty}
          onDialogChange={setDiagramDialogOpen}
        />
      )}

      {tab === "groups" && <GroupLibraryPanel service={service} sharedDecisions />}

      {tab === "types" && (
        <div className="flex min-h-0 flex-1">
          <div className="flex min-w-0 flex-1 flex-col">
          <LibraryBar testId="library-header">
            <KindFilter counts={counts} typeTab={typeTab} onSelectTab={setTypeTab} controls="library-list" />
            <LibraryBarActions>
              <GroupByToggle grouped={grouped} onToggle={toggleGrouped} />
              <FilterSearch value={search} onChange={setSearch} label="Filter types by name" testId="type-search" />
            </LibraryBarActions>
          </LibraryBar>
          <div
            id="library-list"
            role="tabpanel"
            aria-labelledby={`type-tab-${typeTab}`}
            data-testid="library-list"
            className="min-h-0 min-w-0 flex-1 overflow-y-auto bg-chrome-900"
          >
            {visible.length === 0 ? (
              <TableMessage title="No types match this filter" testId="no-matches">
                <button
                  onClick={() => service.command({ kind: "filterTypes", filter: "all", search: "" })}
                  title="Clear the search and kind filter"
                  className={`mt-3 h-7 ${ghostButton} text-accent-300`}
                >
                  Clear filters
                </button>
              </TableMessage>
            ) : (
              <TypeTable
                rows={rows}
                selectedKey={selection && selection.kind !== "new" ? `${selection.kind}:${selection.id}` : null}
                onOpen={(row) => {
                  const entry = visible.find((e) => entryKey(e) === row.key);
                  if (entry) openEntry(entry);
                }}
                openLabel={(row) => `${row.locked ? "View" : "Edit"} ${row.template.name}`}
                grouped={grouped}
              />
            )}
          </div>

          </div>

          <Inspector
            label="Type editor"
            testId="editor-pane"
            bar={
              <button
                ref={newButton}
                onClick={startNew}
                disabled={!editable}
                title={editable ? "Define a new element type (N)" : "Available in the desktop app"}
                className={`${barControl} shrink-0 ${primaryButton} pointer-coarse:px-4`}
                data-testid="new-library-type-btn"
              >
                New Type
              </button>
            }
          >
            {renderPane()}
          </Inspector>
        </div>
      )}

      {confirmDelete && (
        <ConfirmDialog
          title="Delete Saved Type"
          message={`This will permanently remove "${confirmDelete.name}" from your library.`}
          confirmLabel="Delete"
          onCancel={() => resolve(false)}
          onConfirm={() => resolve(true)}
          backdropTestId="delete-library-confirm-backdrop"
          confirmTestId="confirm-delete-library-btn"
        />
      )}

      {(pending || discardDecision) && (
        <ConfirmDialog
          title="Discard changes?"
          message={`This ${(discardDecision ? discardDecision.section : tab) === "groups" ? "group" : "type"} has edits that have not been saved. Leaving now loses them.`}
          confirmLabel="Discard"
          onCancel={() => (pending ? setPending(null) : resolve(false))}
          onConfirm={() => (pending ? discardPending() : resolve(true))}
          backdropTestId="discard-changes-backdrop"
          confirmTestId="confirm-discard-btn"
        />
      )}
    </div>
    </>
  );
}

function BuiltinInterface({ template }: { template: VersionedDefinition }) {
  const [version, select] = useState(() => versionOf(template));
  const definition = definitionFor(template, version);
  return (
    <>
      {template.versionDefinitions && (
        <>
          <FieldLabel htmlFor="builtin-version">Preview version</FieldLabel>
          <SelectField
            id="builtin-version"
            value={version}
            onChange={e => select(e.target.value)}
            className={`${inspectorField} ${inspectorFieldOk}`}
          >
            {template.versions?.map(v => (
              <option key={v} value={v}>{v}{v === versionOf(template) ? " (default)" : ""}</option>
            ))}
          </SelectField>
        </>
      )}
      {definition.configuration ? (
        <ConfigurationPreview key={version} definition={definition} />
      ) : definition.inputs.length + definition.outputs.length === 0 ? (
        <p className="text-[13px] text-chrome-300" data-testid="builtin-no-ports">
          It declares no inputs or outputs.
        </p>
      ) : (
        <>
          <FieldLabel count={definition.inputs.length}>Inputs</FieldLabel>
          <PortRows values={definition.inputs} testId="builtin-inputs" />
          <FieldLabel count={definition.outputs.length}>Outputs</FieldLabel>
          <PortRows values={definition.outputs} testId="builtin-outputs" />
        </>
      )}
    </>
  );
}
