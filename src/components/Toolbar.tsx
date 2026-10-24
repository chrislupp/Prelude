// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type Ref } from "react";
import { useNavigate } from "react-router";
import type { BarStrip } from "../hooks/useBarStrip";
import { ariaKeyShortcut, formatActionShortcut } from "../utils/shortcuts";

export type { EditorMode as ToolMode } from "../application/editor";
import type { EditorMode as ToolMode } from "../application/editor";

interface ToolbarProps {
  activeMode?: ToolMode;
  onModeChange?: (mode: ToolMode) => void;
  onSave?: () => void;
  dirty?: boolean;
  onHome?: () => void;
  onUndo?: () => void;
  onRedo?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onSettings?: () => void;
  onTypes?: () => void;
  enabled?: boolean;
  canSave?: boolean;
  /** Toggles the Problems panel; the button is only drawn when this is given. */
  onProblems?: () => void;
  problemsOpen?: boolean;
  /** Errors and warnings only — notes never light the badge. */
  problemCounts?: { error: number; warning: number };
  /**
   * The toolbar column itself, for chrome that lines up with it. In a strip,
   * the upper of its two groups.
   */
  rootRef?: Ref<HTMLDivElement>;
  /**
   * The tools go in a strip along one edge instead, in two groups: where the
   * device keeps its own bars there (iPhone Duo), or where one column would
   * run into the zoom bar.
   */
  strip?: BarStrip | null;
}

type ToolId = "home" | "types" | "pan" | "select" | "connections" | "processes" | "undo" | "redo" | "save" | "export" | "problems" | "settings";

const btn = "rounded-lg p-2 text-chrome-300 transition-colors hover:bg-chrome-800 hover:text-chrome-100";
const btnActive = "rounded-lg p-2 bg-accent-500/20 text-accent-400 transition-colors";
const disabledBtn = "disabled:pointer-events-none disabled:opacity-30";

const ICONS: Record<ToolId | "more", ReactNode> = {
  home: (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
      <path d="M3 12L12 3l9 9" />
      <path d="M9 21V12h6v9" />
    </svg>
  ),
  types: (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
      <rect x="3" y="3" width="7" height="7" />
      <rect x="14" y="3" width="7" height="7" />
      <rect x="3" y="14" width="7" height="7" />
      <rect x="14" y="14" width="7" height="7" />
    </svg>
  ),
  pan: (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
      <path d="M3 3l7.07 16.97 2.51-7.39 7.39-2.51L3 3z" />
      <path d="M13 13l6 6" fill="none" />
    </svg>
  ),
  select: (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
      <path d="M3 3l7.07 16.97 2.51-7.39 7.39-2.51L3 3z" />
      <path d="M13 13l6 6" />
    </svg>
  ),
  connections: (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
      <line x1="4" y1="8" x2="14" y2="8" />
      <line x1="14" y1="8" x2="14" y2="20" />
      <circle cx="14" cy="8" r="2.5" fill="currentColor" />
    </svg>
  ),
  processes: (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
      <line x1="4" y1="8" x2="14" y2="8" />
      <line x1="14" y1="8" x2="14" y2="20" />
      <polyline points="11,17 14,20 17,17" />
    </svg>
  ),
  undo: (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
      <path d="M9 14L4 9l5-5" />
      <path d="M4 9h10a6 6 0 0 1 6 6v1" />
    </svg>
  ),
  redo: (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
      <path d="M15 14l5-5-5-5" />
      <path d="M20 9H10a6 6 0 0 0-6 6v1" />
    </svg>
  ),
  save: (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
      <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
      <polyline points="17 21 17 13 7 13 7 21" />
      <polyline points="7 3 7 8 15 8" />
    </svg>
  ),
  export: (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" y1="15" x2="12" y2="3" />
    </svg>
  ),
  problems: (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
      <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
      <line x1="12" y1="9" x2="12" y2="13" />
      <line x1="12" y1="17" x2="12.01" y2="17" />
    </svg>
  ),
  settings: (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  ),
  more: (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5">
      <circle cx="5" cy="12" r="1.75" />
      <circle cx="12" cy="12" r="1.75" />
      <circle cx="19" cy="12" r="1.75" />
    </svg>
  ),
};

/**
 * The strip's two groups, after the system's vertical bar: what a navigation
 * bar would hold at the top — Home first, as Back would be, then the actions
 * used most — and the tools at the bottom, by the thumb. Problems stays out
 * of More because its badge is status worth seeing at a glance.
 */
const STRIP_TOP: ToolId[] = ["home", "undo", "redo", "save"];
const STRIP_BOTTOM: ToolId[] = ["pan", "select", "connections", "processes", "problems"];
const STRIP_MORE: ToolId[] = ["export", "types", "settings"];
/**
 * What moves into More when the strip is too short, first to last. Undo and
 * Redo go together: one without the other reads as missing.
 */
const OVERFLOW_ORDER: ToolId[][] = [["undo", "redo"], ["processes"], ["connections"]];
/** The least space kept between the strip's groups. */
const GROUP_GAP = 16;

export default function Toolbar({ activeMode = "pan", onModeChange, onSave, dirty = false, onHome, onUndo, onRedo, canUndo = false, canRedo = false, onSettings, onTypes, enabled = true, canSave = true, onProblems, problemsOpen = false, problemCounts, rootRef, strip = null }: ToolbarProps) {
  const errorCount = problemCounts?.error ?? 0;
  const badgeCount = errorCount + (problemCounts?.warning ?? 0);
  const navigate = useNavigate();

  const shown = (id: ToolId) => id !== "problems" || onProblems !== undefined;

  /** One tool, as a toolbar button or, in More, as a row with its name. */
  const tool = (id: ToolId, inMenu = false, afterChoose?: () => void): ReactNode => {
    const choose = (run?: () => void) => () => {
      if (!enabled || id === "save" && !canSave) return;
      run?.();
      afterChoose?.();
    };
    const row = (active: boolean) =>
      `flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors ${
        active ? "bg-accent-500/15 text-accent-300" : "text-chrome-200 hover:bg-chrome-800 hover:text-chrome-100"
      }`;
    const look = (active: boolean, extra = "") => `${disabledBtn} ${inMenu ? `${row(active)} ${extra}` : `${extra} ${active ? btnActive : btn}`}`.trim();
    const name = (text: string) => (inMenu ? <span>{text}</span> : null);
    switch (id) {
      case "home":
        return (
          <button key={id} disabled={!enabled} role={inMenu ? "menuitem" : undefined} onClick={choose(() => (onHome ? onHome() : navigate("/")))} aria-label="Home" title={`Home (${formatActionShortcut("h", { shift: true })})`} className={look(false)}>
            {ICONS.home}
            {name("Home")}
          </button>
        );
      case "types":
        return (
          <button key={id} disabled={!enabled} role={inMenu ? "menuitem" : undefined} onClick={choose(() => onTypes ? onTypes() : navigate("/types"))} aria-label="Types" title="Element Types (T)" className={look(false)}>
            {ICONS.types}
            {name("Element Types")}
          </button>
        );
      case "pan":
        return (
          <button key={id} disabled={!enabled} role={inMenu ? "menuitem" : undefined} aria-label="Pan" title="Pan (V)" onClick={choose(() => onModeChange?.("pan"))} className={look(activeMode === "pan")}>
            {ICONS.pan}
            {name("Pan")}
          </button>
        );
      case "select":
        return (
          <button key={id} disabled={!enabled} role={inMenu ? "menuitem" : undefined} aria-label="Select" title="Edit Mode (A)" onClick={choose(() => onModeChange?.("select"))} className={look(activeMode === "select")}>
            {ICONS.select}
            {name("Edit Mode")}
          </button>
        );
      case "connections":
        return (
          <button key={id} disabled={!enabled} role={inMenu ? "menuitem" : undefined} aria-label="Edit connections" title="Edit connections (C)" onClick={choose(() => onModeChange?.("connections"))} className={look(activeMode === "connections")}>
            {ICONS.connections}
            {name("Edit Connections")}
          </button>
        );
      case "processes":
        return (
          <button key={id} disabled={!enabled} role={inMenu ? "menuitem" : undefined} aria-label="Edit processes" title="Edit processes (X)" onClick={choose(() => onModeChange?.("processes"))} className={look(activeMode === "processes")}>
            {ICONS.processes}
            {name("Edit Processes")}
          </button>
        );
      case "undo":
        return (
          <button key={id} disabled={!enabled || !canUndo} role={inMenu ? "menuitem" : undefined} aria-label="Undo" title={`Undo (${formatActionShortcut("z")})`} onClick={choose(onUndo)} className={look(false)}>
            {ICONS.undo}
            {name("Undo")}
          </button>
        );
      case "redo":
        return (
          <button key={id} disabled={!enabled || !canRedo} role={inMenu ? "menuitem" : undefined} aria-label="Redo" title={`Redo (${formatActionShortcut("z", { shift: true })})`} onClick={choose(onRedo)} className={look(false)}>
            {ICONS.redo}
            {name("Redo")}
          </button>
        );
      case "save":
        return (
          <button key={id} disabled={!enabled || !canSave} role={inMenu ? "menuitem" : undefined} aria-label="Save" title={`Save (${formatActionShortcut("s")})`} onClick={choose(onSave)} className={look(false, "relative")}>
            {dirty && <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-accent-400" data-testid="dirty-indicator" />}
            {ICONS.save}
            {name("Save")}
          </button>
        );
      case "export":
        return (
          <button key={id} disabled={!enabled} role={inMenu ? "menuitem" : undefined} onClick={choose(() => onModeChange?.("export"))} aria-label="Export" title="Export (E)" className={look(activeMode === "export")}>
            {ICONS.export}
            {name("Export")}
          </button>
        );
      case "problems":
        return (
          <button
            key={id}
            disabled={!enabled}
            role={inMenu ? "menuitem" : undefined}
            aria-label="Problems"
            aria-pressed={problemsOpen}
            aria-keyshortcuts={ariaKeyShortcut("m", { shift: true })}
            title={`Problems (${formatActionShortcut("m", { shift: true })})`}
            onClick={choose(onProblems)}
            className={look(problemsOpen, "relative")}
          >
            {badgeCount > 0 && (
              // Colored by the worst thing counted, like the dirty dot on Save
              <span
                className={`absolute -right-0.5 -top-0.5 h-4 min-w-4 rounded-full px-1 text-center font-mono text-[9px] font-semibold leading-4 ${
                  errorCount > 0 ? "bg-error-500 text-white" : "bg-warning-500 text-black"
                }`}
                data-testid="problems-badge"
              >
                {badgeCount > 99 ? "99+" : badgeCount}
              </span>
            )}
            {ICONS.problems}
            {name("Problems")}
          </button>
        );
      case "settings":
        return (
          <button key={id} disabled={!enabled} role={inMenu ? "menuitem" : undefined} aria-label="Settings" title="Settings" onClick={choose(onSettings)} className={look(false)}>
            {ICONS.settings}
            {name("Settings")}
          </button>
        );
    }
  };

  if (strip) return <StripToolbar strip={strip} rootRef={rootRef} tool={tool} shown={shown} active={(id) => id === activeMode} />;

  return (
    <div ref={rootRef} data-tooltip-side="right" className="touch-roomy safe-l absolute left-4 top-1/2 flex -translate-y-1/2 flex-col gap-1 rounded-2xl border border-chrome-700 bg-chrome-900/95 p-1.5 shadow-2xl shadow-black/40 backdrop-blur" data-testid="toolbar">
      {tool("home")}
      <hr className="mx-2 border-chrome-700" />
      {(["types", "pan", "select", "connections", "processes"] as ToolId[]).filter(shown).map((id) => tool(id))}
      <hr className="mx-2 border-chrome-700" />
      {(["undo", "redo", "save", "export"] as ToolId[]).filter(shown).map((id) => tool(id))}
      <hr className="mx-2 border-chrome-700" />
      {(["problems", "settings"] as ToolId[]).filter(shown).map((id) => tool(id))}
    </div>
  );
}

interface StripToolbarProps {
  strip: BarStrip;
  rootRef?: Ref<HTMLDivElement>;
  tool: (id: ToolId, inMenu?: boolean, afterChoose?: () => void) => ReactNode;
  shown: (id: ToolId) => boolean;
  /** Whether a tool is the current mode, which lights More when it is inside. */
  active: (id: ToolId) => boolean;
}

/**
 * The toolbar in a strip along one edge: the one a device keeps for its bars,
 * or the left edge of a window too short for one column.
 *
 * Where the system is showing the strip, the groups stand in it, centered
 * across its width and beneath its status items. Elsewhere the app draws it
 * — on the device's edge where this pose has no strip of its own (the inner
 * display in portrait), so turning the device moves nothing.
 *
 * Tools the strip has no room for move into More, from the bottom of
 * `OVERFLOW_ORDER` up, as the system overflows its own bars. Never a second
 * column.
 */
function StripToolbar({ strip, rootRef, tool, shown, active }: StripToolbarProps) {
  const topRef = useRef<HTMLDivElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const moreRef = useRef<HTMLButtonElement | null>(null);
  const [overflowed, setOverflowed] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuStyle, setMenuStyle] = useState<CSSProperties | undefined>(undefined);
  const [resizes, setResizes] = useState(0);

  const overflowable = OVERFLOW_ORDER.map((unit) => unit.filter(shown)).filter((unit) => unit.length > 0);
  const spilled = new Set(overflowable.slice(0, overflowed).flat());
  const top = STRIP_TOP.filter((id) => shown(id) && !spilled.has(id));
  const bottom = STRIP_BOTTOM.filter((id) => shown(id) && !spilled.has(id));
  const more = [...[...STRIP_TOP, ...STRIP_BOTTOM].filter((id) => spilled.has(id)), ...STRIP_MORE.filter(shown)];

  useEffect(() => {
    const onResize = () => setResizes((n) => n + 1);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  // A resize, or the status items growing, may have made room: start over
  useLayoutEffect(() => setOverflowed(0), [resizes, strip.systemTop, strip.systemBottom, strip.side]);
  useLayoutEffect(() => {
    const a = topRef.current?.getBoundingClientRect();
    const b = bottomRef.current?.getBoundingClientRect();
    // jsdom lays nothing out
    if (!a || !b || a.height === 0 || b.height === 0) return;
    if (a.bottom + GROUP_GAP > b.top && overflowed < overflowable.length) setOverflowed((n) => n + 1);
  });

  // More opens beside the strip, level with its button, and closes on a tap
  // anywhere else, Escape, or a choice
  useLayoutEffect(() => {
    if (!menuOpen) return;
    const button = moreRef.current?.getBoundingClientRect();
    if (!button) return;
    const beside = strip.side === "right" ? { right: window.innerWidth - button.left + 8 } : { left: button.right + 8 };
    setMenuStyle({ ...beside, top: button.top });
  }, [menuOpen, strip.side]);
  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (moreRef.current?.contains(target) || document.getElementById("toolbar-more-menu")?.contains(target)) return;
      setMenuOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setMenuOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [menuOpen]);

  const system = strip.systemTop !== null;
  const edge = strip.side;
  // In the system's strip: on the axis of its status items, which sits 6pt
  // inward from the strip's midpoint. Drawn by the app: inset from the edge
  // like any other chrome.
  const column: CSSProperties = system
    ? { [edge]: 12, width: `calc(var(--safe-${edge}) - 12px)` }
    : { [edge]: `calc(var(--safe-${edge}) + 1rem)` };
  // Clear of the system's items at whichever end of the strip holds them. The
  // home indicator sits mid-edge, clear of a side strip.
  const topStyle: CSSProperties = { ...column, top: system ? strip.systemTop! + 8 : "calc(var(--safe-top) + 1rem)" };
  const bottomStyle: CSSProperties = { ...column, bottom: system ? (strip.systemBottom ?? 0) + 12 : "calc(var(--safe-bottom) + 1rem)" };
  // Touch-sized buttons packed as the system packs its own strip: the targets
  // keep their 44 points, the space between them doesn't
  const group = "flex flex-col gap-0.5 rounded-2xl border border-chrome-700 bg-chrome-900/95 p-1 shadow-2xl shadow-black/40 backdrop-blur";
  const tipSide = edge === "right" ? "left" : "right";

  return (
    <>
      <div className="touch-roomy absolute flex justify-center" style={topStyle} data-tooltip-side={tipSide}>
        <div
          ref={(el) => {
            topRef.current = el;
            if (typeof rootRef === "function") rootRef(el);
            else if (rootRef) rootRef.current = el;
          }}
          className={group}
          data-testid="toolbar-strip-top"
        >
          {top.map((id) => tool(id))}
          <button
            ref={moreRef}
            aria-label="More"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            title="More"
            onClick={() => setMenuOpen((open) => !open)}
            // A mode chosen from More would otherwise show nowhere in the strip
            className={menuOpen || more.some(active) ? btnActive : btn}
          >
            {ICONS.more}
          </button>
        </div>
      </div>
      <div className="touch-roomy absolute flex justify-center" style={bottomStyle} data-tooltip-side={tipSide}>
        <div ref={bottomRef} className={group} data-testid="toolbar-strip-bottom">
          {bottom.map((id) => tool(id))}
        </div>
      </div>
      {menuOpen && (
        <div
          id="toolbar-more-menu"
          role="menu"
          aria-label="More"
          style={menuStyle}
          className="flyout-in fixed z-50 flex w-56 flex-col gap-0.5 rounded-xl border border-chrome-700 bg-chrome-900/95 p-1.5 shadow-2xl shadow-black/50 backdrop-blur"
          data-testid="toolbar-more-menu"
        >
          {more.map((id) => tool(id, true, () => setMenuOpen(false)))}
        </div>
      )}
    </>
  );
}
