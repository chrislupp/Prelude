// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useState, useEffect, useMemo } from "react";
import { useLocation, useNavigate } from "react-router";
import TemplateFields, {
  EMPTY_TEMPLATE_VALUES,
  isDuplicateTemplateName,
  sameTemplateValues,
  templateTypeLabel,
  templateValues,
  templateValuesMetadata,
  trimTemplateValues,
} from "../components/TemplateFields";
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
import { useTemplateLibrary, filterLibrary } from "../hooks/useTemplateLibrary";
import type { LibraryEntry } from "../hooks/useTemplateLibrary";
import {
  updateSavedTemplate,
  createSavedTemplate,
  deleteSavedTemplate,
  duplicateTemplateToLibrary,
} from "../utils/savedTemplates";
import { hasFileStorage } from "../utils/desktop";
import { formatKey } from "../utils/shortcuts";
import { N2Template } from "mdo-n2";
import { setTemplateMetadata } from "../utils/templateMetadata";
import TemplateMetadataView from "../components/TemplateMetadataView";
import { TypeName } from "../components/TypeBadge";

/** Which part of the library is open. */
type LibraryTab = "diagram" | "types" | "groups";

const DIAGRAM_TAB = { id: "diagram" as const, label: "This Diagram", title: "Show the element types this diagram defines" };
const TABS: { id: LibraryTab; label: string; title: string }[] = [
  { id: "types", label: "Element Types", title: "Show your saved element types" },
  { id: "groups", label: "Groups", title: "Show your saved groups" },
];

/** Where the Library was opened from, as `navigate(…, { state })` passes it. */
export interface LibraryLocationState {
  from?: "/diagram";
}

/** What the right pane is showing. */
type Selection =
  | { kind: "saved"; id: string }
  | { kind: "builtin"; id: string }
  | { kind: "new" }
  | null;


/**
 * Everything about types and groups in one place: the element types the open
 * diagram defines, the catalog saved for reuse, and the groups saved out of
 * diagrams.
 *
 * Opened from a diagram it starts on that diagram's types and leads back to
 * it; opened from Home it has no diagram to show and leads back there.
 */
export default function LibraryEditor() {
  const navigate = useNavigate();
  const location = useLocation();
  const cameFromDiagram = (location.state as LibraryLocationState | null)?.from === "/diagram";
  const backTo = cameFromDiagram ? "/diagram" : "/";
  const backLabel = cameFromDiagram ? "Back to Diagram" : "Back to Home";
  const tabs = cameFromDiagram ? [DIAGRAM_TAB, ...TABS] : TABS;
  const [diagramDialogOpen, setDiagramDialogOpen] = useState(false);
  const { savedTemplates, library, refresh } = useTemplateLibrary();
  const [typeTab, setTypeTab] = useState<TypeTab>("all");
  const [search, setSearch] = useState("");
  const [selection, setSelection] = useState<Selection>(null);
  const [draft, setDraft] = useState<TemplateValues>(EMPTY_TEMPLATE_VALUES);
  const [baseline, setBaseline] = useState<TemplateValues>(EMPTY_TEMPLATE_VALUES);
  const [tab, setTab] = useState<LibraryTab>(cameFromDiagram ? "diagram" : "types");
  const [groupsDirty, setGroupsDirty] = useState(false);
  const [diagramDirty, setDiagramDirty] = useState(false);
  const [grouped, toggleGrouped] = useGroupByKind();
  const [confirmDeleteId, setConfirmDeleteId] = useState<{ id: string; name: string } | null>(null);
  const [pending, setPending] = useState<(() => void) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const editable = hasFileStorage();

  const visible = useMemo(() => filterLibrary(library, typeTab, search), [library, typeTab, search]);
  // Counted under the name filter alone, so each tab says what choosing it
  // would show.
  const counts = useMemo(
    () => countKinds(filterLibrary(library, "all", search).map((e) => e.template)),
    [library, search],
  );
  const rows = useMemo<TypeRow[]>(
    () =>
      visible.map((entry) => ({
        key: `${entry.source}:${entry.template.id}`,
        template: entry.template,
        locked: entry.source === "builtin" ? "Read-only" : undefined,
      })),
    [visible],
  );

  const selected = useMemo<LibraryEntry | null>(() => {
    if (!selection || selection.kind === "new") return null;
    return library.find((e) => e.source === selection.kind && e.template.id === selection.id) ?? null;
  }, [selection, library]);

  // A saved entry that vanished (deleted elsewhere) must not strand the pane.
  useEffect(() => {
    if (selection && selection.kind !== "new" && !selected) setSelection(null);
  }, [selection, selected]);

  const typesDirty = selection !== null && !sameTemplateValues(draft, baseline);
  const dirty = tab === "types" ? typesDirty : tab === "groups" ? groupsDirty : diagramDirty;

  const otherNames = useMemo(
    () =>
      savedTemplates
        .filter((t) => !(selection?.kind === "saved" && t.id === selection.id))
        .map((t) => t.name),
    [savedTemplates, selection],
  );
  const duplicateName = isDuplicateTemplateName(draft.name, otherNames);
  const canSave = editable && draft.name.trim() !== "" && !duplicateName && typesDirty;

  /** Selection changes are gated so a dirty draft is never silently dropped. */
  const guard = (change: () => void) => {
    if (dirty) setPending(() => change);
    else change();
  };

  const openEntry = (entry: LibraryEntry) =>
    guard(() => {
      const values = templateValues(entry.template);
      setSelection({ kind: entry.source, id: entry.template.id });
      setDraft(values);
      setBaseline(values);
      setError(null);
    });

  const startNew = () =>
    guard(() => {
      setSelection({ kind: "new" });
      setDraft(EMPTY_TEMPLATE_VALUES);
      setBaseline(EMPTY_TEMPLATE_VALUES);
      setError(null);
    });

  const closePane = () =>
    guard(() => {
      setSelection(null);
      setDraft(EMPTY_TEMPLATE_VALUES);
      setBaseline(EMPTY_TEMPLATE_VALUES);
      setError(null);
    });

  const handleSave = async () => {
    if (!canSave || !selection) return;
    const values = trimTemplateValues(draft);
    try {
      if (selection.kind === "saved") {
        const tmpl = new N2Template(selection.id, values.name, values.type);
        tmpl.inputs = [...values.inputs];
        tmpl.outputs = [...values.outputs];
        setTemplateMetadata(tmpl, templateValuesMetadata(values));
        await updateSavedTemplate(tmpl);
        setDraft(values);
        setBaseline(values);
      } else {
        const created = await createSavedTemplate(values, savedTemplates);
        setSelection({ kind: "saved", id: created.id });
        setDraft(values);
        setBaseline(values);
      }
      setError(null);
      await refresh();
    } catch (e) {
      console.error("Failed to save the type:", e);
      setError("Could not write the type to your library.");
    }
  };

  const handleDelete = async () => {
    if (!confirmDeleteId) return;
    try {
      await deleteSavedTemplate(confirmDeleteId.id);
      setSelection(null);
      setDraft(EMPTY_TEMPLATE_VALUES);
      setBaseline(EMPTY_TEMPLATE_VALUES);
      await refresh();
    } catch (e) {
      console.error("Failed to delete the type:", e);
      setError("Could not remove the type from your library.");
    }
    setConfirmDeleteId(null);
  };

  const handleDuplicate = async (template: N2Template) => {
    try {
      const copy = await duplicateTemplateToLibrary(template, savedTemplates);
      await refresh();
      if (copy) {
        const values = templateValues(copy);
        setSelection({ kind: "saved", id: copy.id });
        setDraft(values);
        setBaseline(values);
      }
    } catch (e) {
      console.error("Failed to duplicate the type:", e);
      setError("Could not copy the type into your library.");
    }
  };

  // Escape leaves for Home, unless a dialog is open or there are edits to lose.
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) return;
      if (confirmDeleteId || pending || diagramDialogOpen) return;
      // A modifier combo is somebody else's chord — ⌘N from Home must not also
      // land here as the bare "new type" key.
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "Escape") {
        // On the type half, Escape steps back out of the editor first. The
        // group half has no such step, so it goes straight for the door —
        // through the same guard, which is what asks about unsaved edits.
        if (dirty && tab === "types") closePane();
        else guard(() => navigate(backTo));
      }
      if (e.key === "n" && editable && tab === "types") startNew();
      if (e.key === "g" && tab !== "groups") toggleGrouped();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  });

  const renderPane = () => {
    if (!selection) {
      return (
        <InspectorBody>
          <p className="text-sm text-chrome-300" data-testid="library-empty-pane">Select a type to edit it</p>
          <p className="mt-1 text-xs text-chrome-400">
            {editable
              ? "Or create a new one. Built-in types can be duplicated to make them yours."
              : "Editing your library needs the desktop app."}
          </p>
        </InspectorBody>
      );
    }

    if (selection.kind === "builtin" && selected) {
      const tmpl = selected.template;
      return (
        <>
          <InspectorHeader title={tmpl.name}>
            <TypeName type={tmpl.type} label={templateTypeLabel(tmpl.type)} />
            <span className="text-chrome-400">Read-only</span>
          </InspectorHeader>
          <InspectorBody testId="builtin-pane">
            <p className="mb-4 text-xs text-chrome-400">
              This type ships with Prelude. Duplicate it to get an editable copy in your library.
            </p>
            <TemplateMetadataView template={tmpl} testIdPrefix="builtin" showVersions />
            {tmpl.inputs.length + tmpl.outputs.length === 0 ? (
              // Every shipped optimizer: two empty lists would say less than one line.
              <p className="text-[13px] text-chrome-300" data-testid="builtin-no-ports">
                It declares no inputs or outputs.
              </p>
            ) : (
              <>
                <FieldLabel count={tmpl.inputs.length}>Inputs</FieldLabel>
                <PortRows values={tmpl.inputs} testId="builtin-inputs" />
                <FieldLabel count={tmpl.outputs.length}>Outputs</FieldLabel>
                <PortRows values={tmpl.outputs} testId="builtin-outputs" />
              </>
            )}
          </InspectorBody>
          <InspectorFooter>
            <button
              onClick={() => handleDuplicate(tmpl)}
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
          title={selection.kind === "new" ? "New Type" : baseline.name}
          unsaved={dirty}
          unsavedTestId="unsaved-indicator"
        >
          <TypeName type={draft.type} label={templateTypeLabel(draft.type)} />
        </InspectorHeader>
        <InspectorBody testId="edit-pane">
          <TemplateFields values={draft} onChange={setDraft} duplicateName={duplicateName} />
          {error && (
            <p className="mt-3 text-xs text-error-400" data-testid="library-error">
              {error}
            </p>
          )}
        </InspectorBody>
        <InspectorFooter>
          <button
            onClick={handleSave}
            disabled={!canSave}
            title={
              !editable ? "Available in the desktop app" : selection.kind === "new" ? "Add this type to your library" : "Save the changes to this type"
            }
            className={primaryButton}
            data-testid="save-library-type-btn"
          >
            {selection.kind === "new" ? "Create" : "Save"}
          </button>
          <button
            onClick={() => {
              setDraft(baseline);
              setError(null);
            }}
            disabled={!dirty}
            title="Discard unsaved changes to this type"
            className={ghostButton}
            data-testid="revert-library-type-btn"
          >
            Revert
          </button>
          {selection.kind === "saved" && (
            <button
              onClick={() => setConfirmDeleteId({ id: selection.id, name: baseline.name })}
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
              onClick={() => guard(() => setTab(t.id))}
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
          onClick={() => guard(() => navigate(backTo))}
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

      {tab === "groups" && <GroupLibraryPanel guard={guard} onDirtyChange={setGroupsDirty} />}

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
                  onClick={() => {
                    setSearch("");
                    setTypeTab("all");
                  }}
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
                onOpen={(row) => openEntry(visible.find((e) => `${e.source}:${e.template.id}` === row.key)!)}
                openLabel={(row) => `Edit ${row.template.name}`}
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

      {confirmDeleteId && (
        <ConfirmDialog
          title="Delete Saved Type"
          message={`This will permanently remove "${confirmDeleteId.name}" from your library.`}
          confirmLabel="Delete"
          onCancel={() => setConfirmDeleteId(null)}
          onConfirm={handleDelete}
          backdropTestId="delete-library-confirm-backdrop"
          confirmTestId="confirm-delete-library-btn"
        />
      )}

      {pending && (
        <ConfirmDialog
          title="Discard changes?"
          message={`This ${tab === "groups" ? "group" : "type"} has edits that have not been saved. Leaving now loses them.`}
          confirmLabel="Discard"
          onCancel={() => setPending(null)}
          onConfirm={() => {
            const change = pending;
            setPending(null);
            // Clear the draft first so `guard` sees a clean form and runs. The
            // other panels keep their own drafts: whatever runs next replaces
            // the draft or unmounts the panel.
            setBaseline(draft);
            setGroupsDirty(false);
            setDiagramDirty(false);
            change();
          }}
          backdropTestId="discard-changes-backdrop"
          confirmTestId="confirm-discard-btn"
        />
      )}
    </div>
  );
}
