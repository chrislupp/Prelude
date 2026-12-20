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

import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent, ReactNode, Ref } from "react";
import type { MessagePart, OpenTarget, Problem, QuickFix, Severity } from "../utils/diagnostics";
import { formatKey } from "../utils/shortcuts";

/** How far choosing a row goes: pan to it as it is, or expand whatever hides it too. */
export type RevealDepth = "soft" | "full";

interface ProblemsPanelProps {
  problems: Problem[];
  activeKey: string | null;
  onActivate: (problem: Problem, depth: RevealDepth) => void;
  /**
   * Opens the editor a problem is fixed in — the connection popover or the
   * process editor — revealing it fully first.
   */
  onOpen: (problem: Problem) => void;
  onFix: (problem: Problem) => void;
  onDismissOpened: () => void;
  /** Esc inside the panel: the editor decides whether that closes a popover or the panel. */
  onEscape: () => void;
  onClose: () => void;
  panelRef?: Ref<HTMLDivElement>;
  /**
   * The toolbar's top edge, in pixels. The panel hangs from it, so fixing a
   * problem shortens the panel from the bottom instead of re-centering it and
   * moving every row. Without it the panel centers on the toolbar's axis.
   */
  anchorTop?: number;
  /**
   * Where the toolbar stands in a strip on the left-hand edge: the panel
   * opens beside it, this many pixels in from that edge.
   */
  anchorLeft?: number;
  /**
   * Where the toolbar stands in a strip on the right-hand edge: the panel
   * opens beside it instead, this many pixels in from that edge.
   */
  anchorRight?: number;
}

// The accent ring the app's inputs take on focus, instead of the platform's
// own outline — on macOS that is the system accent, which reads as a warning
const focusRing = "outline-none focus-visible:ring-1 focus-visible:ring-accent-500";
const iconBtn = `rounded-md p-1 text-chrome-300 transition-colors hover:bg-chrome-800 hover:text-chrome-100 ${focusRing}`;

function SeverityGlyph({ severity }: { severity: Severity }) {
  const common = {
    xmlns: "http://www.w3.org/2000/svg",
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  if (severity === "error") {
    return (
      <svg {...common} className="mt-0.5 h-3.5 w-3.5 shrink-0 text-error-400">
        <circle cx="12" cy="12" r="10" />
        <line x1="12" y1="8" x2="12" y2="12" />
        <line x1="12" y1="16" x2="12.01" y2="16" />
      </svg>
    );
  }
  if (severity === "warning") {
    return (
      <svg {...common} className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning-400">
        <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
        <line x1="12" y1="9" x2="12" y2="13" />
        <line x1="12" y1="17" x2="12.01" y2="17" />
      </svg>
    );
  }
  return (
    <svg {...common} className="mt-0.5 h-3.5 w-3.5 shrink-0 text-chrome-400">
      <circle cx="12" cy="12" r="10" />
      <line x1="12" y1="16" x2="12" y2="12" />
      <line x1="12" y1="8" x2="12.01" y2="8" />
    </svg>
  );
}

const OPEN_LABEL: Record<OpenTarget["kind"], string> = {
  connection: "Open the connection",
  process: "Open the process",
};

const FIX_LABEL: Record<QuickFix["kind"], string> = {
  "remove-connections": "Remove",
  "remove-process-step": "Remove",
  "repair-source-ids": "Repair",
  "expand-process-step": "Expand",
  "add-solver": "Add a solver",
  "loop-through-solver": "Loop the process through the solver",
  "route-through-solver": "Route the feedback through the solver",
  "declare-variables": "Declare the variables",
  "renumber-duplicates": "Renumber",
  "dismiss-open-warning": "Dismiss",
};

/** Fixes that take something away — a connection, a step, a row: the only ones Delete may run. */
const isRemoval = (fix: QuickFix) =>
  fix.kind === "remove-connections" || fix.kind === "remove-process-step" || fix.kind === "dismiss-open-warning";

const glyph = {
  xmlns: "http://www.w3.org/2000/svg",
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  className: "h-3.5 w-3.5",
};

/** The glyph the app already uses for the editor each Open lands in. */
function OpenGlyph({ kind }: { kind: OpenTarget["kind"] }) {
  // The toolbar's Edit connections and Edit processes glyphs
  return (
    <svg {...glyph}>
      <line x1="4" y1="8" x2="14" y2="8" />
      <line x1="14" y1="8" x2="14" y2="20" />
      {kind === "process" ? <polyline points="11,17 14,20 17,17" /> : <circle cx="14" cy="8" r="2.5" fill="currentColor" />}
    </svg>
  );
}

/** Every fix wears the wand; the row's "Fix:" line says what it does. */
function FixGlyph() {
  return (
    <svg {...glyph} data-glyph="wand">
      <line x1="3" y1="21" x2="13" y2="11" />
      <g fill="currentColor" strokeWidth={1}>
        <path d="M17.5 3 L18.55 5.45 L21 6.5 L18.55 7.55 L17.5 10 L16.45 7.55 L14 6.5 L16.45 5.45 Z" />
        <path d="M8 2.5 L8.6 3.9 L10 4.5 L8.6 5.1 L8 6.5 L7.4 5.1 L6 4.5 L7.4 3.9 Z" />
        <path d="M19.5 13 L20.1 14.4 L21.5 15 L20.1 15.6 L19.5 17 L18.9 15.6 L17.5 15 L18.9 14.4 Z" />
      </g>
    </svg>
  );
}

function Part({ part }: { part: MessagePart }) {
  if (typeof part === "string") return <>{part}</>;
  if ("element" in part) return <span className="font-medium text-chrome-100">{part.element}</span>;
  if ("variable" in part) return <span className="font-mono text-xs text-accent-300">{part.variable}</span>;
  return <span className="font-mono text-xs text-chrome-100">{part.id}</span>;
}

function SectionHeading({ title, count, children }: { title: ReactNode; count: number; children?: ReactNode }) {
  return (
    <span className="flex h-7 w-full items-center gap-2 px-2">
      <span className="label-section text-chrome-400">{title}</span>
      <span className="rounded-full bg-chrome-800 px-1.5 py-px font-mono text-[10px] leading-4 text-chrome-400">{count}</span>
      {children}
    </span>
  );
}

/**
 * The editor's list of what is wrong with the model, or worth knowing about
 * it. A flyout beside the toolbar rather than a docked pane, like the Views
 * list: it stays open while you work and a row leaves as soon as it is fixed.
 *
 * Choosing a row is view manipulation — it takes the camera to the problem
 * and outlines it, in whatever mode you are in. Arrowing through the list only
 * pans; clicking, or Enter, also expands a collapsed group in the way.
 */
export default function ProblemsPanel({ problems, activeKey, onActivate, onOpen, onFix, onDismissOpened, onEscape, onClose, panelRef, anchorTop, anchorLeft, anchorRight }: ProblemsPanelProps) {
  const [notesOpen, setNotesOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const rowRefs = useRef(new Map<string, HTMLButtonElement>());

  const errors = problems.filter((p) => p.source === "model" && p.severity === "error");
  const warnings = problems.filter((p) => p.source === "model" && p.severity === "warning");
  const opened = problems.filter((p) => p.source === "open");
  const notes = problems.filter((p) => p.source === "model" && p.severity === "note");
  // What the arrows walk: everything on screen, in the order it is drawn
  const rows = [...errors, ...warnings, ...opened, ...(notesOpen ? notes : [])];
  const active = problems.find((p) => p.key === activeKey) ?? null;

  // Opening the panel from the keyboard should leave the keyboard in it
  useEffect(() => {
    rootRef.current?.focus({ preventScroll: true });
  }, []);

  // A note chosen while the section was collapsed (by the canvas, say) opens it
  useEffect(() => {
    if (active?.severity === "note" && active.source === "model") setNotesOpen(true);
  }, [active]);

  const moveTo = (problem: Problem | undefined) => {
    if (!problem) return;
    onActivate(problem, "soft");
    const row = rowRefs.current.get(problem.key);
    row?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: "nearest" });
  };

  // Stopped here so the editor's document-level shortcuts never see them:
  // Enter and Backspace would otherwise commit or trim a process draft, and
  // Esc would clear a selection. Chords and mode letters pass through.
  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    // Enter and Delete act on the active row when the list has the keyboard.
    // On any other button — Close, Dismiss, a row's own action — Enter is that
    // button's, so it is only kept from the editor, not taken over.
    const onList = e.target === rootRef.current || (e.target as HTMLElement).dataset.problemRow !== undefined;
    if (!onList && (e.key === "Enter" || e.key === "Delete" || e.key === "Backspace")) {
      e.stopPropagation();
      return;
    }
    // The focused row, if Tab put the keyboard on one; otherwise the chosen one
    const focusedKey = (e.target as HTMLElement).dataset.problemKey;
    const current = problems.find((p) => p.key === focusedKey) ?? active;
    const index = current ? rows.findIndex((p) => p.key === current.key) : -1;
    switch (e.key) {
      case "ArrowDown":
        moveTo(index < 0 ? rows[0] : rows[Math.min(index + 1, rows.length - 1)]);
        break;
      case "ArrowUp":
        moveTo(index < 0 ? rows[rows.length - 1] : rows[Math.max(index - 1, 0)]);
        break;
      case "Home":
        moveTo(rows[0]);
        break;
      case "End":
        moveTo(rows[rows.length - 1]);
        break;
      case "Enter":
        // preventDefault below also keeps a focused row from firing its click.
        // Opening reveals fully on the way, so it is one or the other.
        if (current?.open) onOpen(current);
        else if (current) onActivate(current, "full");
        break;
      // Only for fixes that take something away. The rest — Repair, Expand,
      // Add a solver, Renumber — are the row's buttons, reached with Tab.
      case "Delete":
      case "Backspace":
        if (current?.fix && isRemoval(current.fix)) onFix(current);
        break;
      case "Escape":
        onEscape();
        break;
      default:
        return;
    }
    e.preventDefault();
    e.stopPropagation();
  };

  const setRootRef = (node: HTMLDivElement | null) => {
    rootRef.current = node;
    if (typeof panelRef === "function") panelRef(node);
    else if (panelRef) (panelRef as { current: HTMLDivElement | null }).current = node;
  };

  const renderRow = (problem: Problem) => {
    const isActive = problem.key === activeKey;
    const open = problem.open;
    const fix = problem.fix;
    const destructive = fix !== undefined && isRemoval(fix);
    const fixText = fix ? (problem.fixText ?? FIX_LABEL[fix.kind]) : null;
    const actionCount = (open ? 1 : 0) + (fix ? 1 : 0);
    // Hidden actions are also untouchable: on a touch screen an invisible
    // button would still take a tap meant for the row.
    const actionVisibility = isActive
      ? "opacity-100"
      : "pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100";
    return (
      <li key={problem.key} className="group relative">
        <button
          ref={(node) => {
            if (node) rowRefs.current.set(problem.key, node);
            else rowRefs.current.delete(problem.key);
          }}
          onClick={() => onActivate(problem, "full")}
          // Enter does the same, unless the row opens an editor instead
          title={open ? "Show this on the diagram" : `Show this on the diagram (${formatKey("enter")})`}
          aria-current={isActive || undefined}
          className={`flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left transition-colors ${focusRing} ${
            actionCount === 2 ? "pr-14" : actionCount === 1 ? "pr-9" : ""
          } ${isActive ? "bg-accent-500/15" : "hover:bg-chrome-800"}`}
          data-testid="problem-row"
          data-problem-row=""
          data-problem-key={problem.key}
          data-problem-rule={problem.rule}
        >
          <SeverityGlyph severity={problem.severity} />
          <span className="min-w-0 flex-1">
            <span className="block text-sm leading-snug text-chrome-200">
              {problem.parts.map((part, i) => (
                <Part key={i} part={part} />
              ))}
            </span>
            {problem.detail && (
              <span className="mt-0.5 block truncate font-mono text-[11px] text-chrome-400" title={problem.detail}>
                {problem.detail}
              </span>
            )}
            {problem.checkText && (
              // What to look at, where the fix alone doesn't say
              <span className="mt-1 block text-xs leading-snug" data-testid="problem-check-text">
                <span className="font-medium text-chrome-400">Check: </span>
                <span className="text-chrome-200">{problem.checkText}</span>
              </span>
            )}
            {fixText && (
              // Always shown, so what the fix would do is read before it is
              // chosen; the button that applies it is the one on the right
              <span className="mt-1 block text-xs leading-snug" data-testid="problem-fix-text">
                <span className="font-medium text-chrome-400">Fix: </span>
                <span className="text-accent-300">{fixText}</span>
              </span>
            )}
          </span>
        </button>
        {actionCount > 0 && (
          <span className={`absolute right-1.5 top-1.5 flex items-center gap-0.5 transition-opacity ${actionVisibility}`}>
            {open && (
              <button
                aria-label={OPEN_LABEL[open.kind]}
                title={`${OPEN_LABEL[open.kind]} (${formatKey("enter")})`}
                onClick={() => onOpen(problem)}
                className={iconBtn}
                data-testid="problem-open"
              >
                <OpenGlyph kind={open.kind} />
              </button>
            )}
            {fix && (
              <button
                aria-label={`Apply the fix: ${fixText}`}
                title={destructive ? `Apply the fix (${formatKey("delete")})` : "Apply the fix"}
                onClick={() => onFix(problem)}
                className={
                  destructive
                    ? `rounded-md p-1 text-chrome-300 transition-colors hover:bg-error-500/15 hover:text-error-300 ${focusRing}`
                    : iconBtn
                }
                data-testid="problem-fix"
              >
                <FixGlyph />
              </button>
            )}
          </span>
        )}
      </li>
    );
  };

  const sections: { id: string; content: ReactNode }[] = [];
  if (errors.length > 0) {
    sections.push({
      id: "errors",
      content: (
        <>
          <SectionHeading title="Errors" count={errors.length} />
          <ul>{errors.map(renderRow)}</ul>
        </>
      ),
    });
  }
  if (warnings.length > 0) {
    sections.push({
      id: "warnings",
      content: (
        <>
          <SectionHeading title="Warnings" count={warnings.length} />
          <ul>{warnings.map(renderRow)}</ul>
        </>
      ),
    });
  }
  if (opened.length > 0) {
    sections.push({
      id: "opened",
      content: (
        <>
          <SectionHeading title="When opened" count={opened.length}>
            <button
              onClick={onDismissOpened}
              title="Dismiss everything reported on opening"
              className={`ml-auto rounded-md px-1.5 py-0.5 text-[11px] text-chrome-400 transition-colors hover:bg-chrome-800 hover:text-chrome-100 ${focusRing}`}
              data-testid="problems-dismiss-opened"
            >
              Dismiss all
            </button>
          </SectionHeading>
          <ul>{opened.map(renderRow)}</ul>
        </>
      ),
    });
  }
  if (notes.length > 0) {
    sections.push({
      id: "notes",
      content: (
        <>
          <button
            onClick={() => setNotesOpen((o) => !o)}
            aria-expanded={notesOpen}
            title={notesOpen ? "Hide the notes" : "Show the notes"}
            className={`flex w-full items-center rounded-lg text-left transition-colors hover:bg-chrome-800 ${focusRing}`}
            data-testid="problems-notes-toggle"
          >
            <SectionHeading title="Notes" count={notes.length}>
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                className={`ml-auto h-3.5 w-3.5 text-chrome-400 transition-transform ${notesOpen ? "rotate-90" : ""}`}
                aria-hidden
              >
                <polyline points="9 18 15 12 9 6" />
              </svg>
            </SectionHeading>
          </button>
          {notesOpen && <ul>{notes.map(renderRow)}</ul>}
        </>
      ),
    });
  }

  const nothingSerious = errors.length === 0 && warnings.length === 0 && opened.length === 0;
  // The bottom margin keeps it clear of the view-controls pill and the mode bars
  const anchorStyle = {
    ...(anchorTop !== undefined ? { top: anchorTop, maxHeight: `calc(100vh - ${anchorTop}px - 6rem)` } : {}),
    // Measured from the toolbar, so the safe-area inset is already in it
    ...(anchorLeft !== undefined ? { left: anchorLeft, marginLeft: 0, maxWidth: `calc(100vw - ${anchorLeft}px - 1rem - var(--safe-right))` } : {}),
    ...(anchorRight !== undefined ? { left: "auto", right: anchorRight, marginLeft: 0, maxWidth: `calc(100vw - ${anchorRight}px - 1rem - var(--safe-left))` } : {}),
  };

  return (
    <div
      ref={setRootRef}
      tabIndex={-1}
      onKeyDown={handleKeyDown}
      style={anchorStyle}
      className={`flyout-in safe-l fixed left-20 z-40 flex w-80 max-w-[calc(100vw-6rem-var(--safe-left)-var(--safe-right))] flex-col rounded-xl border border-chrome-700 bg-chrome-900 shadow-float outline-none  ${
        anchorTop !== undefined ? "" : "top-1/2 max-h-[min(70vh,calc(100vh-9rem))] -translate-y-1/2"
      }`}
      role="region"
      aria-label="Problems"
      data-testid="problems-panel"
    >
      <div className="touch-roomy flex items-center justify-between px-3 py-2.5">
        <p className="text-sm font-semibold text-chrome-100">Problems</p>
        <button aria-label="Close" title="Close" onClick={onClose} className={iconBtn}>
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-1.5">
        {problems.length === 0 ? (
          <p className="px-2 pb-2 text-xs text-chrome-400" data-testid="problems-empty">
            Nothing to report — every connection resolves and every loop has a solver.
          </p>
        ) : (
          <>
            {nothingSerious && <p className="px-2 pb-1 text-xs text-chrome-400">No errors or warnings.</p>}
            {sections.map((s, i) => (
              <div key={s.id} className={i > 0 ? "mt-1 border-t border-chrome-700/60 pt-1" : ""} data-testid={`problems-section-${s.id}`}>
                {s.content}
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );
}
