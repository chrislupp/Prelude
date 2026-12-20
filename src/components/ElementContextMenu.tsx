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
import { menuKeys } from "./menuKeys";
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
  }, [anchor]);

  // A visibility:hidden row cannot take focus during the measurement pass.
  useLayoutEffect(() => {
    if (position) menuRef.current?.querySelector("button")?.focus({ preventScroll: true });
  }, [position]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) onClose();
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open, onClose]);

  if (!anchor) return null;

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label="Element actions"
      className="fixed z-50 max-h-[calc(100dvh-2rem)] w-56 overflow-y-auto rounded-xl bg-chrome-900 py-1 shadow-float"
      // Laid out off screen for the one frame it takes to measure it.
      style={position ?? { left: anchor.x, top: anchor.y, visibility: "hidden" }}
      onKeyDown={event => menuKeys(event, onClose)}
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
                tabIndex={-1}
                title={item.title}
                onClick={(e) => {
                  const row = e.currentTarget;
                  onClose();
                  item.onSelect(row);
                }}
                className={`flex w-full items-center justify-between gap-4 px-3 py-2 text-left text-sm focus-visible:bg-chrome-800 hover:bg-chrome-800 ${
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
