// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import type { DocumentVersion } from "../application/document";
import { useNativeTypes } from "../hooks/useNativeTypes";
import { useTheme } from "../context/ThemeContext";
import { validateTemplateValues } from "../application/templateValues";
import { useState, useEffect, useMemo, useRef } from "react";
import { useNavigation, useNavigationGuard } from "../context/NavigationContext";
import { useDiagram } from "../context/DiagramContext";
import TemplateModal from "../components/TemplateModal";
import type { TemplateValues } from "../components/TemplateModal";
import TemplateCard from "../components/TemplateCard";
import TemplateDetailModal from "../components/TemplateDetailModal";
import ConfirmDialog from "../components/ConfirmDialog";
import { libraryMutations } from "../application/libraryMutations";
import TypeFilterHeader from "../components/TypeFilterHeader";
import type { TypeTab } from "../components/TypeFilterHeader";
import { useTemplateLibrary } from "../hooks/useTemplateLibrary";
import { formatKey } from "../utils/shortcuts";
import type { N2Template } from "mdo-n2";

/** How long a freshly added row keeps its highlight ring. */
const FLASH_MS = 1800;

const actionClass = "rounded px-2 py-1 text-xs";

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

function EmptyMessage({ title, hint, testId, children }: {
  title: string;
  hint?: string;
  testId?: string;
  children?: React.ReactNode;
}) {
  return (
    <div
      className="flex flex-col items-center justify-center px-4 py-16 text-center text-chrome-400"
      data-testid={testId}
    >
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" className="mb-3 h-12 w-12">
        <rect x="3" y="3" width="7" height="7" />
        <rect x="14" y="3" width="7" height="7" />
        <rect x="3" y="14" width="7" height="7" />
        <rect x="14" y="14" width="7" height="7" />
      </svg>
      <p className="text-sm">{title}</p>
      {hint && <p className="mt-1 text-xs">{hint}</p>}
      {children}
    </div>
  );
}

export default function TypeEditor() {
  const diagram = useDiagram();
  return <TypeEditorContent key={diagram.documentId ?? "empty"} />;
}
function TypeEditorContent() {
  const navigation = useNavigation();
  const diagram = useDiagram();
  const { n2Data, addTemplate, updateTemplate, removeTemplate } = diagram;
  const { appearanceMode } = useTheme();
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const busyRef = useRef(false), mounted = useRef(true);
  const draftTarget = useRef<{ key: string; document: DocumentVersion } | null>(null);
  const draftStillCurrent = () => {
    if (!draftTarget.current || diagram.isDocumentCurrent(draftTarget.current.document)) return true;
    setError("The diagram changed. Cancel and reopen this type before applying changes."); return false;
  };
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const [addValues, setAddValues] = useState<TemplateValues>({ name: "", type: "explicit", inputs: [], outputs: [] });
  const { savedIds, refresh: refreshSaved } = useTemplateLibrary();
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<{ id: string; values: TemplateValues } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{ id: string; name: string; instanceCount: number } | null>(null);
  const [typeTab, setTypeTab] = useState<TypeTab>("all");
  const [search, setSearch] = useState("");
  const [newTemplateId, setNewTemplateId] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const detail = n2Data?.templates.find(t => t.id === detailId) ?? null;
  const setDetail = (t: N2Template | null) => setDetailId(t?.id ?? null);
  useEffect(() => { if (showAddModal) setAddValues({ name: "", type: "explicit", inputs: [], outputs: [] }); }, [showAddModal]);
  const diagramListRef = useRef<HTMLDivElement>(null);

  useNavigationGuard("types", {
    revision: () => null,
    blocked: () => busyRef.current || !!(showAddModal || editingTemplate || confirmDelete || detail),
  });

  // Escape key navigates back to diagram (unless a modal is open)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) return;
      if (busyRef.current || showAddModal || editingTemplate || confirmDelete || detail) return;
      // Modifier combos belong to the chords, not to the single-key shortcuts.
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "Escape") void navigation.request({ kind: "back" });
      if (e.key === "n") setShowAddModal(true);
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [navigation, showAddModal, editingTemplate, confirmDelete, detail]);

  const templates = n2Data?.templates ?? [];
  const disciplines = n2Data?.disciplines ?? [];
  const existingNames = templates.map((t) => t.name);
  const instanceCounts = useMemo(() => countInstances(disciplines), [n2Data]);

  const query = search.trim().toLowerCase();
  const visibleTemplates = templates.filter(
    (t) =>
      (typeTab === "all" || t.type === typeTab) && (!query || t.name.toLowerCase().includes(query)),
  );

  /** Bring a freshly added type into view in the diagram column and flash it. */
  const revealNew = (id: string | undefined) => {
    if (!id) return;
    setNewTemplateId(id);
  };

  useEffect(() => {
    if (!newTemplateId) return;
    const row = diagramListRef.current?.querySelector<HTMLElement>(
      `[data-template-id="${CSS.escape(newTemplateId)}"]`,
    );
    row?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    const timer = window.setTimeout(() => setNewTemplateId(null), FLASH_MS);
    return () => window.clearTimeout(timer);
  }, [newTemplateId]);

  const handleAdd = (name: string, type: string, inputs: string[], outputs: string[]) => {
    if (!draftStillCurrent()) return;
    revealNew(addTemplate(name, type, inputs, outputs));
    setShowAddModal(false);
  };

  const handleEdit = (name: string, type: string, inputs: string[], outputs: string[]) => {
    if (editingTemplate && draftStillCurrent()) {
      updateTemplate(editingTemplate.id, name, type, inputs, outputs);
      setEditingTemplate(null);
    }
  };

  const handleDeleteClick = (id: string, name: string) => {
    const instanceCount = instanceCounts.get(id) ?? 0;
    if (instanceCount > 0) {
      setConfirmDelete({ id, name, instanceCount });
    } else {
      removeTemplate(id);
    }
  };

  const handleConfirmDelete = () => {
    if (confirmDelete && draftStillCurrent()) {
      removeTemplate(confirmDelete.id);
      setConfirmDelete(null);
    }
  };

  const handleSave = async (tmpl: N2Template) => {
    if (busyRef.current) return;
    const expected = diagram.getDocumentState();
    if (!expected) return;
    busyRef.current = true; setBusy(true); setError(null);
    try {
      const result = await libraryMutations.execute({ kind: "storeDiagramType", template: { id: tmpl.id, name: tmpl.name, type: tmpl.type, inputs: [...tmpl.inputs], outputs: [...tmpl.outputs] } }, () => mounted.current && diagram.isDocumentCurrent(expected));
      if (!mounted.current) return;
      if (result.error) setError(result.error);
      refreshSaved();
    } finally { busyRef.current = false; if (mounted.current) setBusy(false); }
  };

  const renderDiagramCard = (tmpl: N2Template) => (
    <TemplateCard
      key={tmpl.id}
      template={tmpl}
      onOpen={() => setDetail(tmpl)}
      instanceCount={instanceCounts.get(tmpl.id) ?? 0}
      isNew={newTemplateId === tmpl.id}
      arrow={{
        side: "left",
        variant: "trash",
        label: `Remove ${tmpl.name} from the diagram`,
        onClick: () => handleDeleteClick(tmpl.id, tmpl.name),
        testId: "remove-from-diagram-btn",
      }}
    />
  );

  /** Every action for the type whose detail modal is open. */
  const renderDetailActions = (tmpl: N2Template) => (
    <>
      <button
        onClick={() => {
          setDetail(null);
          setEditingTemplate({
            id: tmpl.id,
            values: { name: tmpl.name, type: tmpl.type, inputs: [...tmpl.inputs], outputs: [...tmpl.outputs] },
          });
        }}
        title="Edit the name, type, and ports"
        className={`${actionClass} text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100`}
        data-testid="edit-type-btn"
      >
        Edit
      </button>
      <button
        disabled={busy}
        onClick={() => handleSave(tmpl)}
        title={savedIds.has(tmpl.id) ? "Update the copy in your library" : "Save this type to your library"}
        className={`${actionClass} ${
          savedIds.has(tmpl.id)
            ? "text-accent-400 hover:bg-accent-500/15"
            : "text-sky-400 hover:bg-sky-500/15"
        }`}
        data-testid="save-type-btn"
      >
        {savedIds.has(tmpl.id) ? "Saved" : "Save to library"}
      </button>
      <button
        onClick={() => {
          setDetail(null);
          handleDeleteClick(tmpl.id, tmpl.name);
        }}
        title="Remove this type from the diagram"
        className={`${actionClass} text-red-400 hover:bg-red-500/15`}
        data-testid="remove-from-diagram-detail-btn"
      >
        Remove from diagram
      </button>
    </>
  );

  const documentState = diagram.getDocumentState();
  const draftKey = editingTemplate ? `edit:${editingTemplate.id}` : showAddModal ? "add" : confirmDelete ? `delete:${confirmDelete.id}` : null;
  if (draftTarget.current?.key !== draftKey) draftTarget.current = draftKey && documentState ? { key: draftKey, document: { documentId: documentState.documentId, revision: documentState.revision } } : null;
  const nativeForm = editingTemplate ? { id: editingTemplate.id, values: editingTemplate.values } : showAddModal ? { id: null, values: addValues } : null;
  const formErrors = nativeForm ? validateTemplateValues(nativeForm.values, templates.filter(t => t.id !== nativeForm.id).map(t => t.name)) : [];
  if (nativeForm && draftTarget.current && !diagram.isDocumentCurrent(draftTarget.current.document)) formErrors.push("The diagram changed. Cancel and reopen this type before applying changes.");
  const native = useNativeTypes({ surfaceId: documentState?.documentId ?? "empty", document: documentState ? { documentId: documentState.documentId, revision: documentState.revision } : null, appearance: appearanceMode,
    templates: templates.map(t => ({ id: t.id, name: t.name, type: t.type, inputs: [...t.inputs], outputs: [...t.outputs], instances: instanceCounts.get(t.id) ?? 0, saved: savedIds.has(t.id) })),
    detailId, form: nativeForm ? { ...nativeForm, errors: formErrors } : null, deletion: confirmDelete, busy, error,
  }, async ({ document: expected, action }) => {
    if (!diagram.isDocumentCurrent(expected)) return { status: "stale", error: null };
    if (busyRef.current) return { status: "blocked", error: null };
    setError(null);
    if (action.kind === "cancel") { setShowAddModal(false); setEditingTemplate(null); setConfirmDelete(null); setDetail(null); return { status: "cancelled", error: null }; }
    if (action.kind === "setValues") {
      if (!nativeForm) return { status: "stale", error: null };
      if (editingTemplate) setEditingTemplate({ ...editingTemplate, values: action.values }); else setAddValues(action.values);
    } else if (action.kind === "commit") {
      if (!nativeForm) return { status: "stale", error: null };
      if (formErrors.length) return { status: "invalid", error: formErrors.join(". ") };
      const v = nativeForm.values;
      if (editingTemplate) handleEdit(v.name.trim(), v.type, v.inputs, v.outputs); else handleAdd(v.name.trim(), v.type, v.inputs, v.outputs);
    } else if (action.kind === "confirmDelete") {
      if (!confirmDelete || !draftStillCurrent()) return { status: "stale", error: null }; handleConfirmDelete();
    } else if (action.kind === "back") {
      if (nativeForm || confirmDelete || detail) return { status: "blocked", error: null };
      const status = await navigation.request({ kind: "back" });
      return { status: status === "committed" ? "applied" : status, error: null };
    } else if (action.kind === "add") {
      if (nativeForm || confirmDelete) return { status: "blocked", error: null };
      setDetail(null); setShowAddModal(true);
    } else {
      if (!("id" in action)) return { status: "invalid", error: null };
      const tmpl = diagram.getCurrentModel()?.templates.find(t => t.id === action.id);
      if (!tmpl) return { status: "stale", error: null };
      if (nativeForm || confirmDelete) return { status: "blocked", error: null };
      if (action.kind === "detail") setDetail(tmpl);
      if (action.kind === "edit") { setDetail(null); setEditingTemplate({ id: tmpl.id, values: { name: tmpl.name, type: tmpl.type, inputs: [...tmpl.inputs], outputs: [...tmpl.outputs] } }); }
      if (action.kind === "delete") { setDetail(null); handleDeleteClick(tmpl.id, tmpl.name); }
      if (action.kind === "save") await handleSave(tmpl);
    }
    return { status: "applied", error: null };
  });
  if (native.active) return null;
  return (
    <div className="safe-pt safe-pr safe-pb safe-pl flex h-full flex-col bg-chrome-950">
      {error && <p role="alert" className="p-3 text-red-400">{error}</p>}
      {busy && <p role="status" className="p-3">Saving to Library…</p>}
      {/* Inset by the safe areas on every edge: the iPhone Duo keeps its
          status items in a strip along one side, over whatever is drawn there */}
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-chrome-700 bg-chrome-900 px-6 py-4 max-sm:px-4">
        <h1 className="truncate text-xl font-semibold text-chrome-100">Element Types</h1>
        <div className="flex shrink-0 gap-2">
          <button
            onClick={() => void navigation.request({ kind: "back" })}
            title={`Return to the diagram (${formatKey("escape")})`}
            className="whitespace-nowrap rounded-md px-4 py-2 text-sm text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100 max-sm:px-3"
          >
            {/* The title says where; a phone has room for the word, not the place */}
            Back <span className="max-sm:hidden">to Diagram</span>
          </button>
          <button
            onClick={() => setShowAddModal(true)}
            title="Define a new element type (N)"
            className="whitespace-nowrap rounded-md bg-accent-500 px-4 py-2 text-sm font-medium text-chrome-950 hover:bg-accent-400 max-sm:px-3"
            data-testid="add-type-btn"
          >
            Add Type
          </button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col">
        {/* Heading, type filter, and search share one line and wrap only when
            the window is too narrow to hold them. */}
        <div
          className="flex shrink-0 flex-wrap items-start gap-x-3 gap-y-1.5 border-b border-chrome-700 bg-chrome-900 px-5 py-2.5"
          data-testid="diagram-header"
        >
          <TypeFilterHeader
            title="In This Diagram"
            count={visibleTemplates.length}
            typeTab={typeTab}
            onSelectTab={setTypeTab}
            search={search}
            onSearchChange={setSearch}
            controls="diagram-list"
          />
        </div>

        {/* The types this diagram defines. Placing an element from the library
            lands a copy here on its own, so nothing has to be added up front. */}
        <div
          id="diagram-list"
          role="tabpanel"
          aria-labelledby={`type-tab-${typeTab}`}
          ref={diagramListRef}
          data-testid="diagram-list"
          className="min-h-0 flex-1 overflow-y-auto px-5 py-4"
        >
          {templates.length === 0 ? (
            <EmptyMessage
              title="No element types defined yet"
              hint="Types arrive on their own when you add an element from the library"
              testId="empty-state"
            >
              <button
                onClick={() => setShowAddModal(true)}
                title="Define a new element type (N)"
                className="mt-4 rounded-md bg-accent-500 px-4 py-2 text-sm font-medium text-chrome-950 hover:bg-accent-400"
              >
                Add Type
              </button>
            </EmptyMessage>
          ) : visibleTemplates.length === 0 ? (
            <EmptyMessage
              title="No types match this filter"
              hint={search.trim() ? `Nothing named "${search.trim()}"` : undefined}
              testId="no-matches"
            >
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
            </EmptyMessage>
          ) : (
            visibleTemplates.map(renderDiagramCard)
          )}
        </div>
      </div>

      <TemplateDetailModal
        template={detail}
        onClose={() => setDetail(null)}
        instanceCount={detail ? instanceCounts.get(detail.id) ?? 0 : undefined}
        actions={detail ? renderDetailActions(detail) : undefined}
      />

      <TemplateModal
        open={showAddModal}
        onClose={() => setShowAddModal(false)}
        onSubmit={handleAdd}
        existingNames={existingNames}
      />

      <TemplateModal
        open={editingTemplate !== null}
        onClose={() => setEditingTemplate(null)}
        onSubmit={handleEdit}
        mode="edit"
        initialValues={editingTemplate?.values}
        existingNames={existingNames}
      />

      {confirmDelete && (
        <ConfirmDialog
          title="Delete Type"
          message={`This will unlink ${confirmDelete.instanceCount} ${confirmDelete.instanceCount === 1 ? "element" : "elements"} from "${confirmDelete.name}". The elements will keep their current values but become independent.`}
          confirmLabel="Delete"
          onCancel={() => setConfirmDelete(null)}
          onConfirm={handleConfirmDelete}
          backdropTestId="delete-confirm-backdrop"
          confirmTestId="confirm-delete-btn"
        />
      )}
    </div>
  );
}
