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

import { useState, useEffect, useRef, type Ref } from "react";
import type { SavedView } from "../utils/diagramFile";
import { formatShiftKey } from "../utils/shortcuts";
import { commandShortcut } from "../utils/appMenu";
import { hasRendererMenu } from "../utils/desktop";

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
  /** The pill and its flyout, for chrome that keeps clear of them. */
  rootRef?: Ref<HTMLDivElement>;
  /**
   * Where the pill starts, in pixels from the window's left edge, when the
   * toolbar stands in a strip on that edge (iPhone Duo) and `left-4` would sit
   * on it. Unset everywhere else, where the pill keeps its corner.
   */
  pillLeft?: number;
}

/**
 * The chord a tooltip names for a camera command. Where the host's menu bar is
 * drawn from the renderer's own description, the tooltip says what that menu
 * says. Elsewhere the menu belongs to the host and zooms the whole window on
 * the action key, so the canvas is zoomed with Shift.
 */
function cameraShortcut(command: string, shiftKey: string): string {
  return (hasRendererMenu() && commandShortcut(command)) || formatShiftKey(shiftKey);
}

const iconBtn = "rounded-md p-1 text-chrome-300 transition-colors hover:bg-chrome-800 hover:text-chrome-100";
// 32px targets around 18px icons, the rail's proportions at the pill's size
const pillBtn = "rounded-md p-[7px] text-chrome-300 transition-colors hover:bg-chrome-800 hover:text-chrome-100 active:bg-chrome-700";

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
  const open = openProp ?? openState;
  const setOpen = (next: boolean | ((o: boolean) => boolean)) => {
    const value = typeof next === "function" ? next(open) : next;
    setOpenState(value);
    onOpenChange?.(value);
  };
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [zoomInput, setZoomInput] = useState("");

  const trigger = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const [nameError, setNameError] = useState(false);
  const [zoomError, setZoomError] = useState(false);
  const dismiss = () => {
    setOpen(false);
    trigger.current?.focus();
  };
  useEffect(() => {
    if (open) closeButton.current?.focus({ preventScroll: true });
    else setEditingId(null);
  }, [open]);
  const zoomPercent = Math.round(zoomLevel * 100);

  // Sync the text input when zoom changes externally (wheel, buttons, views)
  useEffect(() => {
    setZoomInput(String(zoomPercent));
    setZoomError(false);
  }, [zoomPercent]);

  const zoomValid = /^\d+(?:\.\d*)?$/.test(zoomInput.trim()) && Number(zoomInput) >= 30 && Number(zoomInput) <= 500;
  useEffect(() => { if (zoomValid) setZoomError(false); }, [zoomValid]);
  const commitZoomInput = (input: HTMLInputElement) => {
    if (zoomValid) {
      onZoomChange?.(Number(zoomInput) / 100);
    } else {
      setZoomError(true);
      input.select();
      return;
    }
    input.blur();
  };

  const confirmName = () => {
    const name = editingName.trim();
    if (!name) { setNameError(true); return; }
    if (editingId) onRename(editingId, name);
    setEditingId(null);
    setEditingName("");
  };

  const startRename = (view: SavedView) => {
    setNameError(false);
    setEditingId(view.id);
    setEditingName(view.name);
  };

  const handleNameKeyDown = (e: React.KeyboardEvent) => {
    // Keep Escape/Enter from reaching the canvas shortcuts
    e.stopPropagation();
    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      confirmName();
      if (editingName.trim()) requestAnimationFrame(() => closeButton.current?.focus());
    }
    if (e.key === "Escape") {
      setEditingId(null);
      setEditingName("");
      requestAnimationFrame(() => closeButton.current?.focus());
    }
  };

  return (
    <div
      ref={rootRef}
      // Measured from the strip, so the safe-area inset is already in it
      style={pillLeft !== undefined ? { left: pillLeft, marginLeft: 0 } : undefined}
      className="safe-b safe-l fixed bottom-6 left-4 z-40"
      data-testid="view-controls"
    >
      {zoomError && <p id="zoom-error" role="alert" className="absolute bottom-full z-10 mb-2 rounded-md bg-chrome-900 px-3 py-1 text-xs text-error-400 shadow-float">Enter a zoom from 30% to 500%.</p>}
      {/* left-14 keeps the flyout clear of the vertical toolbar column; beside a strip the pill already is */}
      {open && (
        <div
          style={pillLeft !== undefined ? { left: 0 } : undefined}
          className="flyout-in absolute bottom-full left-14 mb-2 w-64 origin-bottom-left rounded-xl bg-chrome-900 shadow-float"
          id="views-panel" role="region" aria-label="Saved views"
          onKeyDown={event => {
            if (event.key === "Escape") { event.stopPropagation(); dismiss(); }
          }}
          data-testid="views-panel"
        >
          <div className="flex items-center justify-between px-3 py-2.5">
            <p className="text-sm font-semibold text-chrome-100">Views</p>
            <button ref={closeButton} aria-label="Close" title="Close" onClick={dismiss} className={iconBtn}>
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>
          <div className="max-h-80 overflow-y-auto px-2">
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
                          required aria-invalid={nameError || undefined} aria-describedby={nameError ? "view-name-error" : undefined}
                          onChange={(e) => { setEditingName(e.target.value); if (e.target.value.trim()) setNameError(false); }}
                          onKeyDown={handleNameKeyDown}
                          onBlur={confirmName}
                          aria-label="View name"
                          className="w-full rounded-md border border-chrome-500 bg-chrome-950 px-2 py-1 text-sm text-chrome-100 placeholder:text-chrome-400 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500"
                        />
                        {nameError && <p id="view-name-error" role="alert" className="text-xs text-error-400">Enter a view name or press Escape to cancel.</p>}
                      </div>
                    ) : (
                      // The row's actions are siblings of the button that goes
                      // to the view, not children of it: a button inside a
                      // button cannot be focused, so they were unreachable from
                      // the keyboard. They show on hover, on keyboard focus,
                      // and always under a finger, which has no hover to wait
                      // for.
                      <div
                        className={`flex items-center rounded-lg transition-colors ${
                          active ? "bg-accent-500/15" : "hover:bg-chrome-800"
                        }`}
                      >
                        <button
                          onClick={() => onLoad(view.id)}
                          onDoubleClick={() => startRename(view)}
                          aria-current={active || undefined}
                          title={`Go to ${view.name}${i < 9 ? ` (${i + 1})` : ""}`}
                          className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-1.5 text-left"
                          data-testid={`views-item-${i}`}
                        >
                          <span className={`w-4 shrink-0 text-center font-mono text-xs ${active ? "text-accent-400" : "text-chrome-400"}`}>
                            {i < 9 ? i + 1 : ""}
                          </span>
                          <span className={`min-w-0 flex-1 truncate text-sm ${active ? "text-accent-300" : "text-chrome-100"}`}>{view.name}</span>
                        </button>
                        <span className="flex shrink-0 items-center gap-0.5 pr-1 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 pointer-coarse:opacity-100">
                          <button
                            aria-label={`Update ${view.name}`}
                            title="Update to the current view"
                            onClick={() => onUpdate(view.id)}
                            className={iconBtn}
                          >
                            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5">
                              <path d="M1 4v6h6" />
                              <path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10" />
                            </svg>
                          </button>
                          <button
                            aria-label={`Rename ${view.name}`}
                            title={`Rename ${view.name}`}
                            onClick={() => startRename(view)}
                            className={iconBtn}
                          >
                            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5">
                              <path d="M17 3a2.83 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z" />
                            </svg>
                          </button>
                          <button
                            aria-label={`Delete ${view.name}`}
                            title={`Delete ${view.name}`}
                            onClick={() => onDelete(view.id)}
                            className="rounded-md p-1 text-chrome-300 transition-colors hover:bg-error-500/15 hover:text-error-300"
                          >
                            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5">
                              <line x1="18" y1="6" x2="6" y2="18" />
                              <line x1="6" y1="6" x2="18" y2="18" />
                            </svg>
                          </button>
                        </span>
                      </div>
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
      <div data-view-pill className="touch-roomy flex items-center gap-0.5 rounded-xl bg-chrome-900 p-1 shadow-float">
        <button
          aria-label="Zoom out"
          title={`Zoom out (${cameraShortcut("zoom-out", "minus")})`}
          onClick={() => onZoomChange?.(Math.max(0.3, zoomLevel / 1.2))}
          className={pillBtn}
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" className="h-[18px] w-[18px]">
            <line x1="5" y1="12" x2="19" y2="12" />
          </svg>
        </button>
        <div className="flex w-12 shrink-0 items-center justify-center">
          <input
            type="text"
            inputMode="numeric"
            aria-label="Zoom percentage"
            value={zoomInput}
            aria-invalid={zoomError || undefined} aria-describedby={zoomError ? "zoom-error" : undefined}
            onChange={(e) => setZoomInput(e.target.value)}
            onKeyDown={(e) => {
              // Keep digits from triggering the saved-view shortcuts
              e.stopPropagation();
              if (e.nativeEvent.isComposing) return;
              if (e.key === "Enter") commitZoomInput(e.currentTarget);
              if (e.key === "Escape") {
                setZoomInput(String(zoomPercent));
                setZoomError(false);
              }
            }}
            onBlur={() => {
              if (!zoomValid) setZoomError(true);
              else setZoomInput(String(zoomPercent));
            }}
            style={{ width: `${Math.min(8, Math.max(zoomInput.length, 1))}ch` }}
            className="rounded bg-transparent text-center font-mono text-xs text-chrome-200 outline-none focus:ring-1 focus:ring-accent-500"
          />
          <span className="font-mono text-xs text-chrome-400">%</span>
        </div>
        <button
          aria-label="Zoom in"
          title={`Zoom in (${cameraShortcut("zoom-in", "plus")})`}
          onClick={() => onZoomChange?.(Math.min(5, zoomLevel * 1.2))}
          className={pillBtn}
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" className="h-[18px] w-[18px]">
            <line x1="12" y1="5" x2="12" y2="19" />
            <line x1="5" y1="12" x2="19" y2="12" />
          </svg>
        </button>
        {/* "1:1" rather than a house: the rail's house leaves the diagram, and
            two houses meaning two things is one too many. */}
        <button
          aria-label="Actual size 1:1"
          title={`Actual size (${cameraShortcut("zoom-reset", "0")})`}
          onClick={onResetView}
          className={`${pillBtn} min-w-8 text-xs font-semibold tabular-nums`}
        >
          1:1
        </button>
        <button
          aria-label="Fit to screen"
          title={`Fit to screen (${cameraShortcut("zoom-fit", "1")})`}
          onClick={onFitToScreen}
          className={pillBtn}
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" className="h-[18px] w-[18px]">
            <path d="M8 3H5a2 2 0 0 0-2 2v3" />
            <path d="M21 8V5a2 2 0 0 0-2-2h-3" />
            <path d="M3 16v3a2 2 0 0 0 2 2h3" />
            <path d="M16 21h3a2 2 0 0 0 2-2v-3" />
          </svg>
        </button>
        <span className="mx-0.5 h-5 w-px bg-chrome-700" />
        <button
          onClick={() => setOpen((o) => !o)}
          ref={trigger} aria-expanded={open} aria-controls={open ? "views-panel" : undefined}
          aria-label="Views"
          title="Saved views"
          className={open ? "rounded-md p-[7px] bg-accent-500/15 text-accent-400 transition-colors" : pillBtn}
          data-testid="views-pill"
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" className="h-[18px] w-[18px]">
            <rect x="3" y="7" width="14" height="12" rx="2" />
            <path d="M8 3h11a2 2 0 0 1 2 2v9" />
          </svg>
        </button>
      </div>
    </div>
  );
}
