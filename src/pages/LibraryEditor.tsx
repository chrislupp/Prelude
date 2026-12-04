// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useState, useEffect, useMemo } from "react";
import { useLocation, useNavigate } from "react-router";
import TemplateCard from "../components/TemplateCard";
import TemplateFields, { isDuplicateTemplateName } from "../components/TemplateFields";
import type { TemplateValues } from "../components/TemplateFields";
import ConfirmDialog from "../components/ConfirmDialog";
import TypeFilterHeader, { ColumnHeading } from "../components/TypeFilterHeader";
import type { TypeTab } from "../components/TypeFilterHeader";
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
import { elementTypeLabel } from "../utils/elementTypeLabels";
import { hasFileStorage } from "../utils/desktop";
import { formatKey } from "../utils/shortcuts";
import { N2Template } from "mdo-n2";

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

const EMPTY: TemplateValues = { name: "", type: "explicit", inputs: [], outputs: [] };

const toValues = (t: N2Template): TemplateValues => ({
  name: t.name,
  type: t.type,
  inputs: [...t.inputs],
  outputs: [...t.outputs],
});

function sameValues(a: TemplateValues, b: TemplateValues): boolean {
  return (
    a.name === b.name &&
    a.type === b.type &&
    a.inputs.length === b.inputs.length &&
    a.outputs.length === b.outputs.length &&
    a.inputs.every((v, i) => v === b.inputs[i]) &&
    a.outputs.every((v, i) => v === b.outputs[i])
  );
}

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
  const [draft, setDraft] = useState<TemplateValues>(EMPTY);
  const [baseline, setBaseline] = useState<TemplateValues>(EMPTY);
  const [tab, setTab] = useState<LibraryTab>(cameFromDiagram ? "diagram" : "types");
  const [groupsDirty, setGroupsDirty] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<{ id: string; name: string } | null>(null);
  const [pending, setPending] = useState<(() => void) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const editable = hasFileStorage();

  const visible = useMemo(() => filterLibrary(library, typeTab, search), [library, typeTab, search]);

  const selected = useMemo<LibraryEntry | null>(() => {
    if (!selection || selection.kind === "new") return null;
    return library.find((e) => e.source === selection.kind && e.template.id === selection.id) ?? null;
  }, [selection, library]);

  // A saved entry that vanished (deleted elsewhere) must not strand the pane.
  useEffect(() => {
    if (selection && selection.kind !== "new" && !selected) setSelection(null);
  }, [selection, selected]);

  const typesDirty = selection !== null && !sameValues(draft, baseline);
  // The diagram's types are edited in dialogs that apply as they close, so that
  // tab never holds unsaved work.
  const dirty = tab === "types" ? typesDirty : tab === "groups" ? groupsDirty : false;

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
      const values = toValues(entry.template);
      setSelection({ kind: entry.source, id: entry.template.id });
      setDraft(values);
      setBaseline(values);
      setError(null);
    });

  const startNew = () =>
    guard(() => {
      setSelection({ kind: "new" });
      setDraft(EMPTY);
      setBaseline(EMPTY);
      setError(null);
    });

  const closePane = () =>
    guard(() => {
      setSelection(null);
      setDraft(EMPTY);
      setBaseline(EMPTY);
      setError(null);
    });

  const handleSave = async () => {
    if (!canSave || !selection) return;
    const values = { ...draft, name: draft.name.trim() };
    try {
      if (selection.kind === "saved") {
        const tmpl = new N2Template(selection.id, values.name, values.type);
        tmpl.inputs = [...values.inputs];
        tmpl.outputs = [...values.outputs];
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
      setDraft(EMPTY);
      setBaseline(EMPTY);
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
        const values = toValues(copy);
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
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  });

  const renderPane = () => {
    if (!selection) {
      return (
        <div className="flex h-full flex-col items-center justify-center px-6 text-center text-chrome-400">
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" className="mb-3 h-12 w-12">
            <rect x="3" y="3" width="7" height="7" />
            <rect x="14" y="3" width="7" height="7" />
            <rect x="3" y="14" width="7" height="7" />
            <rect x="14" y="14" width="7" height="7" />
          </svg>
          <p className="text-sm" data-testid="library-empty-pane">Select a type to edit it</p>
          <p className="mt-1 text-xs">
            {editable
              ? "Or create a new one. Built-in types can be duplicated to make them yours."
              : "Editing your library needs the desktop app."}
          </p>
        </div>
      );
    }

    if (selection.kind === "builtin" && selected) {
      const tmpl = selected.template;
      return (
        <div data-testid="builtin-pane">
          <div className="mb-4 flex items-center gap-2">
            <h3 className="min-w-0 flex-1 truncate title-display text-lg text-chrome-100">{tmpl.name}</h3>
            <span className="shrink-0 rounded-full border border-chrome-700 px-1.5 py-0.5 label-badge text-chrome-400">
              Read-only
            </span>
            <span className="shrink-0 rounded bg-chrome-800 px-1.5 py-0.5 label-badge text-chrome-300">
              {elementTypeLabel(tmpl.type)}
            </span>
          </div>
          <p className="mb-4 text-xs text-chrome-400">
            This type ships with Prelude. Duplicate it to get an editable copy in your library.
          </p>
          {(["Inputs", "Outputs"] as const).map((label) => {
            const values = label === "Inputs" ? tmpl.inputs : tmpl.outputs;
            const tone = label === "Inputs" ? "bg-chrome-800 text-chrome-200" : "bg-accent-500/15 text-accent-300";
            return (
              <div key={label} className="mb-3">
                <h4 className="mb-1 label-section text-chrome-400">{label}</h4>
                {values.length === 0 ? (
                  <p className="text-xs text-chrome-400">None</p>
                ) : (
                  <div className="flex flex-wrap gap-1">
                    {values.map((v) => (
                      <span key={v} className={`rounded-full px-2 py-0.5 font-mono text-xs ${tone}`}>
                        {v}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
          <div className="mt-5 border-t border-chrome-700 pt-4">
            <button
              onClick={() => handleDuplicate(tmpl)}
              disabled={!editable}
              title={editable ? "Make an editable copy of this built-in type" : "Available in the desktop app"}
              className="rounded-md bg-accent-solid px-4 py-2 text-sm font-medium text-accent-ink hover:bg-accent-solid-hover disabled:cursor-not-allowed disabled:opacity-50"
              data-testid="duplicate-builtin-btn"
            >
              Duplicate to edit
            </button>
          </div>
        </div>
      );
    }

    return (
      <div data-testid="edit-pane">
        <TemplateFields values={draft} onChange={setDraft} duplicateName={duplicateName} />
        {error && (
          <p className="mb-2 text-xs text-error-400" data-testid="library-error">
            {error}
          </p>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-chrome-700 pt-4">
          <button
            onClick={handleSave}
            disabled={!canSave}
            title={
              !editable ? "Available in the desktop app" : selection.kind === "new" ? "Add this type to your library" : "Save the changes to this type"
            }
            className="rounded-md bg-accent-solid px-4 py-2 text-sm font-medium text-accent-ink hover:bg-accent-solid-hover disabled:cursor-not-allowed disabled:opacity-50"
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
            className="rounded-md px-3 py-2 text-sm text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100 disabled:cursor-not-allowed disabled:opacity-50"
            data-testid="revert-library-type-btn"
          >
            Revert
          </button>
          {selection.kind === "saved" && (
            <button
              onClick={() => setConfirmDeleteId({ id: selection.id, name: baseline.name })}
              title="Delete this type from your library"
              className="ml-auto rounded-md px-3 py-2 text-sm text-error-400 hover:bg-error-500/15"
              data-testid="delete-library-type-btn"
            >
              Delete
            </button>
          )}
        </div>
      </div>
    );
  };

  const paneTitle =
    selection === null ? "Editor" : selection.kind === "new" ? "New Type" : selection.kind === "builtin" ? "Built-in Type" : "Editing";

  return (
    <div className="flex h-full flex-col bg-chrome-950">
      <div className="touch-roomy flex shrink-0 items-center justify-between border-b border-chrome-700 bg-chrome-900 px-6 py-4">
        <div className="flex items-center gap-4">
          <h1 className="title-display text-xl text-chrome-100">Library</h1>
          <div role="tablist" aria-label="Library section" className="flex items-center gap-0.5 rounded-lg bg-chrome-950 p-0.5">
            {tabs.map((t) => (
              <button
                key={t.id}
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => guard(() => setTab(t.id))}
                title={t.title}
                className={`rounded-md px-3 py-1 text-xs transition-colors ${
                  tab === t.id
                    ? "bg-chrome-800 font-medium text-chrome-100"
                    : "text-chrome-400 hover:text-chrome-100"
                }`}
                data-testid={`library-tab-${t.id}`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
        <button
          onClick={() => guard(() => navigate(backTo))}
          title={`${cameFromDiagram ? "Return to the diagram" : "Return to Home"}${dirty && tab === "types" ? "" : ` (${formatKey("escape")})`}`}
          className="flex items-center gap-2 rounded-md px-3 py-2 text-sm text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100"
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="h-4 w-4">
            <line x1="19" y1="12" x2="5" y2="12" />
            <polyline points="12 19 5 12 12 5" />
          </svg>
          {backLabel}
        </button>
      </div>

      {tab === "diagram" && <DiagramTypesPanel onDialogChange={setDiagramDialogOpen} />}

      {tab === "groups" && <GroupLibraryPanel onDirtyChange={setGroupsDirty} />}

      {tab === "types" && (
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex shrink-0 border-b border-chrome-700 bg-chrome-900">
          <div
            className="flex w-1/2 flex-wrap items-start gap-x-3 gap-y-1.5 border-r border-chrome-700 px-5 py-2.5"
            data-testid="library-header"
          >
            <TypeFilterHeader
              title="Library"
              count={visible.length}
              typeTab={typeTab}
              onSelectTab={setTypeTab}
              search={search}
              onSearchChange={setSearch}
              controls="library-list"
            />
            <button
              onClick={startNew}
              disabled={!editable}
              title={editable ? "Define a new element type (N)" : "Available in the desktop app"}
              className="touch-roomy h-7 shrink-0 rounded-md bg-accent-solid px-3 text-xs font-medium text-accent-ink hover:bg-accent-solid-hover disabled:cursor-not-allowed disabled:opacity-50"
              data-testid="new-library-type-btn"
            >
              New Type
            </button>
          </div>

          <div className="flex w-1/2 items-start gap-2 px-5 py-2.5" data-testid="editor-header">
            <ColumnHeading title={paneTitle} />
            {dirty && (
              <span
                className="flex h-7 items-center gap-1.5 text-[11px] text-accent-300"
                data-testid="unsaved-indicator"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-accent-400" />
                Unsaved
              </span>
            )}
          </div>
        </div>

        <div className="flex min-h-0 flex-1">
          <div
            id="library-list"
            role="tabpanel"
            aria-labelledby={`type-tab-${typeTab}`}
            data-testid="library-list"
            className="w-1/2 overflow-y-auto border-r border-chrome-700 px-5 py-4"
          >
            {visible.length === 0 ? (
              <div className="px-4 py-16 text-center text-sm text-chrome-400" data-testid="no-matches">
                No types match this filter
                <div>
                  <button
                    onClick={() => {
                      setSearch("");
                      setTypeTab("all");
                    }}
                    title="Clear the search and type filter"
                    className="mt-3 rounded-md px-3 py-1.5 text-xs text-accent-300 hover:bg-chrome-800"
                  >
                    Clear filters
                  </button>
                </div>
              </div>
            ) : (
              visible.map((entry) => (
                <TemplateCard
                  key={`${entry.source}:${entry.template.id}`}
                  template={entry.template}
                  onOpen={() => openEntry(entry)}
                  openLabel={`Edit ${entry.template.name}`}
                  selected={
                    selection?.kind === entry.source && selection.id === entry.template.id
                  }
                  badge={entry.source === "builtin" ? "Read-only" : undefined}
                />
              ))
            )}
          </div>

          <div className="w-1/2 overflow-y-auto px-5 py-4" data-testid="editor-pane">
            {renderPane()}
          </div>
        </div>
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
          message={`This ${tab === "types" ? "type" : "group"} has edits that have not been saved. Leaving now loses them.`}
          confirmLabel="Discard"
          onCancel={() => setPending(null)}
          onConfirm={() => {
            const change = pending;
            setPending(null);
            // Clear the draft first so `guard` sees a clean form and runs. The
            // group panel has no draft to clear here — leaving unmounts it.
            setBaseline(draft);
            setGroupsDirty(false);
            change();
          }}
          backdropTestId="discard-changes-backdrop"
          confirmTestId="confirm-discard-btn"
        />
      )}
    </div>
  );
}
