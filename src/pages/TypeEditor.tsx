import { useState, useEffect, useMemo, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useDiagram } from "../context/DiagramContext";
import TemplateModal from "../components/TemplateModal";
import type { TemplateValues } from "../components/TemplateModal";
import TemplateCard from "../components/TemplateCard";
import TemplateDetailModal from "../components/TemplateDetailModal";
import ConfirmDialog from "../components/ConfirmDialog";
import {
  loadSavedTemplates,
  saveTemplate,
  deleteSavedTemplate,
  duplicateTemplateToLibrary,
} from "../utils/savedTemplates";
import { BUILTIN_ELEMENT_TEMPLATES, BUILTIN_ELEMENT_TYPES } from "../utils/builtinTemplates";
import { uniqueTemplateName, hasNamedCopy } from "../utils/templateNaming";
import { elementTypeLabel } from "../utils/elementTypeLabels";
import { isElectron } from "../utils/desktop";
import type { N2Template } from "mdo-n2";

/** "all", then one tab per entry in the element type vocabulary. */
const TYPE_TABS = ["all", ...BUILTIN_ELEMENT_TYPES] as const;
type TypeTab = (typeof TYPE_TABS)[number];

/** How long a freshly added row keeps its highlight ring. */
const FLASH_MS = 1800;

const actionClass = "rounded px-2 py-1 text-xs";

type LibraryEntry = { template: N2Template; source: "saved" | "builtin" };

/** Which card's detail modal is open, and therefore which actions it offers. */
type DetailTarget =
  | { kind: "diagram"; template: N2Template }
  | { kind: "library"; template: N2Template; source: "saved" | "builtin" };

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

function ColumnHeading({ title, count }: { title: string; count: number }) {
  return (
    // h-7 matches the filter chips and search field, so the two column
    // headings share a baseline even when the left header wraps to two lines.
    <div className="flex h-7 shrink-0 items-center gap-1.5">
      <h2 className="text-[11px] font-semibold uppercase tracking-[0.09em] text-chrome-300">{title}</h2>
      <span className="rounded-full bg-chrome-800 px-1.5 py-px font-mono text-[10px] leading-4 text-chrome-400">
        {count}
      </span>
    </div>
  );
}

export default function TypeEditor() {
  const navigate = useNavigate();
  const { n2Data, addTemplate, updateTemplate, removeTemplate } = useDiagram();
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<{ id: string; values: TemplateValues } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{ id: string; name: string; instanceCount: number } | null>(null);
  const [savedTemplates, setSavedTemplates] = useState<N2Template[]>([]);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [confirmDeleteSaved, setConfirmDeleteSaved] = useState<{ id: string; name: string } | null>(null);
  const [typeTab, setTypeTab] = useState<TypeTab>("all");
  const [search, setSearch] = useState("");
  const [newTemplateId, setNewTemplateId] = useState<string | null>(null);
  const [detail, setDetail] = useState<DetailTarget | null>(null);
  const diagramListRef = useRef<HTMLDivElement>(null);

  // Load saved templates on mount
  useEffect(() => {
    loadSavedTemplates().then((templates) => {
      setSavedTemplates(templates);
      setSavedIds(new Set(templates.map((t) => t.id)));
    }).catch((e) => console.error("Failed to load saved templates:", e));
  }, []);

  const refreshSaved = () => {
    loadSavedTemplates().then((templates) => {
      setSavedTemplates(templates);
      setSavedIds(new Set(templates.map((t) => t.id)));
    }).catch((e) => console.error("Failed to load saved templates:", e));
  };

  // Escape key navigates back to diagram (unless a modal is open)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) return;
      if (showAddModal || editingTemplate || confirmDelete || confirmDeleteSaved || detail) return;
      if (e.key === "Escape") navigate("/diagram");
      if (e.key === "n") setShowAddModal(true);
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [navigate, showAddModal, editingTemplate, confirmDelete, confirmDeleteSaved, detail]);

  const templates = n2Data?.templates ?? [];
  const disciplines = n2Data?.disciplines ?? [];
  const existingNames = templates.map((t) => t.name);
  const instanceCounts = useMemo(() => countInstances(disciplines), [disciplines]);

  // The library is one flat catalog: your saved types and the shipped built-ins
  // merged and sorted, each tagged with where it came from.
  const library = useMemo<LibraryEntry[]>(() => {
    const entries: LibraryEntry[] = [
      ...savedTemplates.map((template) => ({ template, source: "saved" as const })),
      ...BUILTIN_ELEMENT_TEMPLATES.map((template) => ({ template, source: "builtin" as const })),
    ];
    return entries.sort(
      (a, b) =>
        a.template.name.localeCompare(b.template.name) || a.template.id.localeCompare(b.template.id),
    );
  }, [savedTemplates]);

  const query = search.trim().toLowerCase();
  const visibleLibrary = library.filter(
    ({ template }) =>
      (typeTab === "all" || template.type === typeTab) &&
      (!query || template.name.toLowerCase().includes(query)),
  );

  const selectTypeTab = (next: TypeTab) => setTypeTab(next);

  const handleTabKeys = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const i = TYPE_TABS.indexOf(typeTab);
    const next = TYPE_TABS[(i + (e.key === "ArrowRight" ? 1 : TYPE_TABS.length - 1)) % TYPE_TABS.length]!;
    selectTypeTab(next);
    document.querySelector<HTMLElement>(`[data-testid="type-tab-${next}"]`)?.focus();
  };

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
    revealNew(addTemplate(name, type, inputs, outputs));
    setShowAddModal(false);
  };

  const handleEdit = (name: string, type: string, inputs: string[], outputs: string[]) => {
    if (editingTemplate) {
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
    if (confirmDelete) {
      removeTemplate(confirmDelete.id);
      setConfirmDelete(null);
    }
  };

  const handleSave = async (tmpl: N2Template) => {
    await saveTemplate(tmpl);
    refreshSaved();
  };

  const handleDeleteSaved = async () => {
    if (confirmDeleteSaved) {
      await deleteSavedTemplate(confirmDeleteSaved.id);
      setConfirmDeleteSaved(null);
      refreshSaved();
    }
  };

  const handleAddToDiagram = (tmpl: N2Template) => {
    const name = uniqueTemplateName(tmpl.name, existingNames);
    revealNew(addTemplate(name, tmpl.type, [...tmpl.inputs], [...tmpl.outputs]));
  };

  const handleDuplicateBuiltin = async (tmpl: N2Template) => {
    try {
      await duplicateTemplateToLibrary(tmpl, savedTemplates);
      refreshSaved();
    } catch (e) {
      console.error("Failed to duplicate built-in type:", e);
    }
  };

  const renderLibraryCard = ({ template: tmpl, source }: LibraryEntry) => (
    // A library id and a diagram id can slug alike, so namespace the key.
    <TemplateCard
      key={`library:${tmpl.id}`}
      template={tmpl}
      onOpen={() => setDetail({ kind: "library", template: tmpl, source })}
      badge={source === "builtin" ? "Read-only" : undefined}
      inDiagram={hasNamedCopy(tmpl.name, existingNames)}
      arrow={{
        side: "right",
        label: `Add ${tmpl.name} to the diagram`,
        onClick: () => handleAddToDiagram(tmpl),
        testId: "add-to-diagram-btn",
      }}
    />
  );

  const renderDiagramCard = (tmpl: N2Template) => (
    <TemplateCard
      key={`diagram:${tmpl.id}`}
      template={tmpl}
      onOpen={() => setDetail({ kind: "diagram", template: tmpl })}
      instanceCount={instanceCounts.get(tmpl.id) ?? 0}
      isNew={newTemplateId === tmpl.id}
      arrow={{
        side: "left",
        label: `Remove ${tmpl.name} from the diagram`,
        onClick: () => handleDeleteClick(tmpl.id, tmpl.name),
        testId: "remove-from-diagram-btn",
      }}
    />
  );

  /** Every action for the type whose detail modal is open. */
  const renderDetailActions = (target: DetailTarget) => {
    const tmpl = target.template;
    if (target.kind === "diagram") {
      return (
        <>
          <button
            onClick={() => {
              setDetail(null);
              setEditingTemplate({
                id: tmpl.id,
                values: { name: tmpl.name, type: tmpl.type, inputs: [...tmpl.inputs], outputs: [...tmpl.outputs] },
              });
            }}
            className={`${actionClass} text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100`}
            data-testid="edit-type-btn"
          >
            Edit
          </button>
          <button
            onClick={() => handleSave(tmpl)}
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
            className={`${actionClass} text-red-400 hover:bg-red-500/15`}
            data-testid="remove-from-diagram-detail-btn"
          >
            Remove from diagram
          </button>
        </>
      );
    }
    return (
      <>
        <button
          onClick={() => {
            setDetail(null);
            handleAddToDiagram(tmpl);
          }}
          className={`${actionClass} text-sky-400 hover:bg-sky-500/15`}
          data-testid="add-to-diagram-detail-btn"
        >
          Add to diagram
        </button>
        {target.source === "builtin" ? (
          <button
            onClick={() => handleDuplicateBuiltin(tmpl)}
            disabled={!isElectron()}
            title={isElectron() ? undefined : "Available in the desktop app"}
            className={`${actionClass} text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent`}
            data-testid="duplicate-builtin-btn"
          >
            Duplicate
          </button>
        ) : (
          <button
            onClick={() => {
              setDetail(null);
              setConfirmDeleteSaved({ id: tmpl.id, name: tmpl.name });
            }}
            className={`${actionClass} text-red-400 hover:bg-red-500/15`}
            data-testid="delete-saved-type-btn"
          >
            Delete from library
          </button>
        )}
      </>
    );
  };

  return (
    <div className="flex h-full flex-col bg-chrome-950">
      <div className="flex shrink-0 items-center justify-between border-b border-chrome-700 bg-chrome-900 px-6 py-4">
        <h1 className="text-xl font-semibold text-chrome-100">Element Types</h1>
        <div className="flex gap-2">
          <button
            onClick={() => navigate("/diagram")}
            className="rounded-md px-4 py-2 text-sm text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100"
          >
            Back to Diagram
          </button>
          <button
            onClick={() => setShowAddModal(true)}
            className="rounded-md bg-accent-500 px-4 py-2 text-sm font-medium text-chrome-950 hover:bg-accent-400"
            data-testid="add-type-btn"
          >
            Add Type
          </button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col">
        {/* Both headings live in one stretch row with a single bottom rule, so
            the two columns line up by construction rather than by matching
            paddings — the left one is taller, carrying the filters. */}
        <div className="flex shrink-0 border-b border-chrome-700 bg-chrome-900" data-testid="column-headers">
          {/* Heading, type filter, and search share one line and wrap only when
              the window is too narrow to hold them. */}
          <div
            className="flex w-1/2 flex-wrap items-start gap-x-3 gap-y-1.5 border-r border-chrome-700 px-5 py-2.5"
            data-testid="available-header"
          >
            <ColumnHeading title="Available" count={visibleLibrary.length} />

            <div
              role="tablist"
              aria-label="Element type"
              onKeyDown={handleTabKeys}
              className="flex min-h-7 min-w-0 flex-1 flex-wrap items-center gap-0.5"
            >
              {TYPE_TABS.map((t) => (
                <button
                  key={t}
                  role="tab"
                  id={`type-tab-${t}`}
                  data-testid={`type-tab-${t}`}
                  aria-selected={typeTab === t}
                  aria-controls="available-list"
                  tabIndex={typeTab === t ? 0 : -1}
                  onClick={() => selectTypeTab(t)}
                  className={`rounded-md px-2 py-1 text-[11px] leading-4 transition-colors ${
                    typeTab === t
                      ? "bg-accent-500/15 text-accent-300"
                      : "text-chrome-400 hover:bg-chrome-800 hover:text-chrome-100"
                  }`}
                >
                  {t === "all" ? "All" : elementTypeLabel(t)}
                </button>
              ))}
            </div>

            <div className="relative h-7 shrink-0">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                aria-hidden="true"
                className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-chrome-400"
              >
                <circle cx="11" cy="11" r="7" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    e.stopPropagation();
                    setSearch("");
                  }
                }}
                placeholder="Filter"
                aria-label="Filter available types by name"
                data-testid="type-search"
                className="h-7 w-36 rounded-md border border-chrome-700 bg-chrome-950 pl-7 pr-2 text-xs text-chrome-100 placeholder:text-chrome-400 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500"
              />
            </div>
          </div>

          <div className="flex w-1/2 items-start px-5 py-2.5" data-testid="diagram-header">
            <ColumnHeading title="In This Diagram" count={templates.length} />
          </div>
        </div>

        <div className="flex min-h-0 flex-1">
          {/* Left: the catalog you add from. Filters narrow this column only;
              the diagram column always shows everything. */}
          <div
            id="available-list"
            role="tabpanel"
            aria-labelledby={`type-tab-${typeTab}`}
            data-testid="available-list"
            className="w-1/2 overflow-y-auto border-r border-chrome-700 px-5 py-4"
          >
            {visibleLibrary.length === 0 ? (
              <EmptyMessage
                title="No available types match this filter"
                hint={query ? `Nothing named "${search.trim()}"` : undefined}
                testId="no-matches"
              >
                <button
                  onClick={() => {
                    setSearch("");
                    selectTypeTab("all");
                  }}
                  className="mt-3 rounded-md px-3 py-1.5 text-xs text-accent-300 hover:bg-chrome-800"
                >
                  Clear filters
                </button>
              </EmptyMessage>
            ) : (
              visibleLibrary.map(renderLibraryCard)
            )}
          </div>

          {/* Right: what this diagram actually holds. Adding from the left
              lands a copy here, scrolled into view and flashed. */}
          <div
            ref={diagramListRef}
            data-testid="diagram-list"
            className="w-1/2 overflow-y-auto px-5 py-4"
          >
            {templates.length === 0 ? (
              <EmptyMessage
                title="No element types defined yet"
                hint="Add one from the left, or create a new type from scratch"
                testId="empty-state"
              >
                <button
                  onClick={() => setShowAddModal(true)}
                  className="mt-4 rounded-md bg-accent-500 px-4 py-2 text-sm font-medium text-chrome-950 hover:bg-accent-400"
                >
                  Add Type
                </button>
              </EmptyMessage>
            ) : (
              templates.map(renderDiagramCard)
            )}
          </div>
        </div>
      </div>

      <TemplateDetailModal
        template={detail?.template ?? null}
        onClose={() => setDetail(null)}
        instanceCount={detail?.kind === "diagram" ? instanceCounts.get(detail.template.id) ?? 0 : undefined}
        badge={detail?.kind === "library" && detail.source === "builtin" ? "Read-only" : undefined}
        inDiagram={detail?.kind === "library" ? hasNamedCopy(detail.template.name, existingNames) : undefined}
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

      {confirmDeleteSaved && (
        <ConfirmDialog
          title="Delete Saved Type"
          message={`This will permanently remove "${confirmDeleteSaved.name}" from your saved types.`}
          confirmLabel="Delete"
          onCancel={() => setConfirmDeleteSaved(null)}
          onConfirm={handleDeleteSaved}
          backdropTestId="delete-saved-confirm-backdrop"
          confirmTestId="confirm-delete-saved-btn"
        />
      )}
    </div>
  );
}
