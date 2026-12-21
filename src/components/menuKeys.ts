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

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { nextTabStop, tabStops } from "../utils/tabFocus";

function rows(menu: HTMLElement) {
  return Array.from(menu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:enabled'));
}

export function menuKeys(event: KeyboardEvent<HTMLElement>, dismiss: () => void) {
  // The focused row disappears on dismissal. Continue from the opener.
  if (event.key === "Tab") {
    event.preventDefault();
    dismiss();
    nextTabStop(tabStops(), document.activeElement, event.shiftKey)?.focus();
    return;
  }
  event.stopPropagation();
  if (event.key === "Escape") {
    event.preventDefault();
    dismiss();
    return;
  }
  const items = rows(event.currentTarget);
  const at = items.indexOf(document.activeElement as HTMLButtonElement);
  const last = items.length - 1;
  let next: number;
  switch (event.key) {
    case "Home": next = 0; break;
    case "End": next = last; break;
    case "ArrowDown": next = at === last ? 0 : at + 1; break;
    case "ArrowUp": next = at <= 0 ? last : at - 1; break;
    default: return;
  }
  event.preventDefault();
  items[next]?.focus();
}

/** Keep the toolbar's More button and its flyout in one keyboard interaction. */
export function useMoreMenu() {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const fromEnd = useRef(false);
  const dismiss = () => {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  };
  useLayoutEffect(() => {
    if (!open || !menu.current) return;
    const items = rows(menu.current);
    (items[fromEnd.current ? items.length - 1 : 0] ?? menu.current).focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!trigger.current?.contains(target) && !menu.current?.contains(target)) setOpen(false);
    };
    const escape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      dismiss();
    };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", escape, true);
    };
  }, [open]);

  return {
    open, setOpen, dismiss,
    buttonProps: {
      ref: trigger,
      onClick: () => { fromEnd.current = false; setOpen(value => !value); },
      onKeyDown: (event: KeyboardEvent) => {
        if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
        event.preventDefault();
        fromEnd.current = event.key === "ArrowUp";
        setOpen(true);
      },
    },
    menuProps: {
      ref: menu,
      tabIndex: -1,
      onKeyDown: (event: KeyboardEvent<HTMLElement>) => menuKeys(event, dismiss),
    },
  };
}
