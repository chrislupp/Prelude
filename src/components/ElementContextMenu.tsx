// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { placeAtPoint } from "../utils/viewportPlacement";

export interface ContextMenuItem {
  id: string;
  label: string;
  /** What the tooltip says: the action and what it acts on. */
  title: string;
  /** Already formatted for the keyboard in hand (src/utils/shortcuts.ts). */
  shortcut?: string;
  destructive?: boolean;
  /** Handed the row, so a follow-up question can be asked where it was. */
  onSelect: (row: HTMLElement) => void;
}

interface ElementContextMenuProps {
  /** Where the secondary click landed, in window pixels; null while closed. */
  anchor: { x: number; y: number } | null;
  /** Each inner list is a section, drawn between hairlines. */
  sections: ContextMenuItem[][];
  onClose: () => void;
}

/**
 * The menu a secondary click on an element opens: what the selection bar
 * offers, at the pointer. It is a one-shot pick, so it closes on a choice, on
 * Escape, and on a press anywhere else.
 */
export default function ElementContextMenu({ anchor, sections, onClose }: ElementContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);
  const open = anchor !== null;

  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!anchor || !menu) {
      setPosition(null);
      return;
    }
    setPosition(placeAtPoint(anchor, { width: menu.offsetWidth, height: menu.offsetHeight }));
    menu.querySelector<HTMLButtonElement>("button")?.focus({ preventScroll: true });
  }, [anchor]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) onClose();
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open, onClose]);

  if (!anchor) return null;

  const onKeyDown = (e: React.KeyboardEvent) => {
    // The menu's keys are its own: Escape here must not also clear the
    // selection the menu is about, nor Enter open the inspector twice.
    e.stopPropagation();
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const rows = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>("button") ?? []);
    if (rows.length === 0) return;
    const at = rows.indexOf(document.activeElement as HTMLButtonElement);
    const next = e.key === "ArrowDown" ? (at + 1) % rows.length : (at - 1 + rows.length) % rows.length;
    rows[next].focus();
  };

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label="Element actions"
      className="fixed z-50 w-56 rounded-xl bg-chrome-900 py-1 shadow-float"
      // Laid out off screen for the one frame it takes to measure it.
      style={position ?? { left: anchor.x, top: anchor.y, visibility: "hidden" }}
      onKeyDown={onKeyDown}
      onContextMenu={(e) => e.preventDefault()}
      data-testid="element-context-menu"
    >
      {sections
        .filter((section) => section.length > 0)
        .map((section, i) => (
          <div key={section[0].id} className={i > 0 ? "mt-1 border-t border-chrome-700 pt-1" : ""}>
            {section.map((item) => (
              <button
                key={item.id}
                role="menuitem"
                title={item.title}
                onClick={(e) => {
                  const row = e.currentTarget;
                  onClose();
                  item.onSelect(row);
                }}
                className={`flex w-full items-center justify-between gap-4 px-3 py-2 text-left text-sm outline-none focus-visible:bg-chrome-800 hover:bg-chrome-800 ${
                  item.destructive ? "text-error-400" : "text-chrome-200"
                }`}
                data-testid={`element-menu-${item.id}`}
              >
                {item.label}
                {item.shortcut && <span className="text-xs text-chrome-400">{item.shortcut}</span>}
              </button>
            ))}
          </div>
        ))}
    </div>
  );
}
