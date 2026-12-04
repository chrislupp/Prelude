// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import type { ReactNode } from "react";

/**
 * The pieces every Library tab is built from: a bar over a ruled table, and an
 * inspector column down the right. Nothing here is a card. A row is separated
 * from the next by a hairline and nothing else, and the only corners are on
 * the controls — the same 6px every button and field in the app has.
 */

/** The bar over a table: what narrows the list on the left, actions on the right. */
export function LibraryBar({ children, testId }: { children: ReactNode; testId: string }) {
  return (
    <div
      className="flex shrink-0 flex-wrap items-stretch gap-x-5 border-b border-chrome-700 bg-chrome-900 px-6"
      data-testid={testId}
    >
      {children}
    </div>
  );
}

/** The right-hand end of a bar. One row high, so it centers when the tabs wrap under it. */
export function LibraryBarActions({ children }: { children: ReactNode }) {
  return <div className="ml-auto flex h-[46px] shrink-0 items-center gap-2.5">{children}</div>;
}

/** The solid action of a bar or an inspector footer. */
export const primaryButton =
  "rounded-md bg-accent-solid px-3 text-[13px] font-[550] text-accent-ink hover:bg-accent-solid-hover disabled:cursor-not-allowed disabled:opacity-50";
/** A quiet action beside it. */
export const ghostButton =
  "rounded-md px-3 text-[13px] font-[550] text-chrome-200 hover:bg-chrome-800 hover:text-chrome-100 disabled:cursor-not-allowed disabled:opacity-50";
/** A destructive one, kept to the far side of a footer. */
export const dangerButton =
  "rounded-md px-3 text-[13px] font-[550] text-error-400 hover:bg-error-500/15 disabled:cursor-not-allowed disabled:opacity-50";

interface GroupByToggleProps {
  grouped: boolean;
  onToggle: () => void;
}

/**
 * Groups a type table under kind headings. Tinted while on, like any other
 * toggle that changes how a view reads without being the tool in hand.
 */
export function GroupByToggle({ grouped, onToggle }: GroupByToggleProps) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={grouped}
      title={`${grouped ? "Show the types as one list" : "Group the types by kind"} (G)`}
      data-testid="group-by-kind-btn"
      className={`flex h-7 shrink-0 items-center gap-2 rounded-md px-2.5 text-[13px] font-[550] transition-colors ${
        grouped
          ? "bg-accent-500/15 text-accent-300"
          : "text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100"
      }`}
    >
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true" className="h-3.5 w-3.5">
        <path d="M3 5h8M7 10h14M7 14h14M3 19h8" />
      </svg>
      <span className="hidden lg:inline">Group by kind</span>
    </button>
  );
}

/**
 * The column a selected row is read and edited in. It is part of the screen's
 * frame, flush to the window's edge and the full height of the tab, not a
 * plate floating over it: there is no canvas underneath to stay clear of.
 */
export function Inspector({ children, label, testId }: { children: ReactNode; label: string; testId: string }) {
  return (
    <aside
      aria-label={label}
      className="flex w-[25rem] max-w-[46%] shrink-0 flex-col border-l border-chrome-700 bg-chrome-950"
      data-testid={testId}
    >
      {children}
    </aside>
  );
}

interface InspectorHeaderProps {
  title: string;
  /** The line under the title: what kind of thing this is. */
  children?: ReactNode;
  /** A quiet action level with the title. */
  action?: ReactNode;
  /** Shown when the form below holds edits that are not written yet. */
  unsaved?: boolean;
  unsavedTestId?: string;
}

export function InspectorHeader({ title, children, action, unsaved, unsavedTestId }: InspectorHeaderProps) {
  return (
    <div className="shrink-0 px-6 pb-1 pt-5">
      <div className="flex items-start gap-3">
        <h2 className="min-w-0 flex-1 break-words title-display text-xl leading-7 text-chrome-100" data-testid="inspector-title">
          {title}
        </h2>
        {action}
      </div>
      <div className="mt-1 flex min-h-5 items-center gap-3 text-[13px] text-chrome-300">
        {children}
        {unsaved && (
          <span className="ml-auto flex items-center gap-1.5 text-xs text-accent-300" data-testid={unsavedTestId}>
            <span className="h-1.5 w-1.5 rounded-full bg-accent-400" />
            Unsaved
          </span>
        )}
      </div>
    </div>
  );
}

export function InspectorBody({ children, testId }: { children: ReactNode; testId?: string }) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4" data-testid={testId}>
      {children}
    </div>
  );
}

export function InspectorFooter({ children }: { children: ReactNode }) {
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-chrome-700 px-6 py-3.5 [&>button]:h-8">
      {children}
    </div>
  );
}

/** A section label inside an inspector, with an optional count after it. */
export function FieldLabel({ children, count, htmlFor }: { children: ReactNode; count?: ReactNode; htmlFor?: string }) {
  const className = "mb-1.5 mt-4 flex items-baseline gap-1.5 label-section text-chrome-400 first:mt-0";
  const content = (
    <>
      {children}
      {count !== undefined && (
        <span className="font-mono text-[11px] font-medium normal-case tracking-normal tabular-nums">{count}</span>
      )}
    </>
  );
  // A label only where there is one control for it to name; a list of rows
  // gets a heading instead.
  return htmlFor ? (
    <label htmlFor={htmlFor} className={className}>
      {content}
    </label>
  ) : (
    <h3 className={className}>{content}</h3>
  );
}

/** A field in an inspector: the plate color against the page color around it. */
export const inspectorField =
  "h-8 w-full rounded-md border bg-chrome-900 px-2.5 text-sm text-chrome-100 placeholder:text-chrome-400 focus:outline-none focus:ring-1 disabled:opacity-60";
export const inspectorFieldOk = "border-chrome-500 focus:border-accent-500 focus:ring-accent-500";
export const inspectorFieldBad = "border-error-500/70 focus:border-error-500 focus:ring-error-500";

/** Variable names as ruled rows, to be read. `TemplateFields` has the editable form. */
export function PortRows({ values, testId }: { values: readonly string[]; testId?: string }) {
  if (values.length === 0) {
    return (
      <p className="border-y border-chrome-700 py-1.5 text-[13px] text-chrome-400" data-testid={testId}>
        None
      </p>
    );
  }
  return (
    <ul className="border-t border-chrome-700" data-testid={testId}>
      {values.map((value) => (
        <li key={value} className="flex h-[30px] items-center border-b border-chrome-700 font-mono text-xs text-chrome-200">
          <span className="truncate">{value}</span>
        </li>
      ))}
    </ul>
  );
}

/** What a table says when it has no rows to show. */
export function TableMessage({ title, hint, testId, children }: { title: string; hint?: string; testId?: string; children?: ReactNode }) {
  return (
    <div className="px-6 py-14 text-center" data-testid={testId}>
      <p className="text-sm text-chrome-300">{title}</p>
      {hint && <p className="mx-auto mt-1 max-w-sm text-xs text-chrome-400">{hint}</p>}
      {children}
    </div>
  );
}
