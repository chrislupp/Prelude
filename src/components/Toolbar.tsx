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

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode, Ref } from "react";
import type { N2Data } from "mdo-n2";
import DocumentChip from "./DocumentChip";
import { useOptionalTheme } from "../context/ThemeContext";
import { useMoreMenu } from "./menuKeys";
import { useNavigate } from "react-router";
import { ariaKeyShortcut, formatActionShortcut } from "../utils/shortcuts";

// One union for the toolbar and the shared editor service that drives it
export type { EditorMode as ToolMode } from "../application/editor";
import type { EditorMode as ToolMode } from "../application/editor";

interface ToolbarProps {
  activeMode?: ToolMode;
  onModeChange?: (mode: ToolMode) => void;
  documentName?: string;
  data?: N2Data | null;
  documentBarRef?: Ref<HTMLDivElement>;
  /** A practice diagram has no document Save action. */
  onSave?: (() => void) | null;
  dirty?: boolean;
  onHome?: () => void;
  onUndo?: () => void;
  onRedo?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onSettings?: () => void;
  /** Toggles the Problems panel; the button is only drawn when this is given. */
  onProblems?: () => void;
  problemsOpen?: boolean;
  /** Errors and warnings only — notes never light the badge. */
  problemCounts?: { error: number; warning: number };
  /** The toolbar column itself, for chrome that lines up with it. */
  rootRef?: Ref<HTMLDivElement>;
  /**
   * Opens the element types. Without it Types goes to the Library's types
   * itself; the editor hands it in so the shared navigation service decides.
   */
  onTypes?: () => void;
  /** False while the editor cannot take a command, as during a save. */
  enabled?: boolean;
  canSave?: boolean;
}

const btn = "rounded-md p-2 text-chrome-300 transition-colors hover:bg-chrome-800 hover:text-chrome-100 active:bg-chrome-700";
// The current tool is a solid key on the ink plate, not a tint: it has to be
// findable from across a room on a projector.
const btnActive = "rounded-md p-2 bg-accent-solid text-accent-ink transition-colors";
// An open panel's toggle is tinted, not solid: the solid key means one thing,
// the current tool, and two of them would say there are two.
const btnOpen = "rounded-md p-2 bg-accent-500/15 text-accent-400 transition-colors";
const menuRow = "flex w-full items-center gap-2.5 rounded-none px-3 py-2 text-left text-sm text-chrome-200 hover:bg-chrome-800 hover:text-chrome-100";

type ItemId = "home" | "types" | "pan" | "select" | "connections" | "processes" | "undo" | "redo" | "save" | "export" | "problems" | "settings";

/** The strip's groups, top to bottom; a hairline separates one from the next. */
const GROUPS: ItemId[][] = [
  ["types"],
  ["pan", "select", "connections", "processes", "export"],
  ["problems", "settings"],
];

/**
 * What leaves the strip for the More menu when the window is too short to
 * hold it all, first to go first. Each has a shortcut and is used once in a
 * while; the tools are never moved, because the solid key that says which one
 * is current has to stay where it can be seen.
 */
const OVERFLOW_ORDER: ItemId[] = ["settings", "types"];

/** The disabled look, added to a button only while it is disabled. */
const disabledLook = "disabled:pointer-events-none disabled:opacity-30";

interface Item {
  id: ItemId;
  /** The accessible name, and the row's label in the More menu. */
  label: string;
  title: string;
  icon: ReactNode;
  onClick?: () => void;
  className: string;
  disabled?: boolean;
  /** A dot or a count drawn on the button's corner. */
  mark?: ReactNode;
  pressed?: boolean;
  keyshortcuts?: string;
}

export default function Toolbar({ activeMode = "pan", onModeChange, documentName = "Untitled Diagram", data = null, documentBarRef, onSave, dirty = false, onHome, onUndo, onRedo, canUndo = false, canRedo = false, onSettings, onProblems, problemsOpen = false, problemCounts, rootRef, onTypes, enabled = true, canSave = true }: ToolbarProps) {
  const labels = useOptionalTheme()?.toolbarLabels ?? false;
  const errorCount = problemCounts?.error ?? 0;
  const badgeCount = errorCount + (problemCounts?.warning ?? 0);
  const navigate = useNavigate();

  const items: Record<ItemId, Item | null> = {
    home: {
      id: "home",
      label: "Home",
      title: `Home (${formatActionShortcut("h", { shift: true })})`,
      keyshortcuts: ariaKeyShortcut("h", { shift: true }),
      onClick: () => (onHome ? onHome() : navigate("/")),
      className: btn,
      icon: (
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
          {/* A house whose door is the notation's coupling ring, the open head the mark has */}
          <path d="M3.5 11L12 3.5l8.5 7.5" />
          <path d="M5.5 9.3V19a1.5 1.5 0 0 0 1.5 1.5h10a1.5 1.5 0 0 0 1.5-1.5V9.3" />
          <circle cx="12" cy="14.4" r="2.6" />
        </svg>
      ),
    },
    types: {
      id: "types",
      label: "Types",
      title: "Element types in the Library (T)",
      onClick: () => (onTypes ? onTypes() : navigate("/library", { state: { from: "/diagram" } })),
      className: btn,
      icon: (
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
          <rect x="3" y="3" width="7" height="7" />
          <rect x="14" y="3" width="7" height="7" />
          <rect x="3" y="14" width="7" height="7" />
          <rect x="14" y="14" width="7" height="7" />
        </svg>
      ),
    },
    pan: {
      id: "pan",
      label: "Pan",
      title: "Pan (V)",
      onClick: () => onModeChange?.("pan"),
      pressed: activeMode === "pan",
      className: activeMode === "pan" ? btnActive : btn,
      icon: (
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth={1.05} strokeLinejoin="round" className="h-5 w-5">
          <path d="M5.8 2.1L6.1 18.65 10.1 14.55 13.4 21.8 16.25 20.45 12.9 13.35 18.8 13.1Z" />
        </svg>
      ),
    },
    select: {
      id: "select",
      label: "Edit",
      title: "Edit (A)",
      onClick: () => onModeChange?.("select"),
      pressed: activeMode === "select",
      className: activeMode === "select" ? btnActive : btn,
      icon: (
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
          <path d="M3 21l1.2-5.5L16.5 3.2a1.65 1.65 0 0 1 2.35 0l1.95 1.95a1.65 1.65 0 0 1 0 2.35L8.5 19.8Z" />
          <path d="M14 5.7l4.3 4.3" />
        </svg>
      ),
    },
    connections: {
      id: "connections",
      label: "Edit connections",
      title: "Edit connections (C)",
      onClick: () => onModeChange?.("connections"),
      pressed: activeMode === "connections",
      className: activeMode === "connections" ? btnActive : btn,
      icon: (
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
          {/* A data band turning down through a coupling point, drawn as the
              ring the diagram draws */}
          <path d="M3 8h8" />
          <path d="M14 11v9" />
          <circle cx="14" cy="8" r="3" />
        </svg>
      ),
    },
    processes: {
      id: "processes",
      label: "Edit processes",
      title: "Edit processes (X)",
      onClick: () => onModeChange?.("processes"),
      pressed: activeMode === "processes",
      className: activeMode === "processes" ? btnActive : btn,
      icon: (
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
          {/* One feed-forward step, as drawn between diagonal elements. */}
          <path d="M3 5H16V20" />
          <path d="M11.5 15.5 16 20l4.5-4.5" />
        </svg>
      ),
    },
    undo: {
      id: "undo",
      label: "Undo",
      title: `Undo (${formatActionShortcut("z")})`,
      keyshortcuts: ariaKeyShortcut("z"),
      onClick: onUndo,
      disabled: !canUndo,
      className: btn,
      icon: (
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
          <path d="M9 14L4 9l5-5" />
          <path d="M4 9h10a6 6 0 0 1 6 6v1" />
        </svg>
      ),
    },
    redo: {
      id: "redo",
      label: "Redo",
      title: `Redo (${formatActionShortcut("z", { shift: true })})`,
      keyshortcuts: ariaKeyShortcut("z", { shift: true }),
      onClick: onRedo,
      disabled: !canRedo,
      className: btn,
      icon: (
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
          <path d="M15 14l5-5-5-5" />
          <path d="M20 9H10a6 6 0 0 0-6 6v1" />
        </svg>
      ),
    },
    save: onSave === null ? null : {
      id: "save",
      label: "Save",
      title: `Save (${formatActionShortcut("s")})`,
      keyshortcuts: ariaKeyShortcut("s"),
      onClick: onSave,
      disabled: !canSave,
      className: btn,
      icon: (
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
          <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
          <polyline points="17 21 17 13 7 13 7 21" />
          <polyline points="7 3 7 8 15 8" />
        </svg>
      ),
    },
    export: {
      id: "export",
      label: "Export",
      title: "Export (E)",
      onClick: () => onModeChange?.("export"),
      pressed: activeMode === "export",
      className: activeMode === "export" ? btnActive : btn,
      icon: (
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="7 10 12 15 17 10" />
          <line x1="12" y1="15" x2="12" y2="3" />
        </svg>
      ),
    },
    problems: onProblems
      ? {
          id: "problems",
          label: "Problems",
          title: `Problems (${formatActionShortcut("m", { shift: true })})`,
          onClick: onProblems,
          className: `relative ${problemsOpen ? btnOpen : btn}`,
          pressed: problemsOpen,
          keyshortcuts: ariaKeyShortcut("m", { shift: true }),
          mark:
            badgeCount > 0 ? (
              <span
                className={`absolute -right-1 -top-1 h-4 min-w-4 rounded-full px-1 text-center text-[10px] font-semibold leading-4 tabular-nums ring-2 ring-chrome-900 ${
                  errorCount > 0 ? "bg-error-solid text-white" : "bg-warning-500 text-black"
                }`}
                data-testid="problems-badge"
              >
                {badgeCount > 99 ? "99+" : badgeCount}
              </span>
            ) : null,
          icon: (
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
          <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
          <line x1="12" y1="9" x2="12" y2="13" />
          <line x1="12" y1="17" x2="12.01" y2="17" />
        </svg>
          ),
        }
      : null,
    settings: {
      id: "settings",
      label: "Settings",
      title: `Settings (${formatActionShortcut(",")})`,
      onClick: onSettings,
      className: btn,
      icon: (
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      ),
    },
  };
  // Off while the editor cannot take a command; the disabled look is added
  // only then, so an enabled button's classes are the plain ones
  const off = (item: Item) => !enabled || item.disabled === true;

  // How many of OVERFLOW_ORDER the window is too short to show. The strip is
  // centered in a band that stops short of the document chip above it and the
  // view pill below; when the whole strip does not fit that band, the last few
  // buttons move into a More menu. They are never wrapped into a second
  // column, and the strip never runs under the pill.
  const bandRef = useRef<HTMLDivElement>(null);
  const plateRef = useRef<HTMLDivElement | null>(null);
  const [overflowCount, setOverflowCount] = useState(0);
  const hasProblems = items.problems !== null;
  useLayoutEffect(() => {
    const band = bandRef.current;
    const plate = plateRef.current;
    if (!band || !plate) return;
    const measure = () => {
      const available = band.clientHeight;
      const button = plate.querySelector<HTMLElement>(":scope > button");
      const size = button?.offsetHeight ?? 0;
      // jsdom lays nothing out: show everything.
      if (available === 0 || size === 0) {
        setOverflowCount(0);
        return;
      }
      const style = getComputedStyle(plate);
      const gap = parseFloat(style.rowGap) || 0;
      const padding = (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0);
      const rule = plate.querySelector<HTMLElement>(":scope > hr");
      const ruleStyle = rule ? getComputedStyle(rule) : null;
      const ruleSize = rule && ruleStyle ? rule.offsetHeight + (parseFloat(ruleStyle.marginTop) || 0) + (parseFloat(ruleStyle.marginBottom) || 0) : 0;
      const heightWith = (count: number) => {
        const gone = new Set(OVERFLOW_ORDER.slice(0, count));
        const groups = GROUPS.map((g) => g.filter((id) => !gone.has(id) && (id !== "problems" || hasProblems))).filter((g) => g.length > 0);
        const buttons = groups.reduce((n, g) => n + g.length, 0) + (count > 0 ? 1 : 0);
        const rules = Math.max(0, groups.length - 1);
        return padding + buttons * size + rules * ruleSize + Math.max(0, buttons + rules - 1) * gap;
      };
      let count = 0;
      while (count < OVERFLOW_ORDER.length && heightWith(count) > available) count++;
      setOverflowCount(count);
    };
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(band);
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [hasProblems, labels]);

  const overflowed = new Set(OVERFLOW_ORDER.slice(0, overflowCount));
  const { open: moreOpen, setOpen, dismiss, buttonProps, menuProps } = useMoreMenu();
  useEffect(() => {
    if (overflowCount === 0) setOpen(false);
  }, [overflowCount, setOpen]);

  const shown = GROUPS.map((group) => group.map((id) => items[id]).filter((item): item is Item => item !== null && !overflowed.has(item.id))).filter((g) => g.length > 0);
  // In the menu the order is the strip's, top to bottom, not the order they left in.
  const inMenu = GROUPS.flat()
    .filter((id) => overflowed.has(id))
    .map((id) => items[id])
    .filter((item): item is Item => item !== null);

  const column = (
    <div ref={bandRef} className={`safe-t safe-b safe-l pointer-events-none absolute left-4 flex flex-col justify-center ${labels ? "inset-y-[4.5rem]" : "bottom-[5.75rem] top-[5.75rem]"}`}>
      <div
        ref={(node) => {
          plateRef.current = node;
          if (typeof rootRef === "function") rootRef(node);
          else if (rootRef) rootRef.current = node;
        }}
        data-tooltip-side="right"
        className="touch-roomy pointer-events-auto flex flex-col gap-0.5 rounded-xl bg-chrome-900 p-1 shadow-float"
        data-testid="toolbar"
      >
        {shown.flatMap((group, g) => [
          ...(g > 0 ? [<hr key={`rule-${group[0].id}`} className="mx-1.5 my-1 border-chrome-700" />] : []),
          ...group.map((item) => toolButton(item, off(item), labels)),
        ])}
        {inMenu.length > 0 && (
          <div className="relative flex flex-col">
            <button
              {...buttonProps}
              aria-label="More"
              aria-expanded={moreOpen}
              aria-haspopup="menu"
              title="More"
              className={`${moreOpen ? btnOpen : btn}${labels ? " tool-captioned" : ""}`}
              data-testid="toolbar-more"
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" stroke="none" className="h-5 w-5">
                <circle cx="5" cy="12" r="1.75" />
                <circle cx="12" cy="12" r="1.75" />
                <circle cx="19" cy="12" r="1.75" />
              </svg>
              {labels && <ToolLabel text="More" />}
            </button>
            {moreOpen && (
              <div
                {...menuProps}
                role="menu"
                aria-label="More"
                data-tooltip-side="below"
                className="flyout-in absolute bottom-0 left-full ml-3 w-52 origin-bottom-left max-h-[calc(100dvh-7rem)] overflow-y-auto rounded-xl bg-chrome-900 py-1 shadow-float"
                data-testid="toolbar-more-menu"
              >
                {inMenu.map((item) => (
                  <button
                    key={item.id}
                    role="menuitem"
                    tabIndex={-1}
                    aria-keyshortcuts={item.keyshortcuts}
                    onClick={() => {
                      dismiss();
                      item.onClick?.();
                    }}
                    aria-label={item.label}
                    title={item.title}
                    disabled={off(item)}
                    className={`${menuRow} ${disabledLook}`}
                  >
                    <span className="relative flex shrink-0">
                      {item.mark}
                      {item.icon}
                    </span>
                    {item.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      <DocumentChip
        ref={documentBarRef}
        name={documentName}
        data={data}
        dirty={dirty}
        home={items.home && toolButton(items.home, off(items.home))}
      >
        {[items.save, items.undo, items.redo].map((item) => item && toolButton(item, off(item)))}
      </DocumentChip>
      {column}
    </>
  );
}

function ToolLabel({ text }: { text: string }) {
  return <span aria-hidden className="whitespace-nowrap text-[10px] font-medium leading-3">{text}</span>;
}

function toolButton(item: Item, disabled: boolean, labels = false) {
  return (
    <button
      key={item.id}
      onClick={item.onClick}
      aria-label={item.label}
      aria-pressed={item.pressed}
      aria-keyshortcuts={item.keyshortcuts}
      title={item.title}
      disabled={disabled}
      className={`${lookOf(item, disabled)}${labels ? " tool-captioned" : ""}`}
    >
      {item.mark}
      {item.icon}
      {labels && <ToolLabel text={item.id === "connections" ? "Connections" : item.id === "processes" ? "Processes" : item.label} />}
    </button>
  );
}

/** A button's classes, with the disabled look added only while it is disabled. */
function lookOf(item: Item, disabled: boolean): string {
  return disabled ? `${item.className} ${disabledLook}` : item.className;
}
