// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import type { Ref } from "react";
import { useNavigate } from "react-router";
import { ariaKeyShortcut, formatActionShortcut } from "../utils/shortcuts";

export type ToolMode = "pan" | "select" | "connections" | "processes" | "export";

interface ToolbarProps {
  activeMode?: ToolMode;
  onModeChange?: (mode: ToolMode) => void;
  onSave?: () => void;
  dirty?: boolean;
  onHome?: () => void;
  onUndo?: () => void;
  onRedo?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onSettings?: () => void;
  /** Toggles the Problems panel; the button is only drawn when this is given. */
  onProblems?: () => void;
  problemsOpen?: boolean;
  /** Errors and warnings only — notes never light the badge. */
  problemCounts?: { error: number; warning: number };
  /** The toolbar column itself, for chrome that lines up with it. */
  rootRef?: Ref<HTMLDivElement>;
}

const btn = "rounded-md p-2 text-chrome-300 transition-colors hover:bg-chrome-800 hover:text-chrome-100 active:bg-chrome-700";
// The current tool is a solid key on the ink plate, not a tint: it has to be
// findable from across a room on a projector.
const btnActive = "rounded-md p-2 bg-accent-solid text-accent-ink transition-colors";
// An open panel's toggle is tinted, not solid: the solid key means one thing,
// the current tool, and two of them would say there are two.
const btnOpen = "rounded-md p-2 bg-accent-500/15 text-accent-400 transition-colors";

export default function Toolbar({ activeMode = "pan", onModeChange, onSave, dirty = false, onHome, onUndo, onRedo, canUndo = false, canRedo = false, onSettings, onProblems, problemsOpen = false, problemCounts, rootRef }: ToolbarProps) {
  const errorCount = problemCounts?.error ?? 0;
  const badgeCount = errorCount + (problemCounts?.warning ?? 0);
  const navigate = useNavigate();
  return (
    <div ref={rootRef} data-tooltip-side="right" className="touch-roomy safe-l absolute left-4 top-1/2 flex -translate-y-1/2 flex-col gap-0.5 rounded-xl bg-chrome-900 p-1 shadow-float">
      <button
        onClick={() => (onHome ? onHome() : navigate("/"))}
        aria-label="Home"
        title={`Home (${formatActionShortcut("h", { shift: true })})`}
        className={btn}
      >
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
          <path d="M3 12L12 3l9 9" />
          <path d="M9 21V12h6v9" />
        </svg>
      </button>
      <button
        onClick={() => navigate("/library", { state: { from: "/diagram" } })}
        aria-label="Types"
        title="Element types in the Library (T)"
        className={btn}
      >
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
          <rect x="3" y="3" width="7" height="7" />
          <rect x="14" y="3" width="7" height="7" />
          <rect x="3" y="14" width="7" height="7" />
          <rect x="14" y="14" width="7" height="7" />
        </svg>
      </button>
      <hr className="mx-1.5 my-1 border-chrome-700" />
      <button
        aria-label="Pan"
        title="Pan (V)"
        onClick={() => onModeChange?.("pan")}
        className={activeMode === "pan" ? btnActive : btn}
      >
        {/* Filled, beside Edit's outline: the pair reads like Adobe's two
            selection tools — this one inspects and moves the view, the
            outline one edits. The fill is the difference, on purpose. */}
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
          <path d="M3 3l7.07 16.97 2.51-7.39 7.39-2.51L3 3z" />
          <path d="M13 13l6 6" fill="none" />
        </svg>
      </button>
      <button
        aria-label="Edit"
        title="Edit (A)"
        onClick={() => onModeChange?.("select")}
        className={activeMode === "select" ? btnActive : btn}
      >
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
          <path d="M3 3l7.07 16.97 2.51-7.39 7.39-2.51L3 3z" />
          <path d="M13 13l6 6" />
        </svg>
      </button>
      <button
        aria-label="Edit connections"
        title="Edit connections (C)"
        onClick={() => onModeChange?.("connections")}
        className={activeMode === "connections" ? btnActive : btn}
      >
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
          {/* A data band turning down through a coupling point, drawn as the
              ring the diagram draws */}
          <path d="M3 8h8" />
          <path d="M14 11v9" />
          <circle cx="14" cy="8" r="3" />
        </svg>
      </button>
      <button
        aria-label="Edit processes"
        title="Edit processes (X)"
        onClick={() => onModeChange?.("processes")}
        className={activeMode === "processes" ? btnActive : btn}
      >
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
          {/* A process line: steps along, down, and along again to an arrow */}
          <path d="M3 6h7v12h9" />
          <path d="M16 15l3 3-3 3" />
        </svg>
      </button>
      <hr className="mx-1.5 my-1 border-chrome-700" />
      <button
        aria-label="Undo"
        title={`Undo (${formatActionShortcut("z")})`}
        onClick={onUndo}
        disabled={!canUndo}
        className={`${btn} disabled:pointer-events-none disabled:opacity-30`}
      >
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
          <path d="M9 14L4 9l5-5" />
          <path d="M4 9h10a6 6 0 0 1 6 6v1" />
        </svg>
      </button>
      <button
        aria-label="Redo"
        title={`Redo (${formatActionShortcut("z", { shift: true })})`}
        onClick={onRedo}
        disabled={!canRedo}
        className={`${btn} disabled:pointer-events-none disabled:opacity-30`}
      >
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
          <path d="M15 14l5-5-5-5" />
          <path d="M20 9H10a6 6 0 0 0-6 6v1" />
        </svg>
      </button>
      <button
        aria-label="Save"
        title={`Save (${formatActionShortcut("s")})`}
        onClick={onSave}
        className={`relative ${btn}`}
      >
        {dirty && (
          <span
            className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-accent-400"
            data-testid="dirty-indicator"
          />
        )}
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
          <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
          <polyline points="17 21 17 13 7 13 7 21" />
          <polyline points="7 3 7 8 15 8" />
        </svg>
      </button>
      <button
        onClick={() => onModeChange?.("export")}
        aria-label="Export"
        title="Export (E)"
        className={activeMode === "export" ? btnActive : btn}
      >
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="7 10 12 15 17 10" />
          <line x1="12" y1="15" x2="12" y2="3" />
        </svg>
      </button>
      <hr className="mx-1.5 my-1 border-chrome-700" />
      {onProblems && (
        <button
          aria-label="Problems"
          aria-pressed={problemsOpen}
          aria-keyshortcuts={ariaKeyShortcut("m", { shift: true })}
          title={`Problems (${formatActionShortcut("m", { shift: true })})`}
          onClick={onProblems}
          className={`relative ${problemsOpen ? btnOpen : btn}`}
        >
          {badgeCount > 0 && (
            // Colored by the worst thing counted, like the dirty dot on Save
            <span
              className={`absolute -right-1 -top-1 h-4 min-w-4 rounded-full px-1 text-center text-[10px] font-semibold leading-4 tabular-nums ring-2 ring-chrome-900 ${
                errorCount > 0 ? "bg-error-solid text-white" : "bg-warning-500 text-black"
              }`}
              data-testid="problems-badge"
            >
              {badgeCount > 99 ? "99+" : badgeCount}
            </span>
          )}
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
            <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
            <line x1="12" y1="9" x2="12" y2="13" />
            <line x1="12" y1="17" x2="12.01" y2="17" />
          </svg>
        </button>
      )}
      <button
        aria-label="Settings"
        title={`Settings (${formatActionShortcut(",")})`}
        onClick={onSettings}
        className={btn}
      >
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      </button>
    </div>
  );
}
