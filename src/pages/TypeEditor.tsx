import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useDiagram } from "../context/DiagramContext";
import TemplateModal from "../components/TemplateModal";
import type { TemplateValues } from "../components/TemplateModal";
import {
  loadSavedTemplates,
  saveTemplate,
  deleteSavedTemplate,
  duplicateTemplateToLibrary,
} from "../utils/savedTemplates";
import { BUILTIN_ELEMENT_TEMPLATES } from "../utils/builtinTemplates";
import { uniqueTemplateName } from "../utils/templateNaming";
import { isElectron } from "../utils/desktop";
import type { N2Template } from "mdo-n2";

const TYPE_LABELS: Record<string, string> = {
  explicit: "Explicit",
  implicit: "Implicit",
  solver: "Solver",
  driver: "Driver",
  datablock: "Datablock",
};

function countLinkedElements(disciplines: { templateId?: string; children: any[] }[], templateId: string): number {
  let count = 0;
  const walk = (elems: { templateId?: string; children: any[] }[]) => {
    for (const el of elems) {
      if (el.templateId === templateId) count++;
      walk(el.children);
    }
  };
  walk(disciplines);
  return count;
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
      if (e.key === "Escape" && !showAddModal && !editingTemplate && !confirmDelete && !confirmDeleteSaved) {
        navigate("/diagram");
      }
      if (e.key === "n" && !showAddModal && !editingTemplate && !confirmDelete && !confirmDeleteSaved) {
        setShowAddModal(true);
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [navigate, showAddModal, editingTemplate, confirmDelete, confirmDeleteSaved]);

  const templates = n2Data?.templates ?? [];
  const disciplines = n2Data?.disciplines ?? [];
  const existingNames = templates.map((t) => t.name);

  const handleAdd = (name: string, type: string, inputs: string[], outputs: string[]) => {
    addTemplate(name, type, inputs, outputs);
    setShowAddModal(false);
  };

  const handleEdit = (name: string, type: string, inputs: string[], outputs: string[]) => {
    if (editingTemplate) {
      updateTemplate(editingTemplate.id, name, type, inputs, outputs);
      setEditingTemplate(null);
    }
  };

  const handleDeleteClick = (id: string, name: string) => {
    const instanceCount = countLinkedElements(disciplines, id);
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
    addTemplate(name, tmpl.type, [...tmpl.inputs], [...tmpl.outputs]);
  };

  const handleDuplicateBuiltin = async (tmpl: N2Template) => {
    try {
      await duplicateTemplateToLibrary(tmpl, savedTemplates);
      refreshSaved();
    } catch (e) {
      console.error("Failed to duplicate built-in type:", e);
    }
  };

  const renderTemplateCard = (tmpl: N2Template, options: {
    instanceCount?: number;
    badge?: React.ReactNode;
    actions: React.ReactNode;
  }) => (
    <div
      key={tmpl.id}
      className="rounded-xl border border-chrome-700 bg-chrome-900 p-4 shadow-lg shadow-black/20"
      data-testid="template-card"
    >
      <div className="mb-2 flex items-start justify-between">
        <div>
          <h3 className="font-medium text-chrome-100" data-testid="template-card-name">{tmpl.name}</h3>
          <span className="mt-0.5 inline-block rounded bg-chrome-800 px-2 py-0.5 font-mono text-xs text-chrome-300" data-testid="template-card-type">
            {TYPE_LABELS[tmpl.type] ?? tmpl.type}
          </span>
        </div>
        {options.instanceCount !== undefined && (
          <span className="text-xs text-chrome-400" data-testid="template-card-instances">
            {options.instanceCount} {options.instanceCount === 1 ? "instance" : "instances"}
          </span>
        )}
        {options.badge !== undefined && (
          <span
            className="rounded-full border border-chrome-700 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wide text-chrome-400"
            data-testid="template-card-badge"
          >
            {options.badge}
          </span>
        )}
      </div>

      {tmpl.inputs.length > 0 && (
        <div className="mb-1 flex flex-wrap gap-1">
          {tmpl.inputs.map((val) => (
            <span key={val} className="rounded-full bg-sky-500/15 px-2 py-0.5 font-mono text-xs text-sky-300">
              {val}
            </span>
          ))}
        </div>
      )}
      {tmpl.outputs.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-1">
          {tmpl.outputs.map((val) => (
            <span key={val} className="rounded-full bg-accent-500/15 px-2 py-0.5 font-mono text-xs text-accent-300">
              {val}
            </span>
          ))}
        </div>
      )}

      <div className="mt-3 flex gap-2 border-t border-chrome-700 pt-3">
        {options.actions}
      </div>
    </div>
  );

  return (
    <div className="flex h-full flex-col bg-chrome-950">
      <div className="flex items-center justify-between border-b border-chrome-700 bg-chrome-900 px-6 py-4">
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

      <div className="flex-1 overflow-auto p-6">
        {/* Diagram Types Section */}
        <div className="mb-8" data-testid="diagram-types-section">
          <h2 className="mb-3 font-mono text-sm font-semibold uppercase tracking-wide text-chrome-400">Diagram Types</h2>
          {templates.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-chrome-400" data-testid="empty-state">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" className="mb-3 h-12 w-12">
                <rect x="3" y="3" width="7" height="7" />
                <rect x="14" y="3" width="7" height="7" />
                <rect x="3" y="14" width="7" height="7" />
                <rect x="14" y="14" width="7" height="7" />
              </svg>
              <p className="text-sm">No element types defined yet</p>
              <p className="mt-1 text-xs">Create reusable element blueprints to speed up diagram building</p>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {templates.map((tmpl) => {
                const instanceCount = countLinkedElements(disciplines, tmpl.id);
                const isSaved = savedIds.has(tmpl.id);
                return renderTemplateCard(tmpl, {
                  instanceCount,
                  actions: (
                    <>
                      <button
                        onClick={() =>
                          setEditingTemplate({
                            id: tmpl.id,
                            values: { name: tmpl.name, type: tmpl.type, inputs: [...tmpl.inputs], outputs: [...tmpl.outputs] },
                          })
                        }
                        className="rounded px-3 py-1 text-xs text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100"
                        data-testid="edit-type-btn"
                      >
                        Edit
                      </button>
                      <button
                        onClick={() => handleDeleteClick(tmpl.id, tmpl.name)}
                        className="rounded px-3 py-1 text-xs text-red-400 hover:bg-red-500/15"
                        data-testid="delete-type-btn"
                      >
                        Delete
                      </button>
                      <button
                        onClick={() => handleSave(tmpl)}
                        className={`ml-auto rounded px-3 py-1 text-xs ${
                          isSaved
                            ? "text-accent-400 hover:bg-accent-500/15"
                            : "text-sky-400 hover:bg-sky-500/15"
                        }`}
                        data-testid="save-type-btn"
                      >
                        {isSaved ? "Saved" : "Save"}
                      </button>
                    </>
                  ),
                });
              })}
            </div>
          )}
        </div>

        {/* Saved Types Section */}
        {savedTemplates.length > 0 && (
          <div className="mb-8" data-testid="saved-types-section">
            <h2 className="mb-3 font-mono text-sm font-semibold uppercase tracking-wide text-chrome-400">Saved Types</h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {savedTemplates.map((tmpl) =>
                renderTemplateCard(tmpl, {
                  actions: (
                    <>
                      <button
                        onClick={() => handleAddToDiagram(tmpl)}
                        className="rounded px-3 py-1 text-xs text-sky-400 hover:bg-sky-500/15"
                        data-testid="add-to-diagram-btn"
                      >
                        Add to Diagram
                      </button>
                      <button
                        onClick={() => setConfirmDeleteSaved({ id: tmpl.id, name: tmpl.name })}
                        className="rounded px-3 py-1 text-xs text-red-400 hover:bg-red-500/15"
                        data-testid="delete-saved-type-btn"
                      >
                        Delete
                      </button>
                    </>
                  ),
                })
              )}
            </div>
          </div>
        )}

        {/* Built-in Types Section */}
        <div data-testid="builtin-types-section">
          <h2 className="mb-1 font-mono text-sm font-semibold uppercase tracking-wide text-chrome-400">Built-in Types</h2>
          <p className="mb-3 text-xs text-chrome-400">
            Read-only types that ship with Prelude — duplicate one to make it yours.
          </p>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {BUILTIN_ELEMENT_TEMPLATES.map((tmpl) =>
              renderTemplateCard(tmpl, {
                badge: "Read-only",
                actions: (
                  <>
                    <button
                      onClick={() => handleAddToDiagram(tmpl)}
                      className="rounded px-3 py-1 text-xs text-sky-400 hover:bg-sky-500/15"
                      data-testid="add-to-diagram-btn"
                    >
                      Add to Diagram
                    </button>
                    <button
                      onClick={() => handleDuplicateBuiltin(tmpl)}
                      disabled={!isElectron()}
                      title={isElectron() ? undefined : "Available in the desktop app"}
                      className="rounded px-3 py-1 text-xs text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent"
                      data-testid="duplicate-builtin-btn"
                    >
                      Duplicate
                    </button>
                  </>
                ),
              })
            )}
          </div>
        </div>
      </div>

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
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
          onClick={() => setConfirmDelete(null)}
          data-testid="delete-confirm-backdrop"
        >
          <div
            className="w-80 rounded-xl border border-chrome-700 bg-chrome-900 p-6 shadow-2xl shadow-black/50"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="mb-2 font-semibold text-chrome-100">Delete Type</h3>
            <p className="mb-4 text-sm text-chrome-300">
              This will unlink {confirmDelete.instanceCount} {confirmDelete.instanceCount === 1 ? "element" : "elements"} from "{confirmDelete.name}". The elements will keep their current values but become independent.
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setConfirmDelete(null)}
                className="rounded-md px-4 py-2 text-sm text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmDelete}
                className="rounded-md bg-red-500 px-4 py-2 text-sm font-medium text-white hover:bg-red-400"
                data-testid="confirm-delete-btn"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmDeleteSaved && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
          onClick={() => setConfirmDeleteSaved(null)}
          data-testid="delete-saved-confirm-backdrop"
        >
          <div
            className="w-80 rounded-xl border border-chrome-700 bg-chrome-900 p-6 shadow-2xl shadow-black/50"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="mb-2 font-semibold text-chrome-100">Delete Saved Type</h3>
            <p className="mb-4 text-sm text-chrome-300">
              This will permanently remove "{confirmDeleteSaved.name}" from your saved types.
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setConfirmDeleteSaved(null)}
                className="rounded-md px-4 py-2 text-sm text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100"
              >
                Cancel
              </button>
              <button
                onClick={handleDeleteSaved}
                className="rounded-md bg-red-500 px-4 py-2 text-sm font-medium text-white hover:bg-red-400"
                data-testid="confirm-delete-saved-btn"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
