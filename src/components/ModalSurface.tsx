// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useLayoutEffect, useRef, type ComponentPropsWithoutRef } from "react";
import { nextTabStop, tabStops } from "../utils/tabFocus";

type Props = ComponentPropsWithoutRef<"div"> & { onDismiss: () => void };

/** The plate inside a blocking backdrop. Modeless inspectors keep their own focus policy. */
export default function ModalSurface({ onDismiss, onKeyDown, ...props }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const panel = ref.current!;
    const previous = document.activeElement;
    const first = panel.querySelector<HTMLElement>("[data-initial-focus]") ??
      panel.querySelector<HTMLElement>("button:enabled, input:enabled, select:enabled, [tabindex='0']");
    (first ?? panel).focus({ preventScroll: true });
    return () => {
      // A follow-up dialog or the editor may already have chosen a destination.
      if ((panel.contains(document.activeElement) || document.activeElement === document.body) &&
          (previous instanceof HTMLElement || previous instanceof SVGElement) && previous.isConnected) {
        previous.focus({ preventScroll: true });
      }
    };
  }, []);

  return (
    <div
      ref={ref}
      role="dialog"
      aria-modal="true"
      tabIndex={-1}
      {...props}
      onKeyDown={event => {
        event.stopPropagation();
        if (event.defaultPrevented || event.nativeEvent.isComposing) return;
        if (event.key === "Tab") {
          event.preventDefault();
          const panel = event.currentTarget;
          (nextTabStop(tabStops(panel), document.activeElement, event.shiftKey) ?? panel).focus();
        } else if (event.key === "Escape") {
          event.preventDefault();
          onDismiss();
        } else {
          onKeyDown?.(event);
        }
      }}
    />
  );
}
