// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useState, useEffect, type Ref } from "react";
import type { SavedView } from "../utils/diagramFile";
import { usePointerKind } from "../hooks/usePointerKind";

interface ViewControlsProps {
  views: SavedView[];
  /** View whose camera the canvas currently shows (highlighted like Freeform's current scene). */
  activeViewId: string | null;
  /** Captures the current camera + collapse state as a new view immediately. */
  onSave: () => void;
  onLoad: (viewId: string) => void;
  /** Recaptures an existing view from the current camera + collapse state. */
  onUpdate: (viewId: string) => void;
  onRename: (viewId: string, name: string) => void;
  onDelete: (viewId: string) => void;
  zoomLevel?: number;
  onZoomChange?: (zoom: number) => void;
  /** Glides the camera back to 100% (animated, unlike onZoomChange). */
  onResetView?: () => void;
  onFitToScreen?: () => void;
  /**
   * The Views flyout's open state, when the editor holds it. It shares the
   * strip beside the toolbar with the Problems panel, so opening one closes
   * the other. Left out, the flyout keeps its own state.
   */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** The pill itself, for chrome that keeps clear of it. */
  rootRef?: Ref<HTMLDivElement>;
  /**
   * Where the pill starts, in pixels from the window's left edge, when the
   * toolbar stands in a strip on that edge and `left-4` would sit on it.
   */
  pillLeft?: number;
}

const iconBtn = "rounded-md p-1 text-chrome-300 transition-colors hover:bg-chrome-800 hover:text-chrome-100";
const pillBtn = "rounded-md p-1.5 text-chrome-300 transition-colors hover:bg-chrome-800 hover:text-chrome-100";

/**
 * Freeform-style horizontal view-controls pill in the bottom-left corner,
 * separate from the toolbar: inline zoom controls (out / percent / in /
 * reset), fit-to-screen, and a Views toggle. The views flyout is a numbered
 * list that grows out of the pill and stays open while you flip between
 * views. Click a row to glide there, "+" captures the current view instantly,
 * the hover actions recapture/rename/delete, double-click renames.
 */
export default function ViewControls({ views, activeViewId, onSave, onLoad, onUpdate, onRename, onDelete, zoomLevel = 1, onZoomChange, onResetView, onFitToScreen, open: openProp, onOpenChange, rootRef, pillLeft }: ViewControlsProps) {
  const [openState, setOpenState] = useState(false);
  // A finger has no hover to reveal a row's actions with, and no reliable
  // double tap to rename by, so on touch the actions stay in view
  const touch = usePointerKind() === "touch";
  const open = openProp ?? openState;
  const setOpen = (next: boolean | ((o: boolean) => boolean)) => {
    const value = typeof next === "function" ? next(open) : next;
    setOpenState(value);
    onOpenChange?.(value);
  };
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [zoomInput, setZoomInput] = useState("");

  const zoomPercent = Math.round(zoomLevel * 100);

  // Sync the text input when zoom changes externally (wheel, buttons, views)
  useEffect(() => {
    setZoomInput(String(zoomPercent));
  }, [zoomPercent]);

  const commitZoomInput = (input: HTMLInputElement) => {
    const parsed = parseInt(zoomInput, 10);
    if (!isNaN(parsed) && parsed >= 30 && parsed <= 500) {
      onZoomChange?.(parsed / 100);
    } else {
      setZoomInput(String(zoomPercent));
    }
    input.blur();
  };

  const confirmName = () => {
    const name = editingName.trim();
    if (editingId && name) onRename(editingId, name);
    setEditingId(null);
    setEditingName("");
  };

  const startRename = (view: SavedView) => {
    setEditingId(view.id);
    setEditingName(view.name);
  };

  const handleNameKeyDown = (e: React.KeyboardEvent) => {
    // Keep Escape/Enter from reaching the canvas shortcuts
    e.stopPropagation();
    if (e.key === "Enter") confirmName();
    if (e.key === "Escape") {
      setEditingId(null);
      setEditingName("");
    }
  };

  return (
    <div ref={rootRef} style={pillLeft !== undefined ? { left: pillLeft, marginLeft: 0 } : undefined} className="safe-b safe-l fixed bottom-6 left-4 z-40" data-testid="view-controls">
      {/* left-14 keeps the flyout clear of the vertical toolbar column; beside a strip, the pill already is */}
      {open && (
        <div
          style={pillLeft !== undefined ? { left: 0 } : undefined}
          className="flyout-in absolute bottom-full left-14 mb-2 w-64 origin-bottom-left rounded-xl border border-chrome-700 bg-chrome-900/95 shadow-2xl shadow-black/50 backdrop-blur"
          data-testid="views-panel"
        >
          <div className="flex items-center justify-between px-3 py-2.5">
            <p className="text-sm font-semibold text-chrome-100">Views</p>
            <button aria-label="Close" title="Close" onClick={() => setOpen(false)} className={iconBtn}>
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>
          <div className="max-h-80 overflow-y-auto px-2">
            {views.length === 0 && (
              <p className="px-2 pb-2 text-xs text-chrome-400">No views yet — press + to capture the current one.</p>
            )}
            <ul>
              {views.map((view, i) => {
                const active = view.id === activeViewId;
                return (
                  <li key={view.id} className="group">
                    {editingId === view.id ? (
                      <div className="px-2 py-1.5">
                        <input
                          autoFocus
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                          onKeyDown={handleNameKeyDown}
                          onBlur={confirmName}
                          aria-label="View name"
                          className="w-full rounded-md border border-chrome-700 bg-chrome-950 px-2 py-1 text-sm text-chrome-100 placeholder:text-chrome-400 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500"
                        />
                      </div>
                    ) : (
                      <button
                        onClick={() => onLoad(view.id)}
                        onDoubleClick={() => startRename(view)}
                        aria-current={active || undefined}
                        title={`Go to ${view.name}${i < 9 ? ` (${i + 1})` : ""}`}
                        className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors ${
                          active ? "bg-accent-500/15" : "hover:bg-chrome-800"
                        }`}
                        data-testid={`views-item-${i}`}
                      >
                        <span className={`w-4 shrink-0 text-center font-mono text-xs ${active ? "text-accent-400" : "text-chrome-400"}`}>
                          {i < 9 ? i + 1 : ""}
                        </span>
                        <span className={`min-w-0 flex-1 truncate text-sm ${active ? "text-accent-300" : "text-chrome-100"}`}>{view.name}</span>
                        <span className={`flex shrink-0 items-center gap-0.5 transition-opacity ${touch ? "" : "opacity-0 group-hover:opacity-100"}`}>
                          <span
                            role="button"
                            aria-label={`Update ${view.name}`}
                            title="Update to current view"
                            onClick={(e) => {
                              e.stopPropagation();
                              onUpdate(view.id);
                            }}
                            className={iconBtn}
                          >
                            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5">
                              <path d="M1 4v6h6" />
                              <path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10" />
                            </svg>
                          </span>
                          <span
                            role="button"
                            aria-label={`Rename ${view.name}`}
                            title="Rename"
                            onClick={(e) => {
                              e.stopPropagation();
                              startRename(view);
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
                );
              })}
            </ul>
          </div>
          <div className="mt-1 border-t border-chrome-700/60 p-2">
            <button
              onClick={onSave}
              title="Capture the current view as a new view"
              className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-chrome-300 transition-colors hover:bg-chrome-800 hover:text-chrome-100"
              data-testid="views-add-btn"
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
              Add View
            </button>
          </div>
        </div>
      )}
      <div className="touch-roomy flex items-center gap-0.5 rounded-xl border border-chrome-700 bg-chrome-900/95 p-1 shadow-lg shadow-black/40 backdrop-blur">
        <button
          aria-label="Zoom out"
          title="Zoom out (Shift+Minus)"
          onClick={() => onZoomChange?.(Math.max(0.3, zoomLevel / 1.2))}
          className={pillBtn}
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
            <line x1="5" y1="12" x2="19" y2="12" />
          </svg>
        </button>
        <div className="flex w-12 shrink-0 items-center justify-center">
          <input
            type="text"
            inputMode="numeric"
            aria-label="Zoom percentage"
            value={zoomInput}
            onChange={(e) => setZoomInput(e.target.value)}
            onKeyDown={(e) => {
              // Keep digits from triggering the saved-view shortcuts
              e.stopPropagation();
              if (e.key === "Enter") commitZoomInput(e.target as HTMLInputElement);
            }}
            onBlur={() => setZoomInput(String(zoomPercent))}
            style={{ width: `${Math.max(zoomInput.length, 1)}ch` }}
            className="rounded bg-transparent text-center font-mono text-xs text-chrome-200 outline-none focus:ring-1 focus:ring-accent-500"
          />
          <span className="font-mono text-xs text-chrome-400">%</span>
        </div>
        <button
          aria-label="Zoom in"
          title="Zoom in (Shift+Plus)"
          onClick={() => onZoomChange?.(Math.min(5, zoomLevel * 1.2))}
          className={pillBtn}
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
            <line x1="12" y1="5" x2="12" y2="19" />
            <line x1="5" y1="12" x2="19" y2="12" />
          </svg>
        </button>
        <button
          aria-label="Reset zoom"
          title="Home view (100%)"
          onClick={onResetView}
          className={pillBtn}
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
            <path d="M4 11l8-7 8 7" />
            <path d="M6 9.25V20h12V9.25" />
            <path d="M10 20v-5h4v5" />
          </svg>
        </button>
        <button
          aria-label="Fit to screen"
          title="Fit to screen"
          onClick={onFitToScreen}
          className={pillBtn}
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
            <path d="M8 3H5a2 2 0 0 0-2 2v3" />
            <path d="M21 8V5a2 2 0 0 0-2-2h-3" />
            <path d="M3 16v3a2 2 0 0 0 2 2h3" />
            <path d="M16 21h3a2 2 0 0 0 2-2v-3" />
          </svg>
        </button>
        <span className="mx-0.5 h-5 w-px bg-chrome-700" />
        <button
          onClick={() => setOpen((o) => !o)}
          aria-label="Views"
          title="Saved views"
          className={open ? "rounded-md p-1.5 bg-accent-500/20 text-accent-400 transition-colors" : pillBtn}
          data-testid="views-pill"
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
            <rect x="3" y="7" width="14" height="12" rx="2" />
            <path d="M8 3h11a2 2 0 0 1 2 2v9" />
          </svg>
        </button>
      </div>
    </div>
  );
}
