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
interface ConfirmDialogProps {
  title: string;
  message: React.ReactNode;
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
  backdropTestId: string;
  confirmTestId: string;
}

/** Destructive-action confirmation. Clicking the backdrop cancels. */
export default function ConfirmDialog({
  title,
  message,
  confirmLabel,
  onCancel,
  onConfirm,
  backdropTestId,
  confirmTestId,
}: ConfirmDialogProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
      onClick={onCancel}
      data-testid={backdropTestId}
    >
      <ModalSurface
        onDismiss={onCancel}
        aria-label={title}
        aria-describedby="confirm-message"
        className="modal-fit w-80 rounded-xl bg-chrome-900 p-6 shadow-float"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="mb-2 font-semibold text-chrome-100">{title}</h3>
        <p id="confirm-message" className="mb-4 text-sm text-chrome-300">{message}</p>
        <div className="touch-roomy flex justify-end gap-2">
          <button
            onClick={onCancel}
            title="Close without changing anything"
            className="rounded-md px-4 py-2 text-sm text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            title={confirmLabel}
            className="rounded-md bg-error-solid px-4 py-2 text-sm font-medium text-white hover:bg-error-solid-hover"
            data-testid={confirmTestId}
          >
            {confirmLabel}
          </button>
        </div>
      </ModalSurface>
    </div>
  );
}
