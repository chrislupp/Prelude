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

import { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo } from "react";
import type { N2Template } from "mdo-n2";
import type { ElementTypeChoice } from "../hooks/useTemplateLibrary";
import type { SavedGroup } from "../utils/savedGroups";
import TypeBadge from "./TypeBadge";
import { defaultVersionOf, definitionFor, templateVersions } from "../utils/templateMetadata";
import { canPlaceWithDefaults } from "../utils/configuration";
import { lastPointerIsTouch } from "../utils/inputKind";
import { placeAtPoint, visibleArea, type ViewportArea } from "../utils/viewportPlacement";
import { uncoveredBounds } from "../utils/uncovered";

interface AddElementMenuProps {
  open: boolean;
  placement?: { parentName?: string; index: number; names: string[]; onChange: (index: number) => void };
  onClose: () => void;
  onSelectCustom: () => void;
  /**
   * `version` is passed only when one was picked from the type's version list;
   * picking the type itself leaves the element on the type's default.
   */
  onSelectTemplate: (template: N2Template, version?: string, configure?: boolean) => void;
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
// then whole groups. A type whose version list is open is followed by one item
// per version.
type Item =
  | { type: "custom" }
  | { type: "choice"; choice: ElementTypeChoice }
  | { type: "version"; choice: ElementTypeChoice; version: string }
  | { type: "group"; group: SavedGroup };

const choiceKey = (choice: ElementTypeChoice) => `${choice.source}:${choice.template.id}`;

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

/**
 * The part of the window the menu may open in: what is showing, less the
 * toolbar's strip where it stands in one along an edge (iPhone Duo). With no
 * strip this is the showing part of the window and nothing else.
 */
function menuArea(): ViewportArea {
  const area = visibleArea();
  const clear = uncoveredBounds(0);
  if (clear.left === 0 && clear.right === window.innerWidth) return area;
  const left = Math.max(area.left, clear.left);
  const right = Math.min(area.left + area.width, clear.right);
  return { ...area, left, width: right - left };
}

export default function AddElementMenu({ open, placement, onClose, onSelectCustom, onSelectTemplate, onSelectGroup, choices, groups, anchorX, anchorY }: AddElementMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [search, setSearch] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  /** The type whose version list is open, by `choiceKey`. */
  const [expanded, setExpanded] = useState<string | null>(null);
  // Resolve the defaults once per opening, not on each pointer move or keystroke.
  const withDefaults = useMemo(() => new Set(open ? choices.map(c => c.template).filter(canPlaceWithDefaults) : []), [open, choices]);

  const query = search.trim().toLowerCase();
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
  const pushChoice = (choice: ElementTypeChoice) => {
    items.push({ type: "choice", choice });
    if (expanded === choiceKey(choice)) {
      for (const version of templateVersions(choice.template)) items.push({ type: "version", choice, version });
    }
  };
  if ("custom element".includes(query)) items.push({ type: "custom" });
  for (const choice of filtered.filter((c) => c.source === "diagram")) pushChoice(choice);
  for (const group of filteredGroups) items.push({ type: "group", group });
  for (const choice of filtered.filter((c) => c.source !== "diagram")) pushChoice(choice);

  // Reset active index when search or open changes
  useEffect(() => {
    if (open) {
      setSearch("");
      setActiveIndex(0);
      setExpanded(null);
      // Under a finger the search field is left alone: focusing it raises the
      // on-screen keyboard over a list that is usually short enough to tap.
      // The menu takes the focus instead, so its arrow keys still work.
      const touch = lastPointerIsTouch();
      const frame = requestAnimationFrame(() => {
        if (!menuRef.current?.contains(document.activeElement)) {
          (touch ? menuRef.current : searchRef.current ?? menuRef.current)?.focus({ preventScroll: true });
        }
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [open]);

  // Anchor the search field itself to the centre of the insertion button.
  // Only the header and viewport determine placement. A changing result count
  // must never move the field or flip the list to the other side.
  const [position, setPosition] = useState<{ left: number; top: number; above: boolean; maxHeight: number } | null>(null);
  useLayoutEffect(() => {
    const menu = menuRef.current;
    const header = headerRef.current;
    if (!open || !menu || !header) {
      setPosition(null);
      return;
    }
    const place = () => {
      const area = menuArea();
      const margin = 16;
      const { left } = placeAtPoint({ x: anchorX, y: anchorY }, { width: menu.offsetWidth, height: 0 }, area, margin);
      const search = searchRef.current;
      const center = search ? search.offsetTop + search.offsetHeight / 2 : header.offsetHeight / 2;
      const first = area.top + margin;
      const last = area.top + area.height - margin;
      const top = Math.max(first, Math.min(anchorY - center, last - header.offsetHeight));
      const roomAbove = top - first;
      const roomBelow = last - top - header.offsetHeight;
      // Leave room for a section title and three choices below the field.
      const above = roomBelow < 136 && roomAbove > roomBelow;
      setPosition({
        left, above,
        top: above ? top + header.offsetHeight : top,
        maxHeight: header.offsetHeight + (above ? roomAbove : roomBelow),
      });
    };
    place();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
    observer?.observe(header);
    const viewport = window.visualViewport;
    window.addEventListener("resize", place);
    viewport?.addEventListener("resize", place);
    viewport?.addEventListener("scroll", place);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", place);
      viewport?.removeEventListener("resize", place);
      viewport?.removeEventListener("scroll", place);
    };
  }, [open, anchorX, anchorY]);

  useEffect(() => {
    setActiveIndex(0);
  }, [search]);

  // Scroll active item into view
  useEffect(() => {
    if (!listRef.current) return;
    const el = listRef.current.children[activeIndex] as HTMLElement | undefined;
    el?.scrollIntoView({ block: "nearest" });
  }, [activeIndex]);

  // The chooser can open under a stationary pointer. Enter must keep the
  // first choice until the pointer actually moves or the user presses an arrow.
  const followPointer = (index: number) => (event: React.PointerEvent) => {
    if (event.pointerType !== "touch" && !menuRef.current?.querySelector("button:focus")) setActiveIndex(index);
  };

  const selectItem = useCallback((item: Item) => {
    if (item.type === "custom") onSelectCustom();
    else if (item.type === "group") onSelectGroup(item.group);
    else if (item.type === "version") onSelectTemplate(item.choice.template, item.version);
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

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== "Tab") e.stopPropagation();
    if (e.nativeEvent.isComposing || e.defaultPrevented) return;
    if (e.target instanceof HTMLSelectElement && e.key !== "Escape") return;
    // Native buttons own Enter and Space, including the version disclosure.
    if (e.target instanceof HTMLButtonElement && e.key === "Enter") return;
    if (e.key === "ArrowUp" || e.key === "ArrowDown") searchRef.current?.focus();
    if (e.key === "Escape") {
      e.stopPropagation();
      onClose();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => Math.max(0, Math.min(i + 1, items.length - 1)));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (items[activeIndex]) selectItem(items[activeIndex]);
    } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      // Open or close the active type's versions, but leave the caret alone
      // while there is a search to edit.
      const item = items[activeIndex];
      if (!item || (item.type !== "choice" && item.type !== "version")) return;
      if (e.key === "ArrowRight" && item.type === "choice" && templateVersions(item.choice.template).length > 0 && !search) {
        e.preventDefault();
        setExpanded(choiceKey(item.choice));
      } else if (e.key === "ArrowLeft" && expanded === choiceKey(item.choice) && (!search || item.type === "version")) {
        e.preventDefault();
        setExpanded(null);
        setActiveIndex(items.findIndex((it) => it.type === "choice" && choiceKey(it.choice) === expanded));
      }
    }
  };

  if (!open) return null;
  const active = items[activeIndex];
  const activeLabel = !active ? "" : active.type === "custom" ? "Custom Element"
    : active.type === "group" ? active.group.name
    : active.type === "version" ? `${active.choice.template.name} ${active.version}` : active.choice.template.name;

  return (
    <div
      ref={menuRef}
      role="dialog"
      aria-label="Add element"
      tabIndex={-1}
      className={`fixed z-50 flex ${withDefaults.size ? "w-64" : "w-56"} rounded-xl bg-chrome-900 shadow-float outline-none ${position?.above ? "flex-col-reverse" : "flex-col"}`}
      style={{
        left: position?.left ?? anchorX, top: position?.top ?? anchorY,
        transform: position?.above ? "translateY(-100%)" : undefined,
        maxHeight: `min(400px, 60vh, ${position?.maxHeight ?? 400}px)`,
      }}
      data-testid="add-element-menu"
      onKeyDown={handleKeyDown}
    >
      <div ref={headerRef} className="relative shrink-0 py-1">
        {placement && (
          <label className="flex items-center gap-2 px-2 py-1 text-xs text-chrome-300">
            Position
            <select className="min-w-0 flex-1 rounded-md border border-chrome-500 bg-chrome-950 p-1 text-chrome-100"
              value={placement.index} onChange={e => placement.onChange(Number(e.target.value))}>
              {placement.names.map((name, index) => <option key={index} value={index}>Before {name}</option>)}
              <option value={placement.names.length}>{placement.parentName ? `At end of ${placement.parentName}` : "At the end"}</option>
            </select>
          </label>
        )}
        {(choices.length > 0 || groups.length > 0) && (
          <div className="px-2 pt-1">
            <input
              ref={searchRef}
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={groups.length > 0 ? "Search types and groups..." : "Search types..."}
              className="w-full rounded-md border border-chrome-500 bg-chrome-950 px-2 py-1.5 text-sm text-chrome-100 placeholder:text-chrome-400 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500"
              aria-label="Search types, groups and Custom Element"
              data-testid="template-search"
            />
          </div>
        )}
      </div>
      <span className="sr-only" role="status" aria-atomic="true">
        {activeLabel}{active && `, ${activeIndex + 1} of ${items.length}`}
      </span>
      <div
        ref={listRef}
        className={`overflow-y-auto ${position?.above ? "pt-1" : "pb-1"}`}
        onPointerDown={event => {
          // Keep the keyboard open until click selects the result. Blurring
          // on press can move the row out from under a finger before release.
          if (event.button === 0 && document.activeElement === searchRef.current &&
              event.target instanceof Element && event.target.closest("button")) event.preventDefault();
        }}
      >
        {items.map((item, i) => {
          const isActive = i === activeIndex;
          const bg = isActive ? "bg-accent-500/15 text-accent-300" : "";
          if (item.type === "custom") {
            return (
              <button
                key="__custom__"
                onClick={onSelectCustom}
                title="Create an element from scratch"
                onFocus={() => setActiveIndex(i)} onPointerMove={followPointer(i)}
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
              className={`px-3 pb-1 pt-2 label-section text-chrome-400 ${prev ? "mt-1 border-t border-chrome-700" : ""}`}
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
                  onFocus={() => setActiveIndex(i)} onPointerMove={followPointer(i)}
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
          const key = choiceKey(item.choice);
          const version = item.type === "version" ? item.version : undefined;
          const definition = definitionFor(tmpl, version);
          const canUseDefaults = version ? canPlaceWithDefaults(definition) : withDefaults.has(tmpl);
          const needsSetup = !!definition.configuration && !canUseDefaults;
          const label = version ? `Configure ${tmpl.name} at version ${version}` : `Configure ${tmpl.name}`;
          const settings = canUseDefaults && (
            <button
              onClick={() => onSelectTemplate(tmpl, version, true)}
              aria-haspopup="dialog"
              aria-label={label}
              title={label}
              className="flex w-9 shrink-0 items-center justify-center text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true" className="h-4 w-4">
                <path d="M3 7h4m5 0h9M3 17h9m5 0h4" />
                <circle cx="9.5" cy="7" r="2.5" />
                <circle cx="14.5" cy="17" r="2.5" />
              </svg>
            </button>
          );
          const action = needsSetup ? `Configure ${tmpl.name}` : `Add a new element of type ${tmpl.name}`;

          if (item.type === "version") {
            const isDefault = item.version === defaultVersionOf(tmpl);
            return (
              <div key={`${key}@${item.version}`} className={`flex ${bg}`} onFocus={() => setActiveIndex(i)} onPointerMove={followPointer(i)}>
                <button
                  onClick={() => onSelectTemplate(tmpl, item.version)}
                  aria-haspopup={needsSetup ? "dialog" : undefined}
                  title={`${action} at version ${item.version}`}
                  className="flex min-w-0 flex-1 items-center justify-between py-1.5 pl-7 pr-3 text-left font-mono text-xs text-chrome-200 hover:bg-chrome-800"
                  data-testid="add-from-template-version"
                >
                  <span className="min-w-0 truncate">{item.version}</span>
                  {isDefault && <span className="ml-2 shrink-0 font-sans text-[11px] text-chrome-400">default</span>}
                </button>
                {settings}
              </div>
            );
          }

          const versions = templateVersions(item.choice.template);
          const isOpen = expanded === key;
          return (
            <div key={key}>
              {headingEl}
              <div className={`flex w-full items-stretch text-sm text-chrome-200 ${bg}`} onFocus={() => setActiveIndex(i)} onPointerMove={followPointer(i)}>
                <button
                  onClick={() => onSelectTemplate(tmpl)}
                  aria-haspopup={needsSetup ? "dialog" : undefined}
                  title={versions.length > 0 ? `${action} at its default version, ${defaultVersionOf(tmpl)}` : action}
                  className={`flex min-w-0 flex-1 items-center justify-between py-2 pl-3 text-left hover:bg-chrome-800 ${canUseDefaults || versions.length > 0 ? "pr-1" : "pr-3"}`}
                  data-testid="add-from-template"
                >
                  <span className="min-w-0 truncate">{tmpl.name}</span>
                  <TypeBadge type={tmpl.type} className="ml-2" />
                </button>
                {settings}
                {versions.length > 0 && (
                  <button
                    onClick={() => setExpanded(isOpen ? null : key)}
                    aria-expanded={isOpen}
                    aria-label={`Versions of ${tmpl.name}`}
                    title={isOpen ? `Hide the versions of ${tmpl.name}` : `Choose a version of ${tmpl.name}`}
                    className="flex w-7 shrink-0 items-center justify-center text-chrome-400 hover:bg-chrome-800 hover:text-chrome-100"
                    data-testid="template-versions-toggle"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`h-3.5 w-3.5 transition-transform ${isOpen ? "rotate-90" : ""}`}>
                      <path d="M9 6l6 6-6 6" />
                    </svg>
                  </button>
                )}
              </div>
            </div>
          );
        })}
        {items.length === 0 && (
          <p role="status" className="px-3 py-2 text-sm text-chrome-400">No matches</p>
        )}
      </div>
    </div>
  );
}
