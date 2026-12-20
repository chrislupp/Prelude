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
