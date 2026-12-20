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

import type { ReactNode } from "react";

/**
 * The pieces every Library tab is built from: a bar over a ruled table, and an
 * inspector column down the right. Nothing here is a card. A row is separated
 * from the next by a hairline and nothing else, and the only corners are on
 * the controls — the same 6px every button and field in the app has.
 */

/**
 * The height of a bar's row, and of everything standing in it. One height for
 * every control in the bar, so a field, a toggle, and a button line up top and
 * bottom: 28px in a 46px bar under a pointer, 40px in a 60px bar under a
 * finger. On a coarse pointer the whole bar grows rather than one control,
 * which is what left New Type a 44px block beside a 28px field.
 */
export const barRow = "h-[46px] pointer-coarse:h-[60px]";
export const barControl = "h-7 pointer-coarse:h-10";

/**
 * The bar over a table: what narrows the list on the left, the table's own
 * controls (grouping, the filter) at its right end. It spans the table and
 * stops at the inspector, which heads itself (`Inspector`'s `bar`), so a
 * control sits over the thing it acts on. It is a size container: the kind
 * tabs give way to a picker where the table is too narrow to hold them on one
 * row, rather than wrapping.
 */
export function LibraryBar({ children, testId }: { children: ReactNode; testId: string }) {
  return (
    <div
      className="@container flex min-w-0 shrink-0 items-stretch gap-x-5 border-b border-chrome-700 bg-chrome-900 px-6"
      data-testid={testId}
    >
      {children}
    </div>
  );
}

/** The right-hand end of a bar. */
export function LibraryBarActions({ children }: { children: ReactNode }) {
  return <div className={`ml-auto flex ${barRow} shrink-0 items-center gap-2.5`}>{children}</div>;
}

/** The solid action of a bar or an inspector footer. Sized by where it stands (`barControl`, a footer). */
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
      className={`flex ${barControl} shrink-0 items-center gap-2 rounded-md px-2.5 text-[13px] font-[550] transition-colors pointer-coarse:px-3 ${
        grouped
          ? "bg-accent-500/15 text-accent-300"
          : "text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100"
      }`}
    >
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true" className="h-3.5 w-3.5">
        <path d="M3 5h8M7 10h14M7 14h14M3 19h8" />
      </svg>
      {/* The label goes before the kind tabs do: the icon and its tooltip
          still say what it does. */}
      <span className="hidden @min-[54rem]:inline">Group by kind</span>
    </button>
  );
}

/**
 * The column a selected row is read and edited in. It is part of the screen's
 * frame, flush to the window's edge and the full height of the tab, not a
 * plate floating over it: there is no canvas underneath to stay clear of.
 *
 * It runs to the top of the tab and heads itself with a strip as tall as the
 * table's bar, holding what makes something new to edit here — New Type opens
 * its form in this column, so it stands over it. The strip is drawn when it
 * is empty too, so the hairline under the bar runs straight across.
 */
export function Inspector({ children, label, testId, bar }: { children: ReactNode; label: string; testId: string; bar?: ReactNode }) {
  return (
    <aside
      aria-label={label}
      className="flex w-[25rem] max-w-[46%] shrink-0 flex-col border-l border-chrome-700 bg-chrome-950"
      data-testid={testId}
    >
      {/* box-content: the hairline goes under the row, as it does under the
          table's bar, so the two lines meet at one height. */}
      <div className={`box-content flex ${barRow} shrink-0 items-center justify-end gap-2.5 border-b border-chrome-700 px-6`} data-testid={`${testId}-bar`}>
        {bar}
      </div>
      {children}
    </aside>
  );
}

interface InspectorHeaderProps {
  title: string;
  /** A quiet action level with the title. */
  action?: ReactNode;
  /** Shown when the form below holds edits that are not written yet. */
  unsaved?: boolean;
  unsavedTestId?: string;
}

export function InspectorHeader({ title, action, unsaved, unsavedTestId }: InspectorHeaderProps) {
  return (
    <div className="shrink-0 px-6 pb-1 pt-5">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="min-w-0 flex-1 break-words title-display text-xl leading-7 text-chrome-100" data-testid="inspector-title">
          {title}
        </h2>
        {unsaved && (
          <span className="ml-auto flex items-center gap-1.5 text-xs text-accent-300" data-testid={unsavedTestId}>
            <span className="h-1.5 w-1.5 rounded-full bg-accent-400" />
            Unsaved
          </span>
        )}
        {action}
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
export function TableMessage({ title, testId, children }: { title: string; testId?: string; children?: ReactNode }) {
  return (
    <div className="px-6 py-14 text-center" data-testid={testId}>
      <p className="text-sm text-chrome-300">{title}</p>
      {children}
    </div>
  );
}
