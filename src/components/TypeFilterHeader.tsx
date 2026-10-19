// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { BUILTIN_ELEMENT_TYPES } from "../utils/builtinTemplates";
import { elementTypeLabel } from "../utils/elementTypeLabels";
import FilterSearch from "./FilterSearch";

/** "all", then one chip per entry in the element type vocabulary. */
export const TYPE_TABS = ["all", ...BUILTIN_ELEMENT_TYPES] as const;
export type TypeTab = (typeof TYPE_TABS)[number];

interface TypeFilterHeaderProps {
  title: string;
  count: number;
  typeTab: TypeTab;
  onSelectTab: (tab: TypeTab) => void;
  search: string;
  onSearchChange: (search: string) => void;
  /** Id of the list these controls filter, for aria-controls. */
  controls: string;
}

/** What each filter chip narrows the list to, in the plural. */
const TAB_NOUNS: Record<(typeof BUILTIN_ELEMENT_TYPES)[number], string> = {
  explicit: "explicit disciplines",
  implicit: "implicit disciplines",
  solver: "solvers",
  driver: "drivers",
  datablock: "datablocks",
};

/** `count` is for headings over a list; omit it when nothing is being counted. */
export function ColumnHeading({ title, count }: { title: string; count?: number }) {
  return (
    // h-7 matches the filter chips and search field, so two column headings
    // share a baseline even when one header wraps to a second line.
    <div className="flex h-7 shrink-0 items-center gap-1.5">
      <h2 className="text-[11px] font-semibold uppercase tracking-[0.09em] text-chrome-300">{title}</h2>
      {count !== undefined && (
        <span className="rounded-full bg-chrome-800 px-1.5 py-px font-mono text-[10px] leading-4 text-chrome-400">
          {count}
        </span>
      )}
    </div>
  );
}

/**
 * Heading, element type chips, and a name filter on one line. The chip group
 * takes the squeeze as the window narrows, so the heading and the search field
 * keep the first line and the chips wrap beneath them. On a phone there is no
 * squeeze left to take — the chips would stand one to a line — so there they
 * get a line of their own, under everything else in the header.
 */
export default function TypeFilterHeader({
  title,
  count,
  typeTab,
  onSelectTab,
  search,
  onSearchChange,
  controls,
}: TypeFilterHeaderProps) {
  const handleTabKeys = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const i = TYPE_TABS.indexOf(typeTab);
    const next = TYPE_TABS[(i + (e.key === "ArrowRight" ? 1 : TYPE_TABS.length - 1)) % TYPE_TABS.length]!;
    onSelectTab(next);
    document.querySelector<HTMLElement>(`[data-testid="type-tab-${next}"]`)?.focus();
  };

  return (
    <>
      <ColumnHeading title={title} count={count} />

      <div
        role="tablist"
        aria-label="Element type"
        onKeyDown={handleTabKeys}
        className="flex min-h-7 min-w-0 flex-1 flex-wrap items-center gap-0.5 max-sm:order-last max-sm:basis-full"
      >
        {TYPE_TABS.map((t) => (
          <button
            key={t}
            role="tab"
            id={`type-tab-${t}`}
            data-testid={`type-tab-${t}`}
            aria-selected={typeTab === t}
            aria-controls={controls}
            tabIndex={typeTab === t ? 0 : -1}
            onClick={() => onSelectTab(t)}
            title={t === "all" ? "Show every element type" : `Show only ${TAB_NOUNS[t]}`}
            className={`rounded-md px-2 py-1 text-[11px] leading-4 transition-colors ${
              typeTab === t
                ? "bg-accent-500/15 text-accent-300"
                : "text-chrome-400 hover:bg-chrome-800 hover:text-chrome-100"
            }`}
          >
            {t === "all" ? "All" : elementTypeLabel(t)}
          </button>
        ))}
      </div>

      <FilterSearch
        value={search}
        onChange={onSearchChange}
        label="Filter types by name"
        testId="type-search"
      />
    </>
  );
}
