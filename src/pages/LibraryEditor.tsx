// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useNativeLibraryActive } from "../hooks/useNativeLibrary";
import { useEffect } from "react";
import { useNavigation } from "../context/NavigationContext";
import TemplateCard from "../components/TemplateCard";
import TemplateFields from "../components/TemplateFields";
import type { TemplateValues } from "../components/TemplateFields";
import ConfirmDialog from "../components/ConfirmDialog";
import TypeFilterHeader, { ColumnHeading } from "../components/TypeFilterHeader";
import GroupLibraryPanel from "../components/GroupLibraryPanel";
import { useLibraryController } from "../application/libraryReact";
import { libraryTargetRevision } from "../application/library";
import type { LibrarySection, LibraryTransition, LibraryTypeFilter } from "../application/library";
import type { LibrarySource, TemplateDTO } from "../application/catalog";
import { elementTypeLabel } from "../utils/elementTypeLabels";
import { formatKey } from "../utils/shortcuts";

const TABS: { id: LibrarySection; label: string }[] = [
  { id: "types", label: "Element Types" },
  { id: "groups", label: "Groups" },
];

export default function LibraryEditor() {
  const nativeActive = useNativeLibraryActive();
  const navigation = useNavigation();
  const { service, state } = useLibraryController(undefined, navigation);
  const { section: tab, selection, typeFilter: typeTab, typeSearch: search, visibleTypes: visible, writable: editable, error } = state;
  const draft = state.typeDraft?.values ?? { name: "", type: "explicit", inputs: [], outputs: [] };
  const selected = state.types.data.library.find((e) => e.source === selection?.kind && e.template.id === (selection && "id" in selection ? selection.id : null)) ?? null;
  const dirty = tab === "types" ? !!state.typeDraft?.dirty : !!state.groupDraft?.dirty;
  const duplicateName = !!state.typeDraft?.duplicateName;
  const canSave = state.canSaveType;
  const pending = state.decision?.kind === "discard" ? state.decision : null;
  const confirmDeleteId = state.decision?.kind === "delete" && state.decision.section === "types" ? state.decision : null;
  const change = (intent: LibraryTransition) => service.command({ kind: "transition", expectedRevision: service.getSnapshot().intentRevision, intent });
  const setSearch = (search: string) => service.command({ kind: "filterTypes", filter: service.getSnapshot().typeFilter, search });
  const setTypeTab = (filter: LibraryTypeFilter) => service.command({ kind: "filterTypes", filter, search: service.getSnapshot().typeSearch });
  const setDraft = (values: TemplateValues) => {
    const d = service.getSnapshot().typeDraft;
    if (d) service.command({ kind: "editType", draftId: d.id, expectedRevision: d.revision, values });
  };
  const actOnDraft = (kind: "save" | "delete" | "duplicate" | "revert") => {
    const d = service.getSnapshot().typeDraft;
    if (d) void service.command({ kind, section: "types", draftId: d.id, expectedRevision: d.revision });
  };
  const resolve = (approve: boolean) => {
    if (state.decision) void service.command({ kind: "resolveDecision", decisionId: state.decision.id, approve });
  };
  const openEntry = (entry: { source: LibrarySource; template: TemplateDTO }) => change({ kind: "selectType", target: { id: entry.template.id, source: entry.source, revision: libraryTargetRevision(entry.template) } });
  const startNew = () => change({ kind: "newType" });
  const closePane = () => change({ kind: "closeType" });
  const handleSave = () => actOnDraft("save");
  const handleDuplicate = () => actOnDraft("duplicate");
  const handleDelete = () => resolve(true);

  // Escape leaves for Home, unless a dialog is open or there are edits to lose.
  useEffect(() => {
    if (nativeActive) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) return;
      if (confirmDeleteId || pending) return;
      // A modifier combo is somebody else's chord — ⌘N from Home must not also
      // land here as the bare "new type" key.
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "Escape") {
        // On the type half, Escape steps back out of the editor first. The
        // group half has no such step, so it goes straight for the door —
        // through the same guard, which is what asks about unsaved edits.
        if (dirty && tab === "types") closePane();
        else void navigation.request({ kind: "back" });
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
            <h3 className="min-w-0 flex-1 truncate text-lg font-semibold text-chrome-100">{tmpl.name}</h3>
            <span className="shrink-0 rounded-full border border-chrome-700 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wide text-chrome-400">
              Read-only
            </span>
            <span className="shrink-0 rounded bg-chrome-800 px-1.5 py-0.5 font-mono text-[10px] text-chrome-300">
              {elementTypeLabel(tmpl.type)}
            </span>
          </div>
          <p className="mb-4 text-xs text-chrome-400">
            This type ships with Prelude. Duplicate it to get an editable copy in your library.
          </p>
          {(["Inputs", "Outputs"] as const).map((label) => {
            const values = label === "Inputs" ? tmpl.inputs : tmpl.outputs;
            const tone = label === "Inputs" ? "bg-sky-500/15 text-sky-300" : "bg-accent-500/15 text-accent-300";
            return (
              <div key={label} className="mb-3">
                <h4 className="mb-1 font-mono text-[10px] uppercase tracking-wide text-chrome-400">{label}</h4>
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
              onClick={() => handleDuplicate()}
              disabled={!editable}
              title={editable ? "Make an editable copy of this built-in type" : "Available in the desktop app"}
              className="rounded-md bg-accent-500 px-4 py-2 text-sm font-medium text-chrome-950 hover:bg-accent-400 disabled:cursor-not-allowed disabled:opacity-50"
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
          <p className="mb-2 text-xs text-red-400" data-testid="library-error">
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
            className="rounded-md bg-accent-500 px-4 py-2 text-sm font-medium text-chrome-950 hover:bg-accent-400 disabled:cursor-not-allowed disabled:opacity-50"
            data-testid="save-library-type-btn"
          >
            {selection.kind === "new" ? "Create" : "Save"}
          </button>
          <button
            onClick={() => actOnDraft("revert")}
            disabled={!dirty}
            title="Discard unsaved changes to this type"
            className="rounded-md px-3 py-2 text-sm text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100 disabled:cursor-not-allowed disabled:opacity-50"
            data-testid="revert-library-type-btn"
          >
            Revert
          </button>
          {selection.kind === "saved" && (
            <button
              onClick={() => actOnDraft("delete")}
              title="Delete this type from your library"
              className="ml-auto rounded-md px-3 py-2 text-sm text-red-400 hover:bg-red-500/15"
              data-testid="delete-library-type-btn"
            >
              Delete
            </button>
          )}
        </div>
      </div>
    );
  };

  if (nativeActive) return null;

  // Below md the two panes take turns at full width, as Home stacks its own:
  // the list until a type is opened, then the editor with a way back
  const listHidden = selection ? "max-md:hidden" : "";
  const editorHidden = selection ? "" : "max-md:hidden";

  const paneTitle =
    selection === null ? "Editor" : selection.kind === "new" ? "New Type" : selection.kind === "builtin" ? "Built-in Type" : "Editing";

  return (
    <div className="safe-pt safe-pr safe-pb safe-pl flex h-full flex-col bg-chrome-950">
      {/* Inset by the safe areas on every edge: the iPhone Duo keeps its
          status items in a strip along one side, over whatever is drawn there */}
      <div className="touch-roomy flex shrink-0 items-center justify-between gap-3 border-b border-chrome-700 bg-chrome-900 px-6 py-4 max-sm:px-4">
        <div className="flex min-w-0 items-center gap-4 max-sm:gap-3">
          <h1 className="text-xl font-semibold text-chrome-100">Library</h1>
          <div role="tablist" aria-label="Library section" className="flex items-center gap-0.5 rounded-lg bg-chrome-950 p-0.5">
            {TABS.map((t) => (
              <button
                key={t.id}
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => change({ kind: "section", section: t.id })}
                title={`Show your saved ${t.label.toLowerCase()}`}
                className={`whitespace-nowrap rounded-md px-3 py-1 text-xs transition-colors ${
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
          onClick={() => void navigation.request({ kind: "back" })}
          title={dirty && tab === "types" ? "Return to Home" : `Return to Home (${formatKey("escape")})`}
          className="shrink-0 whitespace-nowrap rounded-md px-4 py-2 text-sm text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100 max-sm:px-3"
        >
          Back <span className="max-sm:hidden">to Home</span>
        </button>
      </div>

      {(error || state.types.error || state.groups.error) && (
        <p role="alert" className="px-5 py-2 text-xs text-red-400">{error ?? state.types.error ?? state.groups.error}</p>
      )}
      {tab === "groups" && <GroupLibraryPanel service={service} sharedDecisions />}

      {tab === "types" && (
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex shrink-0 border-b border-chrome-700 bg-chrome-900">
          <div
            className={`flex w-full flex-wrap items-start gap-x-3 gap-y-1.5 border-chrome-700 px-5 py-2.5 md:w-1/2 md:border-r ${listHidden}`}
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
              className="touch-roomy h-7 shrink-0 rounded-md bg-accent-500 px-3 text-xs font-medium text-chrome-950 hover:bg-accent-400 disabled:cursor-not-allowed disabled:opacity-50"
              data-testid="new-library-type-btn"
            >
              New Type
            </button>
          </div>

          <div className={`flex w-full items-start gap-2 px-5 py-2.5 md:w-1/2 ${editorHidden}`} data-testid="editor-header">
            {selection && (
              <button
                onClick={closePane}
                title="Back to the list of types"
                className="touch-roomy -ml-2 flex h-7 items-center gap-1 rounded-md px-2 text-xs text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100 md:hidden"
                data-testid="library-back-btn"
              >
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
                  <path d="M15 18l-6-6 6-6" />
                </svg>
                Types
              </button>
            )}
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
            className={`w-full overflow-y-auto border-chrome-700 px-5 py-4 md:w-1/2 md:border-r ${listHidden}`}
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

          <div className={`w-full overflow-y-auto px-5 py-4 md:w-1/2 ${editorHidden}`} data-testid="editor-pane">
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
          onCancel={() => resolve(false)}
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
          onCancel={() => resolve(false)}
          onConfirm={() => resolve(true)}
          backdropTestId="discard-changes-backdrop"
          confirmTestId="confirm-discard-btn"
        />
      )}
    </div>
  );
}
