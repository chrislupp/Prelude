// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useState, useEffect, useLayoutEffect, useRef, useCallback } from "react";
import type { N2Template } from "mdo-n2";
import { elementTypeLabel } from "../utils/elementTypeLabels";
import type { ElementTypeChoice } from "../hooks/useTemplateLibrary";
import type { SavedGroup } from "../utils/savedGroups";
import { placeInView } from "../utils/uncovered";
import { usePointerKind } from "../hooks/usePointerKind";

interface AddElementMenuProps {
  open: boolean;
  onClose: () => void;
  onSelectCustom: () => void;
  onSelectTemplate: (template: N2Template) => void;
  /** Placing a saved group stamps its whole subtree in at once. */
  onSelectGroup: (group: SavedGroup) => void;
  /** Diagram types and library types in one list, already deduplicated. */
  choices: ElementTypeChoice[];
  /** The user's saved groups; empty where there is no library. */
  groups: SavedGroup[];
  anchorX: number;
  anchorY: number;
}

// Item at index 0 is "Custom Element" (no type), rest are element types and
// then whole groups
type Item =
  | { type: "custom" }
  | { type: "choice"; choice: ElementTypeChoice }
  | { type: "group"; group: SavedGroup };

/**
 * Which heading an item sits under. The diagram's own types come first because
 * they are the ones this diagram has already committed to; the rest are the
 * catalog, which a pick silently copies in.
 */
const GROUPS = { diagram: "In this diagram", groups: "Groups", library: "Library" } as const;

function groupOf(item: Item): keyof typeof GROUPS | null {
  if (item.type === "custom") return null;
  if (item.type === "group") return "groups";
  return item.choice.source === "diagram" ? "diagram" : "library";
}

export default function AddElementMenu({ open, onClose, onSelectCustom, onSelectTemplate, onSelectGroup, choices, groups, anchorX, anchorY }: AddElementMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [search, setSearch] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const touch = usePointerKind() === "touch";

  const query = search.toLowerCase();
  const filtered = choices.filter(
    ({ template }) =>
      template.name.toLowerCase().includes(query) || template.type.toLowerCase().includes(query),
  );
  const filteredGroups = groups.filter(
    (g) => g.name.toLowerCase().includes(query) || g.description.toLowerCase().includes(query),
  );

  // Build the flat item list. Saved groups sit between the diagram's own types
  // and the catalog: they are the user's own material, and a catalog of a dozen
  // shipped types would otherwise push them off the bottom of the menu.
  const items: Item[] = [];
  if (!search) items.push({ type: "custom" });
  for (const choice of filtered.filter((c) => c.source === "diagram")) {
    items.push({ type: "choice", choice });
  }
  for (const group of filteredGroups) items.push({ type: "group", group });
  for (const choice of filtered.filter((c) => c.source !== "diagram")) {
    items.push({ type: "choice", choice });
  }

  // Reset active index when search or open changes. A tap leaves the search
  // unfocused: focusing it raises the on-screen keyboard over the very list it
  // filters, which on a phone is most of the menu.
  useEffect(() => {
    if (open) {
      setSearch("");
      setActiveIndex(0);
      if (!touch) requestAnimationFrame(() => searchRef.current?.focus());
    }
    // Only opening decides; a change of input while open must not steal focus
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [search]);

  // Scroll active item into view
  useEffect(() => {
    if (!listRef.current) return;
    const el = listRef.current.children[activeIndex] as HTMLElement | undefined;
    el?.scrollIntoView({ block: "nearest" });
  }, [activeIndex]);

  const selectItem = useCallback((item: Item) => {
    if (item.type === "custom") onSelectCustom();
    else if (item.type === "group") onSelectGroup(item.group);
    else onSelectTemplate(item.choice.template);
  }, [onSelectCustom, onSelectTemplate, onSelectGroup]);

  useEffect(() => {
    if (!open) return;
    const handleClick = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    document.addEventListener("pointerdown", handleClick);
    return () => document.removeEventListener("pointerdown", handleClick);
  }, [open, onClose]);

  // Opens at the "+", moved only as far as it takes to stay on screen and
  // clear of the toolbar's strip; with no room below, it opens above instead
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  useLayoutEffect(() => {
    if (!open) return;
    const rect = menuRef.current?.getBoundingClientRect();
    setPos(rect && rect.width > 0 ? placeInView(anchorX, anchorY, rect.width, rect.height, anchorY - 12) : null);
  }, [open, anchorX, anchorY]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      onClose();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, items.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (items[activeIndex]) selectItem(items[activeIndex]);
    }
  };

  if (!open) return null;

  return (
    <div
      ref={menuRef}
      className="fixed z-50 flex w-56 flex-col rounded-xl border border-chrome-700 bg-chrome-900/95 py-1 shadow-2xl shadow-black/50 backdrop-blur"
      style={{ left: pos?.x ?? anchorX, top: pos?.y ?? anchorY, maxHeight: "min(400px, 60vh)" }}
      data-testid="add-element-menu"
      onKeyDown={handleKeyDown}
    >
      {(choices.length > 0 || groups.length > 0) && (
        <div className="px-2 pt-1 pb-1">
          <input
            ref={searchRef}
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={groups.length > 0 ? "Search types and groups..." : "Search types..."}
            className="w-full rounded-md border border-chrome-700 bg-chrome-950 px-2 py-1.5 text-sm text-chrome-100 placeholder:text-chrome-400 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500"
            data-testid="template-search"
          />
        </div>
      )}
      <div className="overflow-y-auto" ref={listRef}>
        {items.map((item, i) => {
          const isActive = i === activeIndex;
          const bg = isActive ? "bg-accent-500/15 text-accent-300" : "";
          if (item.type === "custom") {
            return (
              <button
                key="__custom__"
                onClick={onSelectCustom}
                title="Create an element from scratch"
                onMouseEnter={() => setActiveIndex(i)}
                className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-chrome-200 hover:bg-chrome-800 ${bg}`}
                data-testid="add-custom-element"
              >
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4 text-chrome-400">
                  <line x1="12" y1="5" x2="12" y2="19" />
                  <line x1="5" y1="12" x2="19" y2="12" />
                </svg>
                Custom Element
              </button>
            );
          }
          // Head each run with its origin. The wrapper keeps one child per
          // item, so activeIndex still indexes this list for scrolling.
          const group = groupOf(item)!;
          const prev = i > 0 ? items[i - 1] : null;
          const heading = !prev || groupOf(prev) !== group;
          const headingEl = heading && (
            <p
              className={`px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-[0.09em] text-chrome-400 ${prev ? "mt-1 border-t border-chrome-700" : ""}`}
              data-testid="menu-group-heading"
            >
              {GROUPS[group]}
            </p>
          );

          if (item.type === "group") {
            const saved = item.group;
            return (
              <div key={`group:${saved.id}`}>
                {headingEl}
                <button
                  onClick={() => onSelectGroup(saved)}
                  onMouseEnter={() => setActiveIndex(i)}
                  title={saved.description || `Place the saved group ${saved.name}`}
                  className={`flex w-full items-center justify-between px-3 py-2 text-left text-sm text-chrome-200 hover:bg-chrome-800 ${bg}`}
                  data-testid="add-from-group"
                >
                  <span className="min-w-0 truncate">{saved.name}</span>
                  <span className="ml-2 shrink-0 rounded bg-chrome-800 px-1.5 py-0.5 font-mono text-xs text-chrome-300">
                    {saved.elementCount}
                  </span>
                </button>
              </div>
            );
          }

          const tmpl = item.choice.template;
          return (
            <div key={`${item.choice.source}:${tmpl.id}`}>
              {headingEl}
              <button
                onClick={() => onSelectTemplate(tmpl)}
                title={`Add a new element of type ${tmpl.name}`}
                onMouseEnter={() => setActiveIndex(i)}
                className={`flex w-full items-center justify-between px-3 py-2 text-left text-sm text-chrome-200 hover:bg-chrome-800 ${bg}`}
                data-testid="add-from-template"
              >
                <span>{tmpl.name}</span>
                <span className="ml-2 shrink-0 rounded bg-chrome-800 px-1.5 py-0.5 font-mono text-xs text-chrome-300">
                  {elementTypeLabel(tmpl.type)}
                </span>
              </button>
            </div>
          );
        })}
        {search && filtered.length === 0 && filteredGroups.length === 0 && (
          <p className="px-3 py-2 text-sm text-chrome-400">No matches</p>
        )}
      </div>
    </div>
  );
}
