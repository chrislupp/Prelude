// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { BUILTIN_ELEMENT_TYPES } from "../utils/builtinTemplates";
import { elementTypeLabel } from "../utils/elementTypeLabels";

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
 * keep the first line and the chips wrap beneath them.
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
        className="flex min-h-7 min-w-0 flex-1 flex-wrap items-center gap-0.5"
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

      <div className="relative h-7 shrink-0">
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          aria-hidden="true"
          className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-chrome-400"
        >
          <circle cx="11" cy="11" r="7" />
          <line x1="21" y1="21" x2="16.65" y2="16.65" />
        </svg>
        <input
          type="text"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.stopPropagation();
              onSearchChange("");
            }
          }}
          placeholder="Filter"
          aria-label="Filter types by name"
          data-testid="type-search"
          className="h-7 w-36 rounded-md border border-chrome-700 bg-chrome-950 pl-7 pr-2 text-xs text-chrome-100 placeholder:text-chrome-400 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500"
        />
      </div>
    </>
  );
}
