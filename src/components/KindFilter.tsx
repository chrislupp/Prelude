// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { BUILTIN_ELEMENT_TYPES } from "../utils/builtinTemplates";
import { elementTypeLabel } from "../utils/elementTypeLabels";
import { TypeSwatch } from "./TypeBadge";
import SelectField from "./SelectField";
import { barControl } from "./LibraryParts";

/** "all", then one tab per entry in the element type vocabulary. */
export const TYPE_TABS = ["all", ...BUILTIN_ELEMENT_TYPES] as const;
export type TypeTab = (typeof TYPE_TABS)[number];

/** How many types each tab would show, under the name filter in force. */
export type KindCounts = Record<TypeTab, number>;

/** Counts a list of types into the tabs that would show them. */
export function countKinds(types: readonly { type: string }[]): KindCounts {
  const counts = Object.fromEntries(TYPE_TABS.map((t) => [t, 0])) as KindCounts;
  counts.all = types.length;
  for (const { type } of types) {
    if (type in counts && type !== "all") counts[type as TypeTab] += 1;
  }
  return counts;
}

interface KindFilterProps {
  counts: KindCounts;
  typeTab: TypeTab;
  onSelectTab: (tab: TypeTab) => void;
  /** Id of the list these tabs filter, for aria-controls. */
  controls: string;
}

/** What each tab narrows the list to, in the plural. */
const TAB_NOUNS: Record<(typeof BUILTIN_ELEMENT_TYPES)[number], string> = {
  explicit: "explicit disciplines",
  implicit: "implicit disciplines",
  solver: "solvers",
  driver: "drivers",
  datablock: "datablocks",
};

/**
 * The kind tabs that head a table of element types: All, then one per kind,
 * each with its swatch and how many it holds. They are text on the bar with a
 * rule under the current one, the same form as the screen's own tabs a level
 * up, so the two read as one hierarchy and not as chips beside a segmented
 * control. Every tab keeps one weight, so choosing one moves nothing.
 */
export default function KindFilter({ counts, typeTab, onSelectTab, controls }: KindFilterProps) {
  const handleKeys = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const i = TYPE_TABS.indexOf(typeTab);
    const next = TYPE_TABS[(i + (e.key === "ArrowRight" ? 1 : TYPE_TABS.length - 1)) % TYPE_TABS.length]!;
    onSelectTab(next);
    document.querySelector<HTMLElement>(`[data-testid="type-tab-${next}"]`)?.focus();
  };

  // Two forms, chosen by the width of the bar they stand in (a container
  // query on LibraryBar): the tabs where they fit on one row, and a picker
  // where they would not. The bar is never wrapped onto a second row.
  return (
    <>
    <div
      role="tablist"
      aria-label="Element kind"
      onKeyDown={handleKeys}
      className="hidden min-w-0 flex-nowrap items-stretch gap-x-5 @min-[44rem]:flex"
    >
      {TYPE_TABS.map((t) => {
        const current = typeTab === t;
        return (
          <button
            key={t}
            role="tab"
            id={`type-tab-${t}`}
            data-testid={`type-tab-${t}`}
            aria-selected={current}
            aria-controls={controls}
            tabIndex={current ? 0 : -1}
            onClick={() => onSelectTab(t)}
            title={t === "all" ? "Show every element type" : `Show only ${TAB_NOUNS[t]}`}
            className={`-mb-px flex h-[46px] shrink-0 items-center pointer-coarse:h-[60px] gap-1.5 border-y-2 border-t-transparent text-[13px] font-[550] transition-colors ${
              current
                ? "border-b-chrome-100 text-chrome-100"
                : `border-b-transparent text-chrome-400 hover:text-chrome-100 ${counts[t] === 0 ? "opacity-60" : ""}`
            }`}
          >
            {t !== "all" && <TypeSwatch type={t} />}
            {t === "all" ? "All" : elementTypeLabel(t)}
            <span className="font-mono text-[11px] font-medium tabular-nums text-chrome-400" data-testid={`type-count-${t}`}>
              {counts[t]}
            </span>
          </button>
        );
      })}
    </div>
    <div className="flex min-w-0 items-center @min-[44rem]:hidden">
      <SelectField
        compact
        wrapperClassName="min-w-0"
        aria-label="Element kind"
        value={typeTab}
        onChange={(e) => onSelectTab(e.target.value as TypeTab)}
        className={`${barControl} rounded-md border border-chrome-500 bg-chrome-950 pl-2.5 text-[13px] font-[550] text-chrome-100 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500 pointer-coarse:text-base`}
        data-testid="type-kind-select"
      >
        {TYPE_TABS.map((t) => (
          <option key={t} value={t}>
            {t === "all" ? "All" : elementTypeLabel(t)} ({counts[t]})
          </option>
        ))}
      </SelectField>
    </div>
    </>
  );
}
