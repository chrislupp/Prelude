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

import ModalSurface from "./ModalSurface";
import { useEffect, useRef } from "react";
import { formatKey } from "../utils/shortcuts";

interface ErrorDialogProps {
  /** Omit where the message says the whole thing on its own. */
  title?: string;
  message: string;
  /** Technical text — a parser message, a path. Shown smaller, and only if given. */
  detail?: string;
  dismissLabel?: string;
  onDismiss: () => void;
}

/**
 * Something went wrong and there is nothing to decide, so there is one way out.
 * The title says what happened and the message stays to a sentence or two;
 * `detail` carries whatever the underlying error said, kept apart so it never
 * becomes the headline. Anything longer belongs in `detail`, not the message.
 */
export default function ErrorDialog({
  title,
  message,
  detail,
  dismissLabel = "OK",
  onDismiss,
}: ErrorDialogProps) {
  const dismissRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    dismissRef.current?.focus();
  }, []);

  useEffect(() => {
    // Capture, so the page's own shortcuts stay quiet while this is up.
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape" && e.key !== "Enter") return;
      e.preventDefault();
      e.stopPropagation();
      onDismiss();
    };
    document.addEventListener("keydown", handleKeyDown, true);
    return () => document.removeEventListener("keydown", handleKeyDown, true);
  }, [onDismiss]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
      onClick={onDismiss}
      data-testid="error-dialog-backdrop"
    >
      <ModalSurface
        onDismiss={onDismiss}
        role="alertdialog"
        aria-label={title ?? message}
        aria-describedby={title ? "error-message" : undefined}
        className="modal-fit w-80 rounded-xl bg-chrome-900 p-5 shadow-float"
        onClick={(e) => e.stopPropagation()}
        data-testid="error-dialog"
      >
        {/* One column, everything on the same left edge and the button spanning
            it. Nothing is set off to a side, so a one-line message sits as
            squarely as a three-line one. */}
        <div className="flex flex-col items-start">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-warning-500/15 text-warning-400">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-5 w-5"
              aria-hidden
            >
              <circle cx="12" cy="12" r="9" />
              <line x1="12" y1="8" x2="12" y2="13" />
              <line x1="12" y1="16.5" x2="12" y2="16.5" />
            </svg>
          </span>
          {title && <h3 className="mt-3 font-semibold text-chrome-100">{title}</h3>}
          <p id="error-message" className={title ? "mt-1 text-sm text-chrome-300" : "mt-3 text-sm text-chrome-200"}>{message}</p>
          {detail && (
            <p
              className="mt-3 max-h-24 w-full overflow-auto whitespace-pre-wrap break-words rounded-md border border-chrome-700 bg-chrome-950 px-2 py-1.5 font-mono text-[11px] text-chrome-400"
              tabIndex={0}
              data-testid="error-dialog-detail"
            >
              {detail}
            </p>
          )}
          <button
            data-initial-focus
            ref={dismissRef}
            onClick={onDismiss}
            title={`Close this message (${formatKey("enter")})`}
            className="touch-roomy mt-5 w-full rounded-md bg-accent-solid px-4 py-2 text-sm font-medium text-accent-ink hover:bg-accent-solid-hover"
            data-testid="error-dialog-dismiss"
          >
            {dismissLabel}
          </button>
        </div>
      </ModalSurface>
    </div>
  );
}
