// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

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
  "renumber-duplicates": "Renumber",
};

/** Fixes that take something away: the only ones Delete may run. */
const isRemoval = (fix: QuickFix) => fix.kind === "remove-connections" || fix.kind === "remove-process-step";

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

function FixGlyph({ kind }: { kind: QuickFix["kind"] }) {
  switch (kind) {
    case "repair-source-ids":
      return (
        <svg {...glyph}>
          <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
          <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
        </svg>
      );
    case "expand-process-step":
      return (
        <svg {...glyph}>
          <polyline points="15 3 21 3 21 9" />
          <polyline points="9 21 3 21 3 15" />
          <line x1="21" y1="3" x2="14" y2="10" />
          <line x1="3" y1="21" x2="10" y2="14" />
        </svg>
      );
    case "renumber-duplicates":
      return (
        <svg {...glyph}>
          <line x1="4" y1="9" x2="20" y2="9" />
          <line x1="4" y1="15" x2="20" y2="15" />
          <line x1="10" y1="3" x2="8" y2="21" />
          <line x1="16" y1="3" x2="14" y2="21" />
        </svg>
      );
    case "add-solver":
      return (
        <svg {...glyph}>
          <line x1="12" y1="5" x2="12" y2="19" />
          <line x1="5" y1="12" x2="19" y2="12" />
        </svg>
      );
    default:
      return (
        <svg {...glyph}>
          <line x1="18" y1="6" x2="6" y2="18" />
          <line x1="6" y1="6" x2="18" y2="18" />
        </svg>
      );
  }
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
      <span className="text-[10px] font-semibold uppercase tracking-[0.09em] text-chrome-400">{title}</span>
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
export default function ProblemsPanel({ problems, activeKey, onActivate, onOpen, onFix, onDismissOpened, onEscape, onClose, panelRef, anchorTop }: ProblemsPanelProps) {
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
    const hasActions = Boolean(open || fix);
    // Hidden actions are also untouchable: on a touch screen an invisible
    // Remove would still take a tap meant for the row.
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
          aria-current={isActive || undefined}
          className={`flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left transition-colors ${focusRing} ${hasActions ? "pr-14" : ""} ${
            isActive ? "bg-accent-500/15" : "hover:bg-chrome-800"
          }`}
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
            {problem.hint && <span className="mt-0.5 block text-[11px] text-chrome-400">{problem.hint}</span>}
          </span>
        </button>
        {hasActions && (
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
                aria-label={FIX_LABEL[fix.kind]}
                title={destructive ? `${FIX_LABEL[fix.kind]} (${formatKey("delete")})` : FIX_LABEL[fix.kind]}
                onClick={() => onFix(problem)}
                className={
                  destructive
                    ? `rounded-md p-1 text-chrome-300 transition-colors hover:bg-error-500/15 hover:text-error-300 ${focusRing}`
                    : iconBtn
                }
                data-testid="problem-fix"
              >
                <FixGlyph kind={fix.kind} />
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
              className={`ml-auto rounded-md px-1.5 py-0.5 text-[11px] text-chrome-400 transition-colors hover:bg-chrome-800 hover:text-chrome-100 ${focusRing}`}
              data-testid="problems-dismiss-opened"
            >
              Dismiss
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
  const anchorStyle = anchorTop !== undefined ? { top: anchorTop, maxHeight: `calc(100vh - ${anchorTop}px - 6rem)` } : undefined;

  return (
    <div
      ref={setRootRef}
      tabIndex={-1}
      onKeyDown={handleKeyDown}
      style={anchorStyle}
      className={`flyout-in safe-l fixed left-20 z-40 flex w-80 flex-col rounded-xl border border-chrome-700 bg-chrome-900/95 shadow-2xl shadow-black/50 outline-none backdrop-blur ${
        anchorTop !== undefined ? "" : "top-1/2 max-h-[min(70vh,calc(100vh-9rem))] -translate-y-1/2"
      }`}
      role="region"
      aria-label="Problems"
      data-testid="problems-panel"
    >
      <div className="flex items-center justify-between px-3 py-2.5">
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
