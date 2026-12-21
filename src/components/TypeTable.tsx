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

import { useMemo } from "react";
import type { N2Template } from "mdo-n2";
import { resolveConfiguration } from "../utils/configuration";
import { configurationOf } from "../utils/configuredElements";
import { BUILTIN_ELEMENT_TYPES } from "../utils/builtinTemplates";
import { elementTypeLabel } from "../utils/elementTypeLabels";
import { TypeName, TypeSwatch } from "./TypeBadge";

/** One element type as a row of the table. */
export interface TypeRow {
  /** Unique within the table; what `selectedKey` is compared against. */
  key: string;
  template: N2Template;
  /** Set on a type that cannot be edited, e.g. "Read-only". Draws the lock. */
  locked?: string;
  /** How many elements of the open diagram use this type. */
  used?: number;
  /** Flashes the row that was just added. */
  isNew?: boolean;
}

interface TypeTableProps {
  rows: readonly TypeRow[];
  selectedKey: string | null;
  onOpen: (row: TypeRow) => void;
  /** Accessible name and tooltip of a row's button. */
  openLabel: (row: TypeRow) => string;
  /** Rows under kind headings, the Kind column folded into them. */
  grouped: boolean;
  /** Adds the Used column; rows without a count show a dash. */
  showUsed?: boolean;
}

/**
 * One grid for every row and both groupings, so a column never moves when the
 * grouping is switched: grouped, the name simply runs across the Kind track.
 * Below the `lg` breakpoint the two port columns drop out and the name and
 * kind keep the width.
 */
const COLS =
  "grid items-center gap-x-4 px-6 grid-cols-[minmax(0,1fr)_7rem_1.5rem] lg:grid-cols-[minmax(0,1.25fr)_7.5rem_minmax(0,1.5fr)_minmax(0,1.25fr)_1.5rem]";
const COLS_USED =
  "grid items-center gap-x-4 px-6 grid-cols-[minmax(0,1fr)_7rem_3rem] lg:grid-cols-[minmax(0,1.25fr)_7.5rem_minmax(0,1.5fr)_minmax(0,1.25fr)_3rem]";

const heading = "label-section text-chrome-400";

function Ports({ values, testId }: { values: readonly string[]; testId: string }) {
  return (
    <span
      role="cell"
      // The whole list, for the row whose ports run past the column.
      title={values.length > 0 ? values.join(", ") : undefined}
      className="hidden truncate font-mono text-xs text-chrome-300 lg:block"
      data-testid={testId}
    >
      {values.length > 0 ? values.join(", ") : <span className="text-chrome-400">—</span>}
    </span>
  );
}

/** Kinds in the vocabulary's own order, then anything a file brought along. */
function byKind(rows: readonly TypeRow[]): { kind: string; rows: TypeRow[] }[] {
  const known: readonly string[] = BUILTIN_ELEMENT_TYPES;
  const groups = new Map<string, TypeRow[]>();
  for (const row of rows) {
    const list = groups.get(row.template.type);
    if (list) list.push(row);
    else groups.set(row.template.type, [row]);
  }
  const rank = (kind: string) => (known.includes(kind) ? known.indexOf(kind) : known.length);
  return [...groups.entries()]
    .sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))
    .map(([kind, list]) => ({ kind, rows: list }));
}

/**
 * Element types as a ruled table: name, kind, and the names of the inputs and
 * outputs readable across, so types can be scanned and compared without
 * opening one. A row is one line; whatever does not fit is in the inspector
 * the row opens.
 */
export default function TypeTable({ rows, selectedKey, onOpen, openLabel, grouped, showUsed = false }: TypeTableProps) {
  const cols = showUsed ? COLS_USED : COLS;
  const groups = useMemo(
    () => (grouped ? byKind(rows) : [{ kind: "", rows: [...rows] }]),
    [grouped, rows],
  );

  const renderRow = (row: TypeRow) => {
    const { template } = row;
    const config = configurationOf(template);
    const rules = config?.variables ?? [];
    // Include Philote's default setup, keeping the usual markers for editable rules.
    const defaults = config?.philote ? resolveConfiguration(template) : template;
    const ports = (side: "input" | "output") => {
      const variables = rules.filter(v => v.side === side);
      const listed = new Set(variables.map(v => v.name));
      return [
        ...defaults[side === "input" ? "inputs" : "outputs"].filter(name => !listed.has(name)),
        ...variables.map(v => v.name + (v.repeat ? "_…" : "") + (v.when ? "?" : "")),
      ];
    };
    const selected = row.key === selectedKey;
    const label = openLabel(row);
    return (
      <div
        key={row.key}
        role="row"
        aria-selected={selected}
        data-testid="type-row"
        data-template-id={template.id}
        data-selected={selected ? "true" : undefined}
        data-new={row.isNew ? "true" : undefined}
        className={`relative h-[38px] border-b border-chrome-800 transition-colors ${cols} ${
          selected || row.isNew ? "bg-accent-500/10" : "hover:bg-chrome-950"
        }`}
      >
        <span role="cell" className={`flex min-w-0 ${grouped ? "col-span-2" : ""}`}>
          {/* The button is the name; its ::after is the row, so the whole line
              takes the click and the focus ring without nesting cells in it. */}
          <button
            type="button"
            onClick={() => onOpen(row)}
            aria-label={label}
            title={label}
            aria-pressed={selected}
            data-testid="type-row-open"
            className="min-w-0 truncate text-left text-sm font-semibold text-chrome-100 outline-none after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-accent-500"
          >
            <span data-testid="type-row-name">{template.name}</span>
          </button>
        </span>
        {!grouped && (
          <span role="cell" className="flex min-w-0 text-[13px] text-chrome-300">
            <TypeName type={template.type} testId="type-row-kind" />
          </span>
        )}
        <Ports values={ports("input")} testId="type-row-inputs" />
        <Ports values={ports("output")} testId="type-row-outputs" />
        {showUsed ? (
          <span
            role="cell"
            title={
              row.used
                ? `Used by ${row.used} ${row.used === 1 ? "element" : "elements"}`
                : "Not used by any element"
            }
            className="text-right font-mono text-xs tabular-nums text-chrome-300"
            data-testid="type-row-used"
          >
            {row.used ? row.used : <span className="text-chrome-400">—</span>}
          </span>
        ) : (
          <span role="cell" className="flex justify-end text-chrome-400">
            {row.locked && (
              <span title={row.locked} data-testid="type-row-lock">
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="h-3.5 w-3.5">
                  <rect x="5" y="11" width="14" height="10" rx="2" />
                  <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                </svg>
                <span className="sr-only">{row.locked}</span>
              </span>
            )}
          </span>
        )}
      </div>
    );
  };

  return (
    <div role="table" aria-label="Element types" data-testid="type-table" data-grouped={grouped ? "true" : undefined}>
      <div role="row" className={`sticky top-0 z-10 h-8 border-b border-chrome-700 bg-chrome-900 ${cols}`}>
        <span role="columnheader" className={`${heading} ${grouped ? "col-span-2" : ""}`}>Name</span>
        {!grouped && <span role="columnheader" className={heading}>Kind</span>}
        <span role="columnheader" className={`hidden lg:block ${heading}`}>Inputs</span>
        <span role="columnheader" className={`hidden lg:block ${heading}`}>Outputs</span>
        {showUsed ? (
          <span role="columnheader" className={`text-right ${heading}`}>Used</span>
        ) : (
          <span role="columnheader">
            <span className="sr-only">Editable</span>
          </span>
        )}
      </div>

      {groups.map((group) => (
        <div role="rowgroup" key={group.kind || "all"}>
          {grouped && (
            <div
              role="row"
              className="flex h-9 items-center gap-2 border-b border-chrome-700 bg-chrome-950 px-6"
              data-testid={`type-group-${group.kind}`}
            >
              <span role="columnheader" className="flex items-center gap-2">
                <TypeSwatch type={group.kind} />
                <span className="label-section text-chrome-300">{elementTypeLabel(group.kind)}</span>
                <span className="font-mono text-[11px] font-medium tabular-nums text-chrome-400">{group.rows.length}</span>
              </span>
            </div>
          )}
          {group.rows.map(renderRow)}
        </div>
      ))}
    </div>
  );
}
