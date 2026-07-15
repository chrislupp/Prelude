import { useEffect, useRef, useState } from "react";
import type { SavedView } from "../utils/diagramFile";

interface ViewsPanelProps {
  views: SavedView[];
  onSave: (name: string) => void;
  onLoad: (viewId: string) => void;
  onRename: (viewId: string, name: string) => void;
  onDelete: (viewId: string) => void;
}

const iconBtn = "rounded-md p-1 text-chrome-300 transition-colors hover:bg-chrome-800 hover:text-chrome-100";

/**
 * Bottom-center "Views" pill opening a panel of saved views: click a view to
 * load it, "+" saves the current one, pencil renames inline, pin keeps the
 * panel open across loads. Ported from the n2viewer view drawer.
 */
export default function ViewsPanel({ views, onSave, onLoad, onRename, onDelete }: ViewsPanelProps) {
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [creating, setCreating] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  // Click-away closes when unpinned (capture phase to beat d3's stopPropagation)
  useEffect(() => {
    if (!open || pinned) return;
    const handleClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", handleClick, true);
    return () => document.removeEventListener("pointerdown", handleClick, true);
  }, [open, pinned]);

  const close = () => {
    setOpen(false);
    setPinned(false);
    setCreating(false);
    setEditingId(null);
  };

  const startCreating = () => {
    setEditingId(null);
    setCreating(true);
    setEditingName(`View ${views.length + 1}`);
  };

  const confirmName = () => {
    const name = editingName.trim();
    if (creating) {
      if (name) onSave(name);
      setCreating(false);
    } else if (editingId) {
      if (name) onRename(editingId, name);
      setEditingId(null);
    }
    setEditingName("");
  };

  const cancelEdit = () => {
    setCreating(false);
    setEditingId(null);
    setEditingName("");
  };

  const handleNameKeyDown = (e: React.KeyboardEvent) => {
    // Keep Escape/Enter from reaching the canvas shortcuts
    e.stopPropagation();
    if (e.key === "Enter") confirmName();
    if (e.key === "Escape") cancelEdit();
  };

  const nameInput = (
    <input
      autoFocus
      value={editingName}
      onChange={(e) => setEditingName(e.target.value)}
      onKeyDown={handleNameKeyDown}
      onBlur={confirmName}
      aria-label="View name"
      className="w-full rounded-md border border-chrome-700 bg-chrome-950 px-2 py-1 text-sm text-chrome-100 placeholder:text-chrome-400 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500"
    />
  );

  return (
    <div ref={rootRef} className="fixed bottom-6 left-1/2 z-40 -translate-x-1/2" data-testid="views-root">
      {open && (
        <div
          className="absolute bottom-full left-1/2 mb-2 w-72 -translate-x-1/2 rounded-xl border border-chrome-700 bg-chrome-900/95 shadow-2xl shadow-black/50 backdrop-blur"
          data-testid="views-panel"
        >
          <div className="flex items-center justify-between px-3 py-2.5">
            <p className="text-sm font-semibold text-chrome-100">Saved Views</p>
            <div className="flex items-center gap-1">
              <button aria-label="Save current view" title="Save current view" onClick={startCreating} className={iconBtn} data-testid="views-add-btn">
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
                  <line x1="12" y1="5" x2="12" y2="19" />
                  <line x1="5" y1="12" x2="19" y2="12" />
                </svg>
              </button>
              <button
                aria-label={pinned ? "Unpin panel" : "Pin panel"}
                title={pinned ? "Unpin panel" : "Pin panel (stays open when loading views)"}
                onClick={() => setPinned((p) => !p)}
                className={pinned ? "rounded-md p-1 text-accent-400 transition-colors hover:bg-chrome-800" : iconBtn}
                data-testid="views-pin-btn"
              >
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={`h-4 w-4 transition-transform ${pinned ? "-rotate-45" : ""}`}>
                  <path d="M12 17v5" />
                  <path d="M9 3h6l-1 7 3 2v2H7v-2l3-2-1-7z" />
                </svg>
              </button>
              <button aria-label="Close" title="Close" onClick={close} className={iconBtn}>
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>
          </div>
          <div className="max-h-80 overflow-y-auto px-2 pb-2">
            {views.length === 0 && !creating && (
              <p className="px-2 pb-2 text-xs text-chrome-400">No saved views yet — press + to capture the current one.</p>
            )}
            <ul>
              {views.map((view, i) => (
                <li key={view.id} className="group">
                  {editingId === view.id ? (
                    <div className="px-2 py-1.5">{nameInput}</div>
                  ) : (
                    <button
                      onClick={() => {
                        onLoad(view.id);
                        if (!pinned) setOpen(false);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-chrome-800"
                      data-testid={`views-item-${i}`}
                    >
                      <span className="w-4 shrink-0 text-center font-mono text-xs text-chrome-400">{i < 9 ? i + 1 : ""}</span>
                      <span className="min-w-0 flex-1 truncate text-sm text-chrome-100">{view.name}</span>
                      <span className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                        <span
                          role="button"
                          aria-label={`Rename ${view.name}`}
                          title="Rename"
                          onClick={(e) => {
                            e.stopPropagation();
                            setCreating(false);
                            setEditingId(view.id);
                            setEditingName(view.name);
                          }}
                          className={iconBtn}
                        >
                          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5">
                            <path d="M17 3a2.83 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z" />
                          </svg>
                        </span>
                        <span
                          role="button"
                          aria-label={`Delete ${view.name}`}
                          title="Delete"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDelete(view.id);
                          }}
                          className="rounded-md p-1 text-chrome-300 transition-colors hover:bg-red-500/15 hover:text-red-300"
                        >
                          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5">
                            <line x1="18" y1="6" x2="6" y2="18" />
                            <line x1="6" y1="6" x2="18" y2="18" />
                          </svg>
                        </span>
                      </span>
                    </button>
                  )}
                </li>
              ))}
              {creating && <li className="px-2 py-1.5">{nameInput}</li>}
            </ul>
          </div>
        </div>
      )}
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-1.5 rounded-full border border-chrome-700 bg-chrome-900/90 px-4 py-2 text-xs text-chrome-200 shadow-lg shadow-black/30 backdrop-blur transition-colors hover:bg-chrome-800 hover:text-chrome-100"
        data-testid="views-pill"
      >
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5">
          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
        Views
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={`h-3 w-3 transition-transform ${open ? "rotate-180" : ""}`}>
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>
    </div>
  );
}
